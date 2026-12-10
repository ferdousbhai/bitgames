import { createServerFn } from '@tanstack/react-start'
import { expectRecord, isPreviewToken, isUuid } from './limits'
import { findPreviewGame } from './preview-lookup'

/** The game behind a preview token, for the /try page. */
export const getPreview = createServerFn({ method: 'GET' })
  .validator((input: unknown): { token: string; submissionId?: string } => {
    const data = expectRecord(input)
    if (typeof data.token !== 'string' || !isPreviewToken(data.token)) throw new Error('Invalid preview token.')
    if (data.submissionId !== undefined && !isUuid(data.submissionId)) throw new Error('Invalid submission id.')
    return { token: data.token, submissionId: data.submissionId }
  })
  .handler(({ data }) => findPreviewGame(data.token, data.submissionId))
