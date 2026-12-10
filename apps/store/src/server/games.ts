import { createServerFn } from '@tanstack/react-start'
import { env } from 'cloudflare:workers'
import { listedGames } from './games-store'
import { expectRecord, isGameId } from './limits'
import { allowedByIp } from './rate-limit'

export const listGames = createServerFn({ method: 'GET' }).handler(() => listedGames())

function parseGameId(input: unknown): { id: string } {
  const id = expectRecord(input).id
  if (typeof id !== 'string' || !isGameId(id)) throw new Error('Invalid game id.')
  return { id }
}

/** Increments a counter and returns its new value, or null if the game isn't public or the caller is rate-limited. */
async function increment(id: string, column: 'plays' | 'likes') {
  if (!(await allowedByIp(env.LIKE_LIMITER))) return null
  const row = await env.DB.prepare(
    `UPDATE games SET ${column} = ${column} + 1 WHERE id = ? AND live = 1 RETURNING ${column} AS value`,
  )
    .bind(id)
    .first<{ value: number }>()
  return row?.value ?? null
}

export const recordPlay = createServerFn({ method: 'POST' })
  .validator(parseGameId)
  .handler(({ data }) => increment(data.id, 'plays'))

export const addLike = createServerFn({ method: 'POST' })
  .validator(parseGameId)
  .handler(({ data }) => increment(data.id, 'likes'))
