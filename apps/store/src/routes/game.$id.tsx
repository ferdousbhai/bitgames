import { Link, createFileRoute, notFound } from '@tanstack/react-router'
import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { useGamePreferences, updateGamePreference } from '#/lib/use-game-preferences'
import { GameActions } from '#/components/GameActions'
import { GameShelf, Loading } from '#/components/GameShelf'
import { playLink } from '#/components/GameTile'
import { findCategory } from '#/lib/categories'
import { loadCatalog } from '#/lib/catalog'
import { countPlay, hasLiked, likeGame, useCatalog } from '#/lib/collections'
import { shareMeta } from '#/lib/share'
import type { Game } from '#/lib/types'
import { toy } from '#/lib/ui'

// Only load the fullscreen game frame + multiplayer/talk bridges when a player actually starts playing.
const PlayScreen = lazy(() => import('#/components/PlayScreen').then((m) => ({ default: m.PlayScreen })))

export const Route = createFileRoute('/game/$id')({
  // ?play=true: the game is on screen. Tapping a game anywhere goes straight here.
  validateSearch: (search: Record<string, unknown>): { play?: boolean } => ({
    play: search.play === true || search.play === 'true' ? true : undefined,
  }),
  loader: async ({ params }) => {
    const games = await loadCatalog()
    if (!games.some((g) => g.id === params.id)) throw notFound()
    return games
  },
  // Shared links always point at the game page itself, never straight into ?play=true.
  head: ({ loaderData, params }) => {
    const game = loaderData?.find((g) => g.id === params.id)
    return {
      meta: shareMeta({
        title: `${game?.title ?? 'Game'} · BitGames`,
        description: game?.tagline,
        image: game?.cover ?? undefined,
      }),
      links: game?.cover
        ? [{ rel: 'preload', as: 'image', href: game.cover, fetchPriority: 'high' }]
        : [],
    }
  },
  component: GamePage,
  pendingComponent: Loading,
})

