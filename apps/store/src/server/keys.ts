import { createServerFn } from '@tanstack/react-start'
import { getRequestHeader } from '@tanstack/react-start/server'
import { env } from 'cloudflare:workers'
import { createCreator, creatorGames, manageCredentials } from './creators'
import { expectRecord, expectString } from './limits'
import { allowedByIp } from './rate-limit'
import { passedTurnstile } from './turnstile'

/** Issues a creator key after a Turnstile check. Shown once; only its hash is stored. */
export const createCreatorKey = createServerFn({ method: 'POST' })
  .validator((input: unknown): { grownUp: true; turnstileToken: string } => {
    const data = expectRecord(input)
    if (data.grownUp !== true) throw new Error('Grown-up confirmation is required.')
    return { grownUp: true, turnstileToken: expectString(data.turnstileToken, 1, 4096, 'Turnstile token') }
  })
  .handler(async ({ data }) => {
    const ip = getRequestHeader('cf-connecting-ip') ?? 'unknown'
    if (!(await allowedByIp(env.KEY_LIMITER, ip))) {
      throw new Error('Too many keys from this network. Please wait a minute.')
    }
    if (!(await passedTurnstile(data.turnstileToken, ip, 'creator-key'))) {
      throw new Error("We couldn't check that you're a person. Please try again.")
    }
    return createCreator()
  })

/** Rotation preserves ownership. Recovery also works after the creator key was revoked. */
export const manageCreatorKey = createServerFn({ method: 'POST' })
  .validator((input: unknown): { credential: string; action: 'rotate' | 'revoke' } => {
    const data = expectRecord(input)
    if (data.action !== 'rotate' && data.action !== 'revoke') throw new Error('Invalid action.')
    return { credential: expectString(data.credential, 1, 100, 'credential'), action: data.action }
  })
  .handler(async ({ data }) => {
    const ip = getRequestHeader('cf-connecting-ip') ?? 'unknown'
    if (!(await allowedByIp(env.KEY_LIMITER, ip))) throw new Error('Too many attempts. Wait a minute.')
    return manageCredentials(data.credential, data.action)
  })

/** A creator's games and their private links, from their creator key or recovery code. Read-only. */
export const listCreatorGames = createServerFn({ method: 'POST' })
  .validator((input: unknown): { credential: string } => {
    const data = expectRecord(input)
    return { credential: expectString(data.credential, 1, 100, 'credential') }
  })
  .handler(async ({ data }) => {
    const ip = getRequestHeader('cf-connecting-ip') ?? 'unknown'
    if (!(await allowedByIp(env.KEY_LIMITER, ip))) throw new Error('Too many attempts. Wait a minute.')
    return creatorGames(data.credential)
  })
