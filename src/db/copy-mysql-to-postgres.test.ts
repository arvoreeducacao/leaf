import { Readable } from 'node:stream'

import pg from 'pg'
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

vi.mock('@/db', async () => {
  const { createTestDb } = await import('@/db/testing')

  return createTestDb()
})

import {
  batchSizeFor,
  buildInsert,
  convertValue,
  copyDatabase,
  planTable,
  searchableText as copySearchableText,
} from '../../scripts/copy-mysql-to-postgres.mjs'
import { searchableText } from '../lib/search-index'
import { connectionOptions } from './connection'
import { resetDatabase, testDatabaseUrl } from './testing'

type Row = Record<string, unknown>

type SourceTable = { columns: Array<string>; rows: Array<Row> }

const DERIVED = new Set([
  'documents_fts.title_vector',
  'documents_fts.body_vector',
])

function fakeMysql(tables: Record<string, SourceTable>) {
  const rowsOf = (sql: string) => {
    const match = /from `([^`]+)`/.exec(sql)
    const table = match ? tables[match[1]] : undefined

    if (!table) {
      throw new Error(`unexpected source query: ${sql}`)
    }

    return table.rows
  }

  return {
    async query(sql: string, params: Array<unknown> = []) {
      if (sql.includes('information_schema.tables')) {
        return [Object.keys(tables).map((name) => ({ name }))]
      }

      if (sql.includes('information_schema.columns')) {
        return [tables[String(params[0])].columns.map((name) => ({ name }))]
      }

      if (sql.includes('count(*)')) {
        return [[{ total: rowsOf(sql).length }]]
      }

      throw new Error(`unexpected source query: ${sql}`)
    },
    connection: {
      query(sql: string) {
        return { stream: () => Readable.from(rowsOf(sql)) }
      },
    },
  }
}

let target: pg.Client
let sourceShape: Record<string, Array<string>> = {}

async function foreignKeyCount() {
  const { rows } = await target.query<{ total: string }>(
    `select count(*) as total from pg_constraint
     where contype = 'f' and connamespace = 'public'::regnamespace`,
  )

  return Number(rows[0].total)
}

async function loadSourceShape() {
  const { rows } = await target.query<{
    table: string
    column: string
    generated: string
  }>(
    `select table_name as "table", column_name as "column", is_generated as generated
     from information_schema.columns
     where table_schema = 'public'
     order by table_name, ordinal_position`,
  )

  const shape: Record<string, Array<string>> = {}

  for (const row of rows) {
    if (
      row.generated === 'ALWAYS' ||
      DERIVED.has(`${row.table}.${row.column}`)
    ) {
      continue
    }

    shape[row.table] = [...(shape[row.table] ?? []), row.column]
  }

  return shape
}

function sourceWith(rows: Record<string, Array<Row>>) {
  return fakeMysql(
    Object.fromEntries(
      Object.entries(sourceShape).map(([table, columns]) => [
        table,
        {
          columns,
          rows: (rows[table] ?? []).map((row) =>
            Object.fromEntries(
              columns.map((column) => [column, row[column] ?? null]),
            ),
          ),
        },
      ]),
    ),
  )
}

const people = [
  {
    id: 'u1',
    name: 'Ana Ção',
    email: 'ana@example.com',
    email_verified: 1,
    created_at: '2026-01-02 03:04:05.120',
    updated_at: '2026-01-02 03:04:05.000',
  },
]

const documentRows = [
  {
    id: 'a-child',
    owner_id: 'u1',
    parent_id: 'z-parent',
    kind: 'row',
    title: 'Linha\u0000nula',
    cover_position: 50,
    created_at: '2026-01-01 00:00:00.011',
    updated_at: '2026-01-05 12:00:00.000',
  },
  {
    id: 'z-parent',
    owner_id: 'u1',
    kind: 'database',
    title: 'Férias',
    default_template_id: 'a-child',
    cover_position: 50,
    created_at: '2026-01-01 00:00:00.010',
    updated_at: '2026-01-05 12:00:00.120',
  },
]

const seeded = {
  user: people,
  documents: documentRows,
  document_realtime_state: [
    {
      document_id: 'z-parent',
      identity: 'ident',
      state: Buffer.from([0, 255, 16, 0]),
      updated_at: '2026-01-01 00:00:00.015',
    },
  ],
  documents_fts: [
    {
      document_id: 'z-parent',
      title: 'Férias',
      body: 'Política de férias da Árvore',
      indexed_at: '2026-01-05 12:00:00.120',
    },
  ],
}

beforeAll(async () => {
  await resetDatabase()

  target = new pg.Client(connectionOptions(testDatabaseUrl()))
  await target.connect()
  sourceShape = await loadSourceShape()
})

beforeEach(async () => {
  await resetDatabase()
})

afterAll(async () => {
  await resetDatabase()
  await target.end()
})

describe('the copy helpers', () => {
  it('folds text for search exactly like the app does', () => {
    const samples = [
      'Férias da Árvore',
      'e-mail: Ana@Example.com',
      'ÇÃO 2026 – “x”',
    ]

    expect(samples.map(copySearchableText)).toEqual(samples.map(searchableText))
  })

  it('turns MySQL booleans, binaries and NUL characters into PostgreSQL values', () => {
    const stats = { strippedNul: 0 }

    expect(convertValue(1, { udtName: 'bool' }, stats)).toBe(true)
    expect(convertValue(0, { udtName: 'bool' }, stats)).toBe(false)
    expect(convertValue(null, { udtName: 'bool' }, stats)).toBeNull()
    expect(convertValue(Buffer.from([1]), { udtName: 'bytea' }, stats)).toEqual(
      Buffer.from([1]),
    )
    expect(convertValue('a\u0000b', { udtName: 'varchar' }, stats)).toBe('ab')
    expect(stats.strippedNul).toBe(1)
  })

  it('computes the search vectors and rejects columns that would be lost', () => {
    const columns = [
      {
        name: 'document_id',
        udtName: 'varchar',
        nullable: false,
        hasDefault: false,
        generated: false,
      },
      {
        name: 'title_vector',
        udtName: 'tsvector',
        nullable: false,
        hasDefault: false,
        generated: false,
      },
      {
        name: 'search_vector',
        udtName: 'tsvector',
        nullable: true,
        hasDefault: false,
        generated: true,
      },
    ]

    const plan = planTable('documents_fts', ['document_id', 'title'], columns)

    expect(plan.copied.map((column: { name: string }) => column.name)).toEqual([
      'document_id',
    ])
    expect(plan.problems).toEqual([
      'documents_fts.title exists in MySQL and not in PostgreSQL',
    ])

    const insert = buildInsert(plan, [{ document_id: 'd1', title: 'Férias' }], {
      strippedNul: 0,
    })

    expect(insert.text).toBe(
      `insert into "documents_fts" ("document_id", "title_vector") values ($1, to_tsvector('simple', $2))`,
    )
    expect(insert.values).toEqual(['d1', 'ferias'])
  })

  it('keeps every batch under the PostgreSQL parameter limit', () => {
    const wide = {
      copied: Array.from({ length: 400 }, () => ({})),
      computed: [],
    }

    expect(batchSizeFor(wide) * 400).toBeLessThanOrEqual(65_535)
  })
})

describe('copyDatabase', () => {
  it('copies every row with its ids, restores the foreign keys and counts each table', async () => {
    const before = await foreignKeyCount()

    const report = await copyDatabase({ source: sourceWith(seeded), target })

    const byTable = Object.fromEntries(
      report.tables.map(
        (entry: { table: string; source: number; target: number }) => [
          entry.table,
          entry,
        ],
      ),
    )

    expect(byTable.documents).toEqual({
      table: 'documents',
      source: 2,
      target: 2,
    })
    expect(byTable.user).toEqual({ table: 'user', source: 1, target: 1 })
    expect(report.strippedNul).toBe(1)
    expect(report.sequences).toEqual([])
    expect(await foreignKeyCount()).toBe(before)

    const { rows: documents } = await target.query(
      `select id, parent_id, default_template_id, title, updated_at::text as updated_at
       from documents order by id`,
    )

    expect(documents).toEqual([
      {
        id: 'a-child',
        parent_id: 'z-parent',
        default_template_id: null,
        title: 'Linhanula',
        updated_at: '2026-01-05 12:00:00',
      },
      {
        id: 'z-parent',
        parent_id: null,
        default_template_id: 'a-child',
        title: 'Férias',
        updated_at: '2026-01-05 12:00:00.12',
      },
    ])

    const { rows: state } = await target.query(
      `select encode(state, 'hex') as hex from document_realtime_state`,
    )

    expect(state).toEqual([{ hex: '00ff1000' }])

    const { rows: search } = await target.query(
      `select search_vector @@ to_tsquery('simple', 'ferias:* & arvore:*') as found
       from documents_fts`,
    )

    expect(search).toEqual([{ found: true }])
  })

  it('refuses to copy over a PostgreSQL that already has rows', async () => {
    await copyDatabase({ source: sourceWith(seeded), target })

    await expect(
      copyDatabase({ source: sourceWith(seeded), target }),
    ).rejects.toThrow(/not empty/)
  })

  it('rolls everything back when a copied row breaks a foreign key', async () => {
    const before = await foreignKeyCount()

    const orphan = {
      ...seeded,
      document_visits: [
        {
          user_id: 'u1',
          document_id: 'ghost',
          visited_at: '2026-01-01 00:00:00.000',
        },
      ],
    }

    await expect(
      copyDatabase({ source: sourceWith(orphan), target }),
    ).rejects.toThrow(/document_visits_document_id_documents_id_fk/)

    const { rows } = await target.query<{ total: string }>(
      'select count(*) as total from documents',
    )

    expect(Number(rows[0].total)).toBe(0)
    expect(await foreignKeyCount()).toBe(before)
  })

  it('stops when MySQL has a table PostgreSQL does not know', async () => {
    const source = fakeMysql({
      ...Object.fromEntries(
        Object.entries(sourceShape).map(([table, columns]) => [
          table,
          { columns, rows: [] },
        ]),
      ),
      legacy_table: { columns: ['id'], rows: [] },
    })

    await expect(copyDatabase({ source, target })).rejects.toThrow(
      /legacy_table/,
    )
  })
})
