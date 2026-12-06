import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'

import {
  mysqlOptions,
  postgresOptions,
  requiredUrl,
} from './database-connection.mjs'

const projectRoot = join(dirname(fileURLToPath(import.meta.url)), '..')

export const SOURCE_URL_KEY = 'LEAF_MYSQL_URL'
export const TARGET_URL_KEY = 'DATABASE_URL'

const MIGRATIONS_FOLDER = 'drizzle/pg'
const MIGRATIONS_SCHEMA = 'drizzle'
const SKIPPED_SOURCE_TABLES = new Set(['__drizzle_migrations'])
const MAX_PARAMETERS = 60_000
const MAX_BATCH_ROWS = 500
const MAX_BATCH_BYTES = 8 * 1024 * 1024
const NUL = /\u0000/g

export function foldForSearch(value) {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
}

export function searchableText(value) {
  return foldForSearch(value)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

export const DERIVED_COLUMNS = {
  documents_fts: {
    title_vector: {
      expression: (placeholder) => `to_tsvector('simple', ${placeholder})`,
      value: (row) => searchableText(String(row.title ?? '')),
    },
    body_vector: {
      expression: (placeholder) => `to_tsvector('simple', ${placeholder})`,
      value: (row) => searchableText(String(row.body ?? '')),
    },
  },
}

export function quoteIdentifier(name) {
  return `"${String(name).replace(/"/g, '""')}"`
}

function quoteMysqlIdentifier(name) {
  return `\`${String(name).replace(/`/g, '``')}\``
}

export function convertValue(value, column, stats) {
  if (value === null || value === undefined) {
    return null
  }

  if (column.udtName === 'bool') {
    if (typeof value === 'boolean') {
      return value
    }

    return Number(value) !== 0
  }

  if (column.udtName === 'bytea') {
    return Buffer.isBuffer(value) ? value : Buffer.from(value)
  }

  if (Buffer.isBuffer(value)) {
    return convertValue(value.toString('utf8'), column, stats)
  }

  if (typeof value === 'string' && value.includes('\u0000')) {
    stats.strippedNul += 1

    return value.replace(NUL, '')
  }

  return value
}

export function planTable(table, sourceColumns, targetColumns) {
  const derived = DERIVED_COLUMNS[table] ?? {}
  const sourceNames = new Set(sourceColumns)
  const problems = []
  const copied = []
  const computed = []
  const skipped = []

  for (const column of targetColumns) {
    if (column.generated) {
      continue
    }

    if (sourceNames.has(column.name)) {
      copied.push(column)

      continue
    }

    if (derived[column.name]) {
      computed.push({ column, ...derived[column.name] })

      continue
    }

    if (column.nullable || column.hasDefault) {
      skipped.push(column.name)

      continue
    }

    problems.push(
      `${table}.${column.name} is required in PostgreSQL and missing in MySQL`,
    )
  }

  const targetNames = new Set(targetColumns.map((column) => column.name))

  for (const name of sourceColumns) {
    if (!targetNames.has(name)) {
      problems.push(`${table}.${name} exists in MySQL and not in PostgreSQL`)
    }
  }

  return { table, copied, computed, skipped, problems }
}

export function batchSizeFor(plan) {
  const perRow = Math.max(1, plan.copied.length + plan.computed.length)

  return Math.max(
    1,
    Math.min(MAX_BATCH_ROWS, Math.floor(MAX_PARAMETERS / perRow)),
  )
}

export function buildInsert(plan, rows, stats) {
  const columns = [
    ...plan.copied.map((column) => column.name),
    ...plan.computed.map((entry) => entry.column.name),
  ]

  const values = []
  const tuples = rows.map((row) => {
    const placeholders = []

    for (const column of plan.copied) {
      values.push(convertValue(row[column.name], column, stats))
      placeholders.push(`$${values.length}`)
    }

    for (const entry of plan.computed) {
      values.push(entry.value(row))
      placeholders.push(entry.expression(`$${values.length}`))
    }

    return `(${placeholders.join(', ')})`
  })

  return {
    text: `insert into ${quoteIdentifier(plan.table)} (${columns
      .map(quoteIdentifier)
      .join(', ')}) values ${tuples.join(', ')}`,
    values,
  }
}

function approximateBytes(row) {
  let total = 0

  for (const value of Object.values(row)) {
    if (typeof value === 'string') {
      total += value.length * 2
    } else if (Buffer.isBuffer(value)) {
      total += value.length
    } else {
      total += 8
    }
  }

  return total
}

async function sourceTables(source) {
  const [rows] = await source.query(
    `select table_name as name from information_schema.tables
     where table_schema = database() and table_type = 'BASE TABLE'`,
  )

  return rows
    .map((row) => row.name ?? row.NAME ?? row.TABLE_NAME)
    .filter((name) => !SKIPPED_SOURCE_TABLES.has(name))
    .sort()
}

