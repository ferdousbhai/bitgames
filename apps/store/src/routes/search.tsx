import { createFileRoute } from '@tanstack/react-router'
import { useMemo } from 'react'
import { Empty, GameGrid, Loading } from '#/components/GameShelf'
import { useGamePreferences } from '#/lib/use-game-preferences'
import { loadCatalog } from '#/lib/catalog'
import { useCatalog } from '#/lib/collections'

export const Route = createFileRoute('/search')({
  validateSearch: (search: Record<string, unknown>) => ({ q: typeof search.q === 'string' ? search.q : '' }),
  loader: () => loadCatalog(),
  head: () => ({ meta: [{ title: 'Find a game · BitGames' }] }),
  component: SearchPage,
  pendingComponent: Loading,
})

function SearchPage() {
  const { q } = Route.useSearch()
  const term = q.trim()
  const lower = term.toLowerCase()
  const { hidden } = useGamePreferences()
  const allGames = useCatalog(Route.useLoaderData())

  const games = useMemo(() => {
    const hiddenSet = hidden.length ? new Set(hidden) : null
    return allGames
      .filter(
        (g) =>
          (!hiddenSet || !hiddenSet.has(g.id)) &&
          (!lower || g.title.toLowerCase().includes(lower) || g.tagline.toLowerCase().includes(lower)),
      )
      .sort((a, b) => b.plays - a.plays)
  }, [allGames, hidden, lower])

  return (
    <>
      <h1 className="mb-5 mt-6 text-3xl font-bold">
        {term ? <>Games for “{term}”</> : 'All games'}
      </h1>
      {games.length > 0 ? (
        <GameGrid games={games} />
      ) : (
        <Empty emoji="🔎">No games called “{term}” yet. Try another word!</Empty>
      )}
    </>
  )
}
