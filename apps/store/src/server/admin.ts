import { createServerFn } from '@tanstack/react-start'
import { env } from 'cloudflare:workers'
import { isAdminKey } from './admin-key'
import { expectRecord, expectString, isGameId, isUuid } from './limits'
import { decide, listForReview } from './review'

export type { ReviewGame as AdminGame } from './review'

async function requireAdmin(adminKey: string) {
  if (!(await isAdminKey(adminKey, env.ADMIN_LIMITER))) throw new Error('Wrong admin key.')
}

const DECISIONS = new Set(['approve', 'reject', 'unpublish'])

export const listForAdmin = createServerFn({ method: 'POST' })
  .validator((input: unknown): { adminKey: string } => {
    const data = expectRecord(input)
    return { adminKey: expectString(data.adminKey, 1, 200, 'admin key') }
  })
  .handler(async ({ data }) => {
    await requireAdmin(data.adminKey)
    return listForReview()
  })

export const reviewGame = createServerFn({ method: 'POST' })
  .validator(
    (
      input: unknown,
    ): {
      adminKey: string
      id: string
      decision: 'approve' | 'reject' | 'unpublish'
      note?: string
      revision: string
      submissionId?: string
    } => {
      const data = expectRecord(input)
      const adminKey = expectString(data.adminKey, 1, 200, 'admin key')
      const id = expectString(data.id, 1, 64, 'game id')
      if (!isGameId(id)) throw new Error('Invalid game id.')
      if (typeof data.decision !== 'string' || !DECISIONS.has(data.decision)) throw new Error('Invalid decision.')
      const note = data.note === undefined ? undefined : expectString(data.note, 0, 500, 'note')
      const revision = expectString(data.revision, 1, 64, 'revision')
      if (data.submissionId !== undefined && !isUuid(data.submissionId)) throw new Error('Invalid submission id.')
      return {
        adminKey,
        id,
        decision: data.decision as 'approve' | 'reject' | 'unpublish',
        note,
        revision,
        submissionId: data.submissionId,
      }
    },
  )
  .handler(async ({ data }) => {
    await requireAdmin(data.adminKey)
    if (data.decision !== 'approve' && !data.note?.trim()) throw new Error('Include a note explaining what to fix.')
    await decide(data.id, data.decision, data.note?.trim() || null, data.revision, data.submissionId)
  })