async function sourceColumnsOf(source, table) {
  const [rows] = await source.query(
    `select column_name as name from information_schema.columns
     where table_schema = database() and table_name = ?
     order by ordinal_position`,
    [table],
  )

  return rows.map((row) => row.name ?? row.NAME ?? row.COLUMN_NAME)
}

async function targetTables(target) {
  const { rows } = await target.query(
    `select table_name as name from information_schema.tables
     where table_schema = 'public' and table_type = 'BASE TABLE'
     order by table_name`,
  )

  return rows.map((row) => row.name)
}

async function targetColumnsOf(target, table) {
  const { rows } = await target.query(
    `select column_name as name, udt_name as "udtName", is_nullable as nullable,
       column_default as "default", is_generated as generated
     from information_schema.columns
     where table_schema = 'public' and table_name = $1
     order by ordinal_position`,
    [table],
  )

  return rows.map((row) => ({
    name: row.name,
    udtName: row.udtName,
    nullable: row.nullable === 'YES',
    hasDefault: row.default !== null,
    generated: row.generated === 'ALWAYS',
  }))
}

async function nonEmptyTables(target, tables) {
  const filled = []

  for (const table of tables) {
    const { rows } = await target.query(
      `select exists (select 1 from ${quoteIdentifier(table)}) as filled`,
    )

    if (rows[0].filled) {
      filled.push(table)
    }
  }

  return filled
}

async function foreignKeys(target) {
  const { rows } = await target.query(
    `select conrelid::regclass::text as "table", conname as name,
       pg_get_constraintdef(oid) as definition
     from pg_constraint
     where contype = 'f' and connamespace = 'public'::regnamespace
     order by conrelid::regclass::text, conname`,
  )

  return rows
}

async function ownedSequences(target) {
  const { rows } = await target.query(
    `select s.oid::regclass::text as sequence, t.relname as "table", a.attname as column
     from pg_class s
     join pg_depend d on d.objid = s.oid and d.deptype in ('a', 'i')
     join pg_class t on t.oid = d.refobjid
     join pg_attribute a on a.attrelid = t.oid and a.attnum = d.refobjsubid
     join pg_namespace n on n.oid = t.relnamespace
     where s.relkind = 'S' and n.nspname = 'public'
     order by t.relname, a.attname`,
  )

  return rows
}

async function countSource(source, table) {
  const [rows] = await source.query(
    `select count(*) as total from ${quoteMysqlIdentifier(table)}`,
  )

  return Number(rows[0].total)
}

async function countTarget(target, table) {
  const { rows } = await target.query(
    `select count(*) as total from ${quoteIdentifier(table)}`,
  )

  return Number(rows[0].total)
}

async function copyTable(source, target, plan, stats) {
  const columns = plan.copied.map((column) => column.name)
  const needed = new Set(columns)

  for (const entry of plan.computed) {
    if (entry.column.name === 'title_vector') {
      needed.add('title')
    }

    if (entry.column.name === 'body_vector') {
      needed.add('body')
    }
  }

  const select = `select ${[...needed]
    .map(quoteMysqlIdentifier)
    .join(', ')} from ${quoteMysqlIdentifier(plan.table)}`

  const limit = batchSizeFor(plan)
  let batch = []
  let bytes = 0
  let copied = 0

  const flush = async () => {
    if (batch.length === 0) {
      return
    }

    const insert = buildInsert(plan, batch, stats)
    const result = await target.query(insert.text, insert.values)

    copied += result.rowCount ?? 0
    batch = []
    bytes = 0
  }

  const stream = source.connection.query(select).stream({ highWaterMark: 64 })

  for await (const row of stream) {
    batch.push(row)
    bytes += approximateBytes(row)

    if (batch.length >= limit || bytes >= MAX_BATCH_BYTES) {
      await flush()
    }
  }

  await flush()

  return copied
}

async function migrateTarget(target) {
  await migrate(drizzle(target), {
    migrationsFolder: join(projectRoot, MIGRATIONS_FOLDER),
    migrationsSchema: MIGRATIONS_SCHEMA,
  })
}

async function emailWarnings(target) {
  const checks = [
    ['user', 'email'],
    ['document_shares', 'grantee_email'],
    ['organization_invites', 'email'],
  ]

  const warnings = []

  for (const [table, column] of checks) {
    const { rows } = await target.query(
      `select count(*) as total from ${quoteIdentifier(table)}
       where ${quoteIdentifier(column)} <> lower(${quoteIdentifier(column)})`,
    )

    const total = Number(rows[0].total)

    if (total > 0) {
      warnings.push(
        `${table}.${column}: ${total} rows with upper case letters; PostgreSQL compares them case-sensitively`,
      )
    }
  }

  return warnings
}

function pad(value, width, alignRight = false) {
  const text = String(value)

  return alignRight ? text.padStart(width) : text.padEnd(width)
}

