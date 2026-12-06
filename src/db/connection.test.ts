import { describe, expect, it } from 'vitest'

import { connectionOptions } from './connection'

const URL_WITH_PASSWORD = 'postgres://leaf:s3cret@db.example.com:5432/leaf'
const URL_WITHOUT_PASSWORD = 'postgres://leaf_app@db.example.com/leaf'

describe('connectionOptions', () => {
  it('uses the password from the URL by default', () => {
    const options = connectionOptions(URL_WITH_PASSWORD, {})

    expect(options.password).toBe('s3cret')
    expect(options.ssl).toBeUndefined()
    expect(options.port).toBe(5432)
    expect(options.database).toBe('leaf')
  })

  it('signs a fresh IAM token for every new connection over verified TLS', async () => {
    const targets: Array<unknown> = []
    let issued = 0

    const options = connectionOptions(
      URL_WITHOUT_PASSWORD,
      { DATABASE_IAM_AUTH: 'true', DATABASE_IAM_REGION: 'us-east-1' },
      async (target) => {
        targets.push(target)
        issued += 1

        return `token-${issued}`
      },
    )

    expect(options.user).toBe('leaf_app')
    expect(options.database).toBe('leaf')
    expect(options.ssl).toMatchObject({ rejectUnauthorized: true })
    expect((options.ssl as { ca: Array<string> }).ca.length).toBeGreaterThan(0)

    const password = options.password

    expect(typeof password).toBe('function')

    const sign = password as () => Promise<string>

    expect(await sign()).toBe('token-1')
    expect(await sign()).toBe('token-2')
    expect(targets[0]).toEqual({
      host: 'db.example.com',
      port: 5432,
      user: 'leaf_app',
      region: 'us-east-1',
    })
  })

  it('ignores a password left in the URL once IAM is on', () => {
    const options = connectionOptions(URL_WITH_PASSWORD, {
      DATABASE_IAM_AUTH: 'true',
      AWS_REGION: 'us-east-1',
    })

    expect(typeof options.password).toBe('function')
  })

  it('refuses IAM without a region to sign with', () => {
    expect(() =>
      connectionOptions(URL_WITHOUT_PASSWORD, { DATABASE_IAM_AUTH: 'true' }),
    ).toThrow(/DATABASE_IAM_REGION/)
  })

  it('sizes the pool from DATABASE_POOL_SIZE', () => {
    const options = connectionOptions(URL_WITH_PASSWORD, {
      DATABASE_POOL_SIZE: '3',
    })

    expect(options.max).toBe(3)
  })
})
