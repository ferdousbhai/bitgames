import { cspNonce, secureDocument } from './server/security-headers'
import handler, { createServerEntry } from '@tanstack/react-start/server-entry'
import { env } from 'cloudflare:workers'
import { recheckLive } from './server/games-store'
import { isGameId } from './server/limits'
import { allowedByIp } from './server/rate-limit'
import { serveGameAsset } from './server/game-assets'

import { chosenAddress, nearbyKey } from './server/nearby'
import { CODE_HEADER, GATE_HEADER } from './server/room'
import { handleTalk, handleTalkPass, pruneTalkUsage } from './server/talk'

export { GameRoom } from './server/room'
import type { Nearby } from './server/nearby-room'
export { Nearby } from './server/nearby-room'

/**
 * Room codes are three animals, sent as three indexes into the parent page's
 * animal list. A device joining from the nearby list names the listing instead.
 */
const ROOM_PATH = /^\/rooms\/([a-z0-9-]{1,64})\/(\d{1,2}-\d{1,2}-\d{1,2}|listed\/[0-9a-f]{32})$/
const NEARBY_PATH = /^\/nearby\/([a-z0-9-]{1,64})$/

/** Only pages served by this site may connect, so other sites can't use these as a free relay. */
function sameOrigin(request: Request, origin: string): boolean {
  return request.headers.get('origin') === origin
}

/** The address the request came from. */
function requestIp(request: Request): string {
  return request.headers.get('cf-connecting-ip') ?? ''
}

/**
 * The Nearby list a request is about: the network of the caller's own address,
 * or of one of its public addresses from STUN (?addr=). A caller can name any
 * public address, but a list only shows a host's animal, and joining from it
 * still needs the host's tap.
 */
async function nearbyFor(request: Request, url: URL, gameId: string) {
  const address = chosenAddress(requestIp(request), url.searchParams.get('addr'))
  const name = address && (await nearbyKey(gameId, address))
  // The binding names the class by string, so its RPC methods aren't inferred.
  const lists = env.NEARBY as DurableObjectNamespace<Nearby>
  return name ? lists.get(lists.idFromName(name)) : null
}

/**
 * Multiplayer signaling: /rooms/<gameId>/<code>?peer=<id> upgrades to a
 * WebSocket on the GameRoom for that game and code, letting the device straight
 * in. /rooms/<gameId>/listed/<listing>?addr=... finds the room behind a nearby
 * listing, and the host must let the device in.
 */
async function handleRoom(request: Request, url: URL, gameId: string, target: string): Promise<Response> {
  if (!sameOrigin(request, url.origin)) return new Response('Forbidden', { status: 403 })
  if (!isGameId(gameId)) return new Response('Not found', { status: 404 })
  if (!(await allowedByIp(env.ROOM_LIMITER, requestIp(request) || 'unknown'))) {
    return new Response('Too many rooms', { status: 429 })
  }
  const listed = target.startsWith('listed/')
  let code = target
  if (listed) {
    const nearby = await nearbyFor(request, url, gameId)
    const found = nearby && (await nearby.codeFor(target.slice('listed/'.length)))
    if (!found) return new Response('That game has ended', { status: 404 })
    code = found
  }
  // Only the Worker decides whether a join is gated; a client can't set this.
  const headers = new Headers(request.headers)
  headers.set(GATE_HEADER, listed ? '1' : '0')
  headers.set(CODE_HEADER, code)
  const room = env.ROOMS.get(env.ROOMS.idFromName(`${gameId}/${code}`))
  return room.fetch(new Request(request, { headers }))
}

/** /nearby/<gameId>?addr=<public address> upgrades to a WebSocket on that network's list of family games. */
async function handleNearby(request: Request, url: URL, gameId: string): Promise<Response> {
  if (!sameOrigin(request, url.origin)) return new Response('Forbidden', { status: 403 })
  if (!isGameId(gameId)) return new Response('Not found', { status: 404 })
  if (!(await allowedByIp(env.NEARBY_LIMITER, requestIp(request) || 'unknown'))) {
    return new Response('Too many requests', { status: 429 })
  }
  const nearby = await nearbyFor(request, url, gameId)
  if (!nearby) return new Response('Network not recognised', { status: 422 })
  return nearby.fetch(request)
}

const entry = createServerEntry({
  fetch(request, opts) {
    return handler.fetch(request, opts)
  },
})

const NON_DOCUMENT_PATHS = new Set(['/mcp', '/api/review', '/llms.txt', '/llms-full.txt'])

export default {
  ...entry,
  fetch(request: Request, _env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url)
    const { pathname } = url
    if (pathname.startsWith('/game-assets/')) return serveGameAsset(request, ctx, url)
    // Talking characters (src/server/talk.ts): only BitGames pages may ask.
    if (pathname === '/api/talk' || pathname === '/api/talk/pass') {
      if (!sameOrigin(request, url.origin)) return Promise.resolve(new Response('Forbidden', { status: 403 }))
      return pathname === '/api/talk' ? handleTalk(request, ctx) : handleTalkPass(request)
    }
    const room = ROOM_PATH.exec(pathname)
    if (room) return handleRoom(request, url, room[1]!, room[2]!)
    const nearby = NEARBY_PATH.exec(pathname)
    if (nearby) return handleNearby(request, url, nearby[1]!)
    if (pathname.startsWith('/_serverFn/') || NON_DOCUMENT_PATHS.has(pathname)) {
      return entry.fetch(request)
    }
    // Each page's inline scripts carry this nonce (router.tsx), and its CSP allows only them.
    const nonce = cspNonce()
    return Promise.resolve(entry.fetch(request, { context: { nonce } })).then((response) => secureDocument(response, nonce, url.origin))
  },
  /** Every few minutes: re-check one published game's files (see recheckLive). */
  scheduled(_controller: ScheduledController, _env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(recheckLive())
    ctx.waitUntil(pruneTalkUsage())
  },
}
