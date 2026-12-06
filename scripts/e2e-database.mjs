import { existsSync } from 'node:fs'
import { join } from 'node:path'

import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'

import { postgresOptions } from './database-connection.mjs'

export function loadLocalEnv(projectRoot) {
  const file = join(projectRoot, '.env.local')

  if (existsSync(file)) {
    process.loadEnvFile(file)
  }
}

export function sandboxDatabaseUrl(key, database) {
  const explicit = process.env[key]?.trim()

  if (explicit) {
    return explicit
  }

  const base = process.env.DATABASE_URL?.trim()

  if (!base) {
    throw new Error(`set ${key} or DATABASE_URL in .env.local`)
  }

  const url = new URL(base)
  url.pathname = `/${database}`

  return url.toString()
}

export async function prepareDatabase(url, projectRoot) {
  const options = { ...postgresOptions(url), connectionTimeoutMillis: 20_000 }

  const client = new pg.Client(options)

  await client.connect()

  try {
    await client.query(
      'drop schema if exists drizzle cascade; drop schema if exists public cascade; create schema public',
    )
  } finally {
    await client.end()
  }

  const pool = new pg.Pool(options)

  try {
    await migrate(drizzle(pool), {
      migrationsFolder: join(projectRoot, 'drizzle/pg'),
      migrationsSchema: 'drizzle',
    })
  } finally {
    await pool.end()
  }
}
