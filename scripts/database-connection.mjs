import { Signer } from '@aws-sdk/rds-signer'
import awsSslProfiles from 'aws-ssl-profiles'
import pg from 'pg'

pg.defaults.parseInputDatesAsUTC = true

function iamEnabled(env) {
  return env.DATABASE_IAM_AUTH?.trim() === 'true'
}

function iamRegion(env) {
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

function iamToken({ host, port, user, region }) {
  return new Signer({
    hostname: host,
    port,
    username: user,
    region,
  }).getAuthToken()
}

function targetOf(url, defaultPort) {
  const parsed = new URL(url)

  return {
    host: parsed.hostname,
    port: parsed.port.length > 0 ? Number(parsed.port) : defaultPort,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
  }
}

export function postgresOptions(url, env = process.env) {
  const { password, ...target } = targetOf(url, 5432)

  if (!iamEnabled(env)) {
    return { ...target, password, keepAlive: true }
  }

  const region = iamRegion(env)

  return {
    ...target,
    keepAlive: true,
    ssl: { ca: awsSslProfiles.ca, rejectUnauthorized: true },
    password: () => iamToken({ ...target, region }),
  }
}

export function mysqlOptions(url, env = process.env) {
  const { password, ...target } = targetOf(url, 3306)

  const shared = {
    ...target,
    charset: 'UTF8MB4_UNICODE_CI',
    dateStrings: true,
    timezone: 'Z',
    supportBigNumbers: true,
    bigNumberStrings: true,
  }

  if (!iamEnabled(env)) {
    return { ...shared, password }
  }

  const region = iamRegion(env)

  return {
    ...shared,
    ssl: { ca: awsSslProfiles.ca, rejectUnauthorized: true },
    authPlugins: {
      mysql_clear_password: () => async () =>
        Buffer.from(`${await iamToken({ ...target, region })}\0`),
    },
  }
}

export function requiredUrl(env, key) {
  const value = env[key]?.trim()

  if (!value) {
    throw new Error(`${key} is not defined`)
  }

  return value
}