export function formatReport(report) {
  const width = Math.max(5, ...report.tables.map((entry) => entry.table.length))
  const lines = [
    `${pad('table', width)}  ${pad('mysql', 10, true)}  ${pad('postgres', 10, true)}`,
  ]

  let sourceTotal = 0
  let targetTotal = 0

  for (const entry of report.tables) {
    sourceTotal += entry.source
    targetTotal += entry.target
    lines.push(
      `${pad(entry.table, width)}  ${pad(entry.source, 10, true)}  ${pad(entry.target, 10, true)}`,
    )
  }

  lines.push(
    `${pad('total', width)}  ${pad(sourceTotal, 10, true)}  ${pad(targetTotal, 10, true)}`,
  )
  lines.push(`sequences reset: ${report.sequences.length}`)

  for (const sequence of report.sequences) {
    lines.push(`  ${sequence.sequence} -> ${sequence.next}`)
  }

  if (report.strippedNul > 0) {
    lines.push(`values with NUL characters removed: ${report.strippedNul}`)
  }

  for (const warning of report.warnings) {
    lines.push(`warning: ${warning}`)
  }

  return lines.join('\n')
}

export async function copyDatabase({ source, target, log = () => undefined }) {
  await migrateTarget(target)
  log('migrations applied to PostgreSQL')

  const fromTables = await sourceTables(source)
  const toTables = await targetTables(target)
  const toSet = new Set(toTables)

  const missing = fromTables.filter((table) => !toSet.has(table))

  if (missing.length > 0) {
    throw new Error(`tables missing in PostgreSQL: ${missing.join(', ')}`)
  }

  const filled = await nonEmptyTables(target, toTables)

  if (filled.length > 0) {
    throw new Error(
      `PostgreSQL is not empty, refusing to copy over: ${filled.join(', ')}`,
    )
  }

  const plans = []

  for (const table of fromTables) {
    plans.push(
      planTable(
        table,
        await sourceColumnsOf(source, table),
        await targetColumnsOf(target, table),
      ),
    )
  }

  const problems = plans.flatMap((plan) => plan.problems)

  if (problems.length > 0) {
    throw new Error(`the schemas do not match:\n${problems.join('\n')}`)
  }

  const stats = { strippedNul: 0 }
  const tables = []
  const sequences = []

  await target.query('begin')

  try {
    const constraints = await foreignKeys(target)

    for (const constraint of constraints) {
      await target.query(
        `alter table ${constraint.table} drop constraint ${quoteIdentifier(constraint.name)}`,
      )
    }

    for (const plan of plans) {
      const expected = await countSource(source, plan.table)
      const copied = await copyTable(source, target, plan, stats).catch(
        (error) => {
          throw new Error(`${plan.table}: ${error.message}`)
        },
      )
      const stored = await countTarget(target, plan.table)

      if (copied !== expected || stored !== expected) {
        throw new Error(
          `${plan.table}: MySQL has ${expected} rows, copied ${copied}, PostgreSQL has ${stored}`,
        )
      }

      tables.push({ table: plan.table, source: expected, target: stored })
      log(`${plan.table}: ${stored} rows`)
    }

    for (const constraint of constraints) {
      try {
        await target.query(
          `alter table ${constraint.table} add constraint ${quoteIdentifier(constraint.name)} ${constraint.definition}`,
        )
      } catch (error) {
        throw new Error(
          `foreign key ${constraint.name} on ${constraint.table} does not hold for the copied rows: ${error.message}`,
        )
      }
    }

    for (const owned of await ownedSequences(target)) {
      const { rows } = await target.query(
        `select setval($1::regclass, coalesce((select max(${quoteIdentifier(owned.column)}) from ${quoteIdentifier(owned.table)}), 0) + 1, false) as next`,
        [owned.sequence],
      )

      sequences.push({ sequence: owned.sequence, next: Number(rows[0].next) })
    }

    await target.query('commit')
  } catch (error) {
    await target.query('rollback')
    throw error
  }

  for (const table of toTables.filter(
    (name) => !tables.some((entry) => entry.table === name),
  )) {
    tables.push({ table, source: 0, target: await countTarget(target, table) })
  }

  tables.sort((left, right) => left.table.localeCompare(right.table))

  return {
    tables,
    sequences,
    strippedNul: stats.strippedNul,
    warnings: await emailWarnings(target),
  }
}

async function main() {
  const env = process.env
  const mysql = (await import('mysql2/promise')).default

  const source = await mysql.createConnection(
    mysqlOptions(requiredUrl(env, SOURCE_URL_KEY), env),
  )

  const target = new pg.Client(
    postgresOptions(requiredUrl(env, TARGET_URL_KEY), env),
  )

  await target.connect()

  try {
    await source.query(
      'set session transaction isolation level repeatable read',
    )
    await source.query('start transaction with consistent snapshot, read only')

    const report = await copyDatabase({
      source,
      target,
      log: (line) => console.log(`[copy] ${line}`),
    })

    console.log(formatReport(report))
  } finally {
    await source.end()
    await target.end()
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main().catch((error) => {
    console.error('[copy] stopped:', error.message ?? error)
    process.exitCode = 1
  })
}
