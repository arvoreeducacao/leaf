import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { Signer } from '@aws-sdk/rds-signer'
import awsSslProfiles from 'aws-ssl-profiles'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'

import * as schema from './schema'

export const MIGRATIONS_FOLDER = 'drizzle/pg'
export const MIGRATIONS_SCHEMA = 'drizzle'
export const MIGRATIONS_TABLE = '__drizzle_migrations'

pg.defaults.parseInputDatesAsUTC = true

export function databaseUrl() {
  const url = process.env.DATABASE_URL?.trim()

  if (!url) {
    throw new Error('DATABASE_URL is not defined')
  }

  return url
}

type DatabaseEnv = Record<string, string | undefined>

export type IamTokenSource = (target: {
  host: string
  port: number
  user: string
  region: string
}) => Promise<string>

const signers = new Map<string, Signer>()

const rdsIamToken: IamTokenSource = ({ host, port, user, region }) => {
  const key = `${host}:${port}:${user}:${region}`
  let signer = signers.get(key)

  if (!signer) {
    signer = new Signer({ hostname: host, port, username: user, region })
    signers.set(key, signer)
  }

  return signer.getAuthToken()
}

function iamRegion(env: DatabaseEnv) {
  const region =
    env.DATABASE_IAM_REGION?.trim() ||
    env.AWS_REGION?.trim() ||
    env.AWS_DEFAULT_REGION?.trim()

  if (!region) {
    throw new Error(
      'DATABASE_IAM_AUTH needs DATABASE_IAM_REGION or AWS_REGION to sign the token',
    )
  }

  return region
}

function authentication(
  target: { host: string; port: number; user: string },
  password: string,
  env: DatabaseEnv,
  tokenSource: IamTokenSource,
): pg.PoolConfig {
  if (env.DATABASE_IAM_AUTH?.trim() !== 'true') {
    return { password }
  }

  const region = iamRegion(env)

  return {
    ssl: { ca: awsSslProfiles.ca, rejectUnauthorized: true },
    password: () => tokenSource({ ...target, region }),
  }
}

export function connectionOptions(
  url: string,
  env: DatabaseEnv = process.env,
  tokenSource: IamTokenSource = rdsIamToken,
): pg.PoolConfig {
  const parsed = new URL(url)

  const target = {
    host: parsed.hostname,
    port: parsed.port.length > 0 ? Number(parsed.port) : 5432,
    user: decodeURIComponent(parsed.username),
  }

  return {
    ...target,
    ...authentication(
      target,
      decodeURIComponent(parsed.password),
      env,
      tokenSource,
    ),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
    max: Number(env.DATABASE_POOL_SIZE ?? 10),
    keepAlive: true,
  }
}

export function createPool(url: string, extra: pg.PoolConfig = {}) {
  const pool = new pg.Pool({ ...connectionOptions(url), ...extra })

  pool.on('error', (error) => {
    console.error('database pool error', error)
  })

  return pool
}

const BUILD_PHASE = 'phase-production-build'
const LOCK_TIMEOUT_MS = 120_000
const LOCK_POLL_MS = 500

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function withMigrationLock<T>(
  pool: pg.Pool,
  run: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect()

  try {
    const { rows: databases } = await client.query<{ name: string }>(
      'select current_database() as name',
    )

    const lock = `leaf:migrations:${databases[0]?.name ?? 'default'}`
    const deadline = Date.now() + LOCK_TIMEOUT_MS

    for (;;) {
      const { rows } = await client.query<{ granted: boolean }>(
        'select pg_try_advisory_lock(hashtext($1)) as granted',
        [lock],
      )

      if (rows[0]?.granted === true) {
        break
      }

      if (Date.now() >= deadline) {
        throw new Error(`could not acquire the migration lock ${lock}`)
      }

      await wait(LOCK_POLL_MS)
    }

    try {
      return await run(client)
    } finally {
      await client.query('select pg_advisory_unlock(hashtext($1))', [lock])
    }
  } finally {
    client.release()
  }
}

async function alignRecordedTimestamps(client: pg.PoolClient, folder: string) {
  const { rows } = await client.query<{ name: string | null }>(
    'select to_regclass($1) as name',
    [`"${MIGRATIONS_SCHEMA}"."${MIGRATIONS_TABLE}"`],
  )

  if (!rows[0]?.name) {
    return
  }

  for (const migration of readMigrationFiles({ migrationsFolder: folder })) {
    await client.query(
      `update "${MIGRATIONS_SCHEMA}"."${MIGRATIONS_TABLE}" set created_at = $1 where hash = $2 and created_at <> $1`,
      [migration.folderMillis, migration.hash],
    )
  }
}

export async function runMigrations(pool: pg.Pool) {
  const folder = join(process.cwd(), MIGRATIONS_FOLDER)

  if (!existsSync(folder) || process.env.NEXT_PHASE === BUILD_PHASE) {
    return
  }

  await withMigrationLock(pool, async (client) => {
    await alignRecordedTimestamps(client, folder)

    await migrate(drizzle(client, { schema }), {
      migrationsFolder: folder,
      migrationsSchema: MIGRATIONS_SCHEMA,
      migrationsTable: MIGRATIONS_TABLE,
    })
  })
}

export function gated<T extends object>(pool: T, ready: Promise<unknown>): T {
  const deferred = new Set(['query', 'connect'])

  return new Proxy(pool, {
    get(target, property) {
      const value = Reflect.get(target, property)

      if (typeof value !== 'function') {
        return value
      }

      if (deferred.has(String(property))) {
        return async (...args: Array<unknown>) => {
          await ready
          return Reflect.apply(value, target, args)
        }
      }

      return value.bind(target)
    },
  })
}

export function connect(pool: pg.Pool, ready: Promise<unknown>) {
  return drizzle(gated(pool, ready), { schema })
}
