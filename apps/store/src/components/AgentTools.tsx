import { useRouter } from '@tanstack/react-router'
import { useEffect } from 'react'
import { hasModelContext } from '#/lib/webmcp'

/**
 * WebMCP tools for browser agents, registered while the store is open.
 * Lazy-loaded only in browsers that expose WebMCP so regular visitors never download it.
 */
export function AgentTools() {
  const router = useRouter()
  useEffect(() => {
    if (!hasModelContext()) return
    const controller = new AbortController()
    void import('./agent-tools-register').then(({ registerAgentTools }) => {
      if (!controller.signal.aborted) registerAgentTools(router, controller.signal)
    })
    return () => controller.abort()
  }, [router])
  return null
}