function GamePage() {
  const { hidden } = useGamePreferences()
  const { id } = Route.useParams()
  const initialGames = Route.useLoaderData()
  const allGames = useCatalog(initialGames)
  // Keep initialGames as fallback so switching games never flashes "loading" (and drops out of fullscreen) for a frame.
  const game = allGames.find((g) => g.id === id) ?? initialGames.find((g) => g.id === id)!
  const category = findCategory(game.category)

  const { play } = Route.useSearch()
  const navigate = Route.useNavigate()
  // The game frame needs the browser, so it only opens once the page is running there.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const isHidden = hidden.includes(id)
  const playing = mounted && play === true && !isHidden
  useEffect(() => {
    if (playing) countPlay(id)
  }, [playing, id])

  const shelves = useMemo(() => {
    const hiddenSet = hidden.length ? new Set(hidden) : null
    const visibleOthers = allGames.filter((g) => g.id !== id && (!hiddenSet || !hiddenSet.has(g.id)))
    const byPlays = [...visibleOthers].sort((a, b) => b.plays - a.plays)
    const more = category ? byPlays.filter((g) => g.category === category.slug).slice(0, 12) : []
    const moreIds = new Set(more.map((g) => g.id))
    return [
      { title: `More ${category?.name ?? ''} games`, emoji: category?.emoji ?? '🎲', games: more },
      { title: 'Everyone loves these', emoji: '🔥', games: byPlays.filter((g) => !moreIds.has(g.id)).slice(0, 12) },
      { title: 'New games', emoji: '✨', games: visibleOthers.slice(0, 12) },
    ]
  }, [allGames, hidden, id, category])

  if (isHidden) return (
    <div className="py-16 text-center">
      <h1 className="text-3xl font-bold">This game is hidden</h1>
      <p className="mt-3 text-lg text-ink-soft">It won’t appear in your games unless you restore it.</p>
      <div className="mt-5 flex justify-center gap-3">
        <Link to="/" className="rounded-full bg-cloud px-5 py-3 font-semibold">Go home</Link>
        <button type="button" className="rounded-full bg-cloud px-5 py-3 font-semibold" onClick={() => {
          updateGamePreference(id, 'restore')
          void navigate({ search: {}, replace: true })
        }}>Restore game</button>
      </div>
    </div>
  )
  return (
    <>
      <PlayCover game={game} />
      {playing && (
        <Suspense fallback={null}>
          <PlayScreen
            gameId={game.id}
            title={game.title}
            emoji={game.emoji}
            src={game.url + game.entry}
            menu={<><div className="mt-4"><GameActions game={game} /></div>{shelves.map((shelf) => <GameShelf key={shelf.title} {...shelf} replace />)}</>}
            onStop={() => void navigate({ search: {}, replace: true })}
          />
        </Suspense>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_auto]">
        <div>
          <h1 className="flex items-center gap-3 text-4xl font-bold">
            <span aria-hidden>{game.emoji}</span>
            {game.title}
          </h1>
          <p className="mt-2 text-xl text-ink-soft">{game.tagline}</p>
          <div className="mt-5 rounded-[28px] border-4 border-white bg-cloud p-5">
            <h2 className="text-xl font-bold">🕹️ How to play</h2>
            <p className="mt-1 text-lg">{game.howToPlay}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-start gap-3 lg:flex-col">
          <GameActions game={game} />
          <LikeButton game={game} />
          <span className="rounded-full bg-cloud px-5 py-3 text-lg font-semibold text-ink-soft">
            🎮 {game.plays.toLocaleString()} plays
          </span>
          {game.together && (
            <span className="rounded-full bg-cloud px-5 py-3 text-lg font-semibold text-ink-soft">
              👫 Play together
            </span>
          )}
        </div>
      </div>
      {/* While playing, the same shelves are in the game's "what next?" sheet instead. */}
      {!playing && shelves.map((shelf) => <GameShelf key={shelf.title} {...shelf} />)}
    </>
  )
}

/** The game's cover with a big Play button, for coming back to after stopping. */
function PlayCover({ game }: { game: Game }) {
  return (
    <Link
      {...playLink(game.id)}
      replace
      // On a landscape iPad a full-width 16:9 cover would push everything else off the screen.
      className="group relative mx-auto flex aspect-video w-full max-h-[60dvh] flex-col items-center justify-center gap-4 overflow-hidden rounded-[32px] border-4 border-white text-white shadow-[0_10px_0_rgba(43,45,66,0.15)]"
      style={{
        background: game.cover
          ? game.color
          : `radial-gradient(circle at 50% 40%, ${game.color}, color-mix(in oklab, ${game.color} 50%, #2b2d42))`,
      }}
    >
      {game.cover && (
        <>
          <img
            src={game.cover}
            alt=""
            width={1280}
            height={720}
            fetchPriority="high"
            decoding="async"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{ background: 'radial-gradient(circle, transparent 30%, rgba(43,45,66,0.55))' }}
          />
        </>
      )}
      {!game.cover && <span aria-hidden className="float relative text-8xl drop-shadow-2xl sm:text-9xl">{game.emoji}</span>}
      <span className="toy relative rounded-full px-10 py-4 text-3xl font-bold text-ink" style={toy('var(--color-sun)')}>
        ▶ Play
      </span>
    </Link>
  )
}

function LikeButton({ game }: { game: Game }) {
  const [liked, setLiked] = useState(false)
  const [popping, setPopping] = useState(false)
  // Re-read when the count changes, so a like from elsewhere (e.g. the like_game agent tool) shows here too.
  useEffect(() => setLiked(hasLiked(game.id)), [game.id, game.likes])

  return (
    <button
      type="button"
      disabled={liked}
      onClick={() => {
        likeGame(game.id)
        setLiked(true)
        setPopping(true)
      }}
      className="toy flex items-center gap-2 rounded-full px-5 py-3 text-lg font-semibold text-white disabled:cursor-default"
      style={toy(liked ? 'var(--color-berry)' : 'var(--color-grape)')}
      aria-pressed={liked}
    >
      <span aria-hidden className={popping ? 'pop' : ''} onAnimationEnd={() => setPopping(false)}>
        {liked ? '💖' : '🤍'}
      </span>
      {liked ? 'You love it!' : 'I love it'} · {game.likes.toLocaleString()}
    </button>
  )
}
