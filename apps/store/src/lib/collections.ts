import { BasicIndex, createCollection, useLiveQuery } from '@tanstack/react-db'
import { queryCollectionOptions } from '@tanstack/query-db-collection'
import { QueryClient } from '@tanstack/react-query'
import { addLike, listGames, recordPlay } from '#/server/games'
import { registerCatalogReader } from './catalog'
import type { Game } from './types'

const STALE_MS = 60_000

const queryClient = import.meta.env.SSR
  ? (undefined as unknown as QueryClient)
  : new QueryClient({ defaultOptions: { queries: { staleTime: STALE_MS } } })

function createGamesCollection() {
  return createCollection(
    queryCollectionOptions({
      id: 'games',
      queryKey: ['games'],
      queryFn: (): Promise<Game[]> => listGames(),
      queryClient,
      getKey: (game) => game.id,
      // Index the fields the shelves sort and filter on, so ordered queries stay incremental.
      autoIndex: 'eager',
      defaultIndexType: BasicIndex,
      // Likes and plays are counters: send the increment and write back the
      // server's count, skipping a full refetch of the catalog.
      onUpdate: async ({ transaction }) => {
        await Promise.all(
          transaction.mutations.map(async (m) => {
            const id = String(m.key)
            if ('likes' in m.changes) {
              const likes = await addLike({ data: { id } })
              if (likes !== null) await gamesCollection.utils.writeUpdate({ id, likes })
            } else if ('plays' in m.changes) {
              const plays = await recordPlay({ data: { id } })
              if (plays !== null) await gamesCollection.utils.writeUpdate({ id, plays })
            }
          }),
        )
      },
    }),
  )
}

/** Browser-only TanStack DB collection; guarded so the Worker never holds cross-request query state. */
export const gamesCollection = import.meta.env.SSR ? (undefined as unknown as ReturnType<typeof createGamesCollection>) : createGamesCollection()

/** Seeds the browser cache from SSR loader data so hydration skips a redundant catalog fetch. */
function seedCatalog(games: Game[]) {
  if (import.meta.env.SSR) return
  if (!queryClient.getQueryData(['games'])) {
    queryClient.setQueryData(['games'], games, { updatedAt: Date.now() })
  }
  void gamesCollection.preload()
}

if (!import.meta.env.SSR) {
  registerCatalogReader(async () => {
    const state = queryClient.getQueryState<Game[]>(['games'])
    if (state?.data && Date.now() - state.dataUpdatedAt < STALE_MS) {
      void gamesCollection.preload()
      return state.data
    }
    await gamesCollection.preload()
    return gamesCollection.toArray
  })
}

/**
 * Returns the catalog from SSR loader data on the server and first hydration
 * paint, then stays reactive via TanStack DB for likes, plays and live updates.
 */
export function useCatalog(initialGames: Game[]): Game[] {
  if (import.meta.env.SSR) return initialGames
  seedCatalog(initialGames)
  const { data, isReady } = useLiveQuery({
    queryKey: ['games', 'all'],
    query: (q) => q.from({ g: gamesCollection }).orderBy(({ g }) => g.createdAt, 'desc'),
  })
  return isReady ? data : initialGames
}

/** Whether this browser already loved the game (one like per game per browser). */
export function hasLiked(id: string): boolean {
  try {
    return localStorage.getItem(`liked:${id}`) === '1'
  } catch {
    return false
  }
}

export function likeGame(id: string) {
  gamesCollection.update(id, (draft) => {
    draft.likes += 1
  })
  try {
    localStorage.setItem(`liked:${id}`, '1')
  } catch {}
}

export function countPlay(id: string) {
  gamesCollection.update(id, (draft) => {
    draft.plays += 1
  })
}
