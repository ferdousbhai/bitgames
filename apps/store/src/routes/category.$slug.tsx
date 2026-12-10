import { createFileRoute, notFound } from '@tanstack/react-router'
import { useMemo } from 'react'
import { CategoryBar } from '#/components/CategoryBar'
import { Empty, GameGrid, Loading } from '#/components/GameShelf'
import { TOGETHER, findCategory } from '#/lib/categories'
import { useGamePreferences } from '#/lib/use-game-preferences'
import { loadCatalog } from '#/lib/catalog'
import { useCatalog } from '#/lib/collections'
import { shareMeta } from '#/lib/share'

export const Route = createFileRoute('/category/$slug')({
  loader: async ({ params }) => {
    if (!findCategory(params.slug)) throw notFound()
    return loadCatalog()
  },
  head: ({ loaderData, params }) => {
    const category = findCategory(params.slug)
    const together = category?.slug === TOGETHER.slug
    const name = category?.name ?? 'Games'
    const firstCover = loaderData
      ?.filter((g) => (together ? g.together : g.category === category?.slug))
      .sort((a, b) => b.plays - a.plays)[0]?.cover
    return {
      meta: shareMeta({
        title: `${together ? name : `${name} games`} · BitGames`,
        description: together
          ? 'Games to play side by side on two screens. Bright, simple games for kids. No ads, just play.'
          : `Bright, simple ${name.toLowerCase()} games for kids. No ads, just play.`,
      }),
      links: firstCover ? [{ rel: 'preload', as: 'image', href: firstCover, fetchPriority: 'high' }] : [],
    }
  },
  component: CategoryPage,
  pendingComponent: Loading,
})

function CategoryPage() {
  const { slug } = Route.useParams()
  const category = findCategory(slug)!
  const initialGames = Route.useLoaderData()
  const { hidden } = useGamePreferences()
  const allGames = useCatalog(initialGames)

  const games = useMemo(() => {
    const hiddenSet = hidden.length ? new Set(hidden) : null
    return allGames
      .filter((g) => (category.slug === TOGETHER.slug ? g.together : g.category === category.slug) && (!hiddenSet || !hiddenSet.has(g.id)))
      .sort((a, b) => b.plays - a.plays)
  }, [allGames, category.slug, hidden])

  return (
    <>
      <CategoryBar />
      <h1 className="mb-5 mt-6 flex items-center gap-3 text-4xl font-bold">
        <span aria-hidden className="text-5xl">{category.emoji}</span>
        {category.name}
      </h1>
      {games.length > 0 ? (
        <GameGrid games={games} />
      ) : (
        <Empty emoji="🐣">No games here yet. Maybe you could make one!</Empty>
      )}
    </>
  )
}
