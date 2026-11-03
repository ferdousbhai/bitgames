import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { it } from 'node:test'
import { GAME_FRAME_SCRIPT, gameFrameDocument } from '../src/lib/game-frame.ts'
import { cspNonce, documentCsp, secureDocument } from '../src/server/security-headers.ts'

const ORIGIN = 'https://bitgames.store'
const directives = (policy: string) => new Map(policy.split('; ').map((d) => [d.split(' ')[0]!, d.split(' ').slice(1)]))

it('store pages run only their own scripts, the nonced inline ones, the game wrapper and Turnstile', async () => {
  const nonce = cspNonce()
  assert.match(nonce, /^[A-Za-z0-9+/]{22}==$/)
  assert.notEqual(nonce, cspNonce())
  const policy = directives(await documentCsp(nonce, ORIGIN))
  const hash = `'sha256-${createHash('sha256').update(GAME_FRAME_SCRIPT).digest('base64')}'`
  assert.deepEqual(policy.get('script-src'), ["'self'", `'nonce-${nonce}'`, hash, 'https://challenges.cloudflare.com'])
  assert.deepEqual(policy.get('default-src'), ["'self'"])
  assert.deepEqual(policy.get('connect-src'), ["'self'", 'wss://bitgames.store'])
  assert.deepEqual(policy.get('frame-src'), ["'self'", 'https://challenges.cloudflare.com'])
  assert.deepEqual(policy.get('font-src'), ["'self'", 'data:'])
  assert.deepEqual(policy.get('object-src'), ["'none'"])
  assert.deepEqual(policy.get('frame-ancestors'), ["'none'"])
  assert.deepEqual(directives(await documentCsp(nonce, 'http://localhost:5173')).get('connect-src'), ["'self'", 'ws://localhost:5173'])
})

it('the hashed script is exactly the one the game wrapper inlines', () => {
  const document = gameFrameDocument(`${ORIGIN}/game-assets/12345678-1234-1234-1234-123456789abc/index.html`, ORIGIN)
  assert.equal(document.split('<script>').length, 2)
  assert.ok(document.includes(`<script>${GAME_FRAME_SCRIPT}</script>`))
})

it('pages get the policy; other responses and pages with their own policy keep theirs', async () => {
  const page = await secureDocument(new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }), 'abc', ORIGIN)
  assert.match(page.headers.get('content-security-policy')!, /script-src 'self' 'nonce-abc' /)
  const json = await secureDocument(Response.json({}), 'abc', ORIGIN)
  assert.equal(json.headers.get('content-security-policy'), null)
  const own = await secureDocument(new Response('', { headers: { 'content-type': 'text/html', 'content-security-policy': "default-src 'none'" } }), 'abc', ORIGIN)
  assert.equal(own.headers.get('content-security-policy'), "default-src 'none'")
})
