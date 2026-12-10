import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/review')({
  server: {
    handlers: {
      POST: async ({ request }) => (await import('#/server/review-api')).handleReviewApi(request),
    },
  },
})
