import { describe, expect, it } from 'vitest'

import { validateDynamicClientRegistration } from '@/lib/mcp/client-registration'

const base = {
  client_name: 'Claude',
  redirect_uris: ['https://claude.ai/api/mcp/auth_callback'],
  grant_types: ['authorization_code', 'refresh_token'],
  token_endpoint_auth_method: 'none',
}

describe('dynamic client registration', () => {
  it('accepts a public client with an https redirect and forces application_type web', () => {
    const decision = validateDynamicClientRegistration(base)

    expect(decision.ok).toBe(true)

    if (decision.ok) {
      expect(decision.body.token_endpoint_auth_method).toBe('none')
      expect(decision.body.application_type).toBe('web')
    }
  })

  it('accepts http loopback for command line clients as native', () => {
    const decision = validateDynamicClientRegistration({
      ...base,
      redirect_uris: ['http://localhost:6274/oauth/callback', 'http://127.0.0.1:8123/cb'],
    })

    expect(decision.ok).toBe(true)

    if (decision.ok) {
      expect(decision.body.application_type).toBe('native')
    }
  })

  it('accepts the https callback of claude.com', () => {
    expect(
      validateDynamicClientRegistration({
        ...base,
        redirect_uris: ['https://claude.com/api/mcp/auth_callback'],
      }).ok,
    ).toBe(true)
  })

  it('accepts the exact Antigravity callback as a web client', () => {
    const decision = validateDynamicClientRegistration({
      ...base,
      redirect_uris: ['https://antigravity.google/oauth-callback'],
    })

    expect(decision.ok).toBe(true)

    if (decision.ok) {
      expect(decision.body.application_type).toBe('web')
    }
  })

  it('refuses any other redirect on the Antigravity host', () => {
    for (const redirect of [
      'https://antigravity.google/other-path',
      'https://antigravity.google/oauth-callback/extra',
      'https://antigravity.google/oauth-callback?next=https://atacante.example.com',
      'https://antigravity.google/oauth-callback#fragment',
      'https://antigravity.google/oauth-callback?',
      'https://antigravity.google/oauth-callback#',
      'https://antigravity.google/oauth-callback/',
      'https://ANTIGRAVITY.google/oauth-callback',
      'https://antigravity.google:8443/oauth-callback',
      'https://user@antigravity.google/oauth-callback',
      'https://sub.antigravity.google/oauth-callback',
      'http://antigravity.google/oauth-callback',
    ]) {
      expect(
        validateDynamicClientRegistration({ ...base, redirect_uris: [redirect] }),
      ).toMatchObject({ ok: false, error: 'invalid_redirect_uri' })
    }
  })

  it('refuses mixing the Antigravity callback with loopback', () => {
    expect(
      validateDynamicClientRegistration({
        ...base,
        redirect_uris: [
          'https://antigravity.google/oauth-callback',
          'http://localhost:1234/cb',
        ],
      }),
    ).toMatchObject({ ok: false, error: 'invalid_redirect_uri' })
  })

  it('refuses an https redirect outside claude.ai and claude.com', () => {
    for (const redirect of [
      'https://atacante.example.com/callback',
      'https://claude.ai.atacante.example.com/callback',
      'https://sub.claude.ai/callback',
      'https://leaf.arvore.com.br/callback',
    ]) {
      expect(
        validateDynamicClientRegistration({ ...base, redirect_uris: [redirect] }),
      ).toMatchObject({ ok: false, error: 'invalid_redirect_uri' })
    }
  })

  it('refuses a list that mixes claude.ai with an untrusted https host', () => {
    expect(
      validateDynamicClientRegistration({
        ...base,
        redirect_uris: [
          'https://claude.ai/api/mcp/auth_callback',
          'https://atacante.example.com/callback',
        ],
      }),
    ).toMatchObject({ ok: false, error: 'invalid_redirect_uri' })
  })

  it('refuses an http redirect outside the loopback', () => {
    const decision = validateDynamicClientRegistration({
      ...base,
      redirect_uris: ['http://exemplo.com/callback'],
    })

    expect(decision).toMatchObject({ ok: false, error: 'invalid_redirect_uri' })
  })

  it('refuses a custom scheme and mixing https with loopback', () => {
    expect(
      validateDynamicClientRegistration({
        ...base,
        redirect_uris: ['cursor://anysphere.cursor-mcp/callback'],
      }),
    ).toMatchObject({ ok: false, error: 'invalid_redirect_uri' })

    expect(
      validateDynamicClientRegistration({
        ...base,
        redirect_uris: ['https://claude.ai/cb', 'http://localhost:1234/cb'],
      }),
    ).toMatchObject({ ok: false, error: 'invalid_redirect_uri' })
  })

  it('registers a client that asked for a secret as a public one', () => {
    const decision = validateDynamicClientRegistration({
      ...base,
      token_endpoint_auth_method: 'client_secret_post',
    })

    expect(decision.ok).toBe(true)

    if (decision.ok) {
      expect(decision.body.token_endpoint_auth_method).toBe('none')
    }
  })

  it('refuses a client carrying its own client_secret', () => {
    expect(
      validateDynamicClientRegistration({ ...base, client_secret: 'segredo' }),
    ).toMatchObject({ ok: false, error: 'invalid_client_metadata' })
  })

  it('assumes a public client when the authentication method is omitted', () => {
    const { token_endpoint_auth_method: _omitted, ...withoutMethod } = base
    const decision = validateDynamicClientRegistration(withoutMethod)

    expect(decision.ok).toBe(true)

    if (decision.ok) {
      expect(decision.body.token_endpoint_auth_method).toBe('none')
    }
  })

  it('refuses grants other than authorization_code and refresh_token', () => {
    expect(
      validateDynamicClientRegistration({
        ...base,
        grant_types: ['client_credentials'],
      }),
    ).toMatchObject({ ok: false, error: 'invalid_client_metadata' })
  })

  it('exige redirect_uris', () => {
    expect(
      validateDynamicClientRegistration({ ...base, redirect_uris: [] }),
    ).toMatchObject({ ok: false, error: 'invalid_redirect_uri' })
  })
})
