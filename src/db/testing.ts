import { getTableName, is } from 'drizzle-orm'
import { PgTable } from 'drizzle-orm/pg-core'
import type pg from 'pg'

import { connect, createPool, runMigrations } from './connection'
import * as schema from './schema'

const SEARCH_INDEX_TABLES = ['documents_fts', 'document_chunks']

export function testDatabaseUrl(): string {
  const base = process.env.LEAF_TEST_DATABASE_URL?.trim()

  if (!base) {
    throw new Error('LEAF_TEST_DATABASE_URL is not defined')
  }

  const worker = process.env.VITEST_POOL_ID ?? '1'
  const url = new URL(base)

  url.pathname = `/${url.pathname.replace(/^\//, '')}_${worker}`

  return url.toString()
}

function tableNames(): Array<string> {
  const names = Object.values(schema)
    .filter((value) => is(value, PgTable))
    .map((value) => getTableName(value as PgTable))

  return [...names, ...SEARCH_INDEX_TABLES]
}

const globalForTests = globalThis as unknown as {
  leafTestPool?: pg.Pool
  leafTestReady?: Promise<void>
}

function pool() {
  if (!globalForTests.leafTestPool) {
    globalForTests.leafTestPool = createPool(testDatabaseUrl(), { max: 4 })
  }

  return globalForTests.leafTestPool
}

function ready() {
  if (!globalForTests.leafTestReady) {
    globalForTests.leafTestReady = runMigrations(pool())
  }

  return globalForTests.leafTestReady
}

export function createTestDb() {
  return { db: connect(pool(), ready()), schema }
}

export async function resetDatabase() {
  await ready()

  const tables = tableNames()
    .map((name) => `"${name}"`)
    .join(', ')

  await pool().query(`truncate table ${tables} restart identity cascade`)
}
