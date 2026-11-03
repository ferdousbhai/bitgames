import { GAME_FRAME_SCRIPT } from '../lib/game-frame.ts'

/** Cloudflare Turnstile (src/components/Turnstile.tsx): its script and its challenge frame. */
const TURNSTILE = 'https://challenges.cloudflare.com'

/** A fresh value for each page. Only inline scripts carrying it (TanStack Start's own) may run. */
export function cspNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
}

let frameScriptHash: Promise<string> | undefined

/** CSP source for the game wrapper's script: srcdoc frames inherit this page's policy (src/lib/game-frame.ts). */
function gameFrameScriptSource(): Promise<string> {
  frameScriptHash ??= crypto.subtle
    .digest('SHA-256', new TextEncoder().encode(GAME_FRAME_SCRIPT))
    .then((digest) => `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`)
  return frameScriptHash
}

/**
 * The store's page policy. This origin holds the admin key, shows creator keys
 * and keeps children's talking-character memory, so scripts come only from here
 * (plus Turnstile), never inline without the page's nonce. Games play in
 * same-origin /game-assets/ frames under their own sandboxed policy. Multiplayer
 * signaling is a same-origin WebSocket; STUN (stun.cloudflare.com, in
 * GameFrame.tsx) is not a CSP fetch, so it needs no entry.
 */
export async function documentCsp(nonce: string, origin: string): Promise<string> {
  const socket = origin.replace(/^http/, 'ws')
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' ${await gameFrameScriptSource()} ${TURNSTILE}`,
    // React style props and the game wrapper's <style>.
    "style-src 'self' 'unsafe-inline'",
    // Vite inlines the smallest Fredoka subsets as data: URLs.
    "font-src 'self' data:",
    "img-src 'self' data: blob:",
    `connect-src 'self' ${socket}`,
    `frame-src 'self' ${TURNSTILE}`,
    "worker-src 'self' blob:",
    "form-action 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
  ].join('; ')
}

/** Shared document defenses. Keep game asset sandbox policies and API responses intact. */
export async function secureDocument(response: Response, nonce: string, origin: string): Promise<Response> {
  if (!response.headers.get('content-type')?.includes('text/html')) return response
  const headers = new Headers(response.headers)
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('X-Frame-Options', 'DENY')
  headers.set('Referrer-Policy', 'no-referrer')
  headers.set('Strict-Transport-Security', 'max-age=31536000')
  if (!headers.has('Content-Security-Policy')) headers.set('Content-Security-Policy', await documentCsp(nonce, origin))
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}
