import { createCsrfMiddleware, createStart } from '@tanstack/react-start'

// Server functions (likes, creator keys, admin review) are same-origin RPC
// endpoints; reject cross-site calls to them.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === 'serverFn',
})

export const startInstance = createStart(() => ({
  requestMiddleware: [csrfMiddleware],
}))
