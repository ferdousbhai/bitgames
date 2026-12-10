import { createFileRoute, Link } from '@tanstack/react-router'
import { Empty, GameGrid, Loading } from '#/components/GameShelf'
import { loadCatalog } from '#/lib/catalog'
import { useCatalog } from '#/lib/collections'
import { useGamePreferences } from '#/lib/use-game-preferences'

export const Route = createFileRoute('/favorites')({
  loader: () => loadCatalog(),
  head: () => ({ meta: [{ title: 'Favorites · BitGames' }] }),
  component: Favorites,
  pendingComponent: Loading,
})

function Favorites() {
  const { favorites, hidden } = useGamePreferences()
  const data = useCatalog(Route.useLoaderData())
  const favoriteSet = new Set(favorites)
  const hiddenSet = new Set(hidden)
  const games = data.filter((game) => favoriteSet.has(game.id) && !hiddenSet.has(game.id))
  return <>
    <h1 className="mt-6 text-4xl font-bold">❤️ Favorites</h1>
    <p className="mt-2 mb-5 text-lg text-ink-soft">Your choices are saved in this browser.</p>
    {games.length ? <GameGrid games={games} /> : <Empty emoji="❤️">Your favorite games will appear here. Tap a heart on a game to get started!</Empty>}
    <Link to="/hidden" className="mt-8 inline-block rounded-full bg-cloud px-5 py-3 font-semibold">🙈 Hidden games</Link>
  </>
}
