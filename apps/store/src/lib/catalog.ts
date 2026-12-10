import { listGames } from '#/server/games'
import type { Game } from './types'

type Reader = () => Promise<Game[]> | Game[]
let clientReader: Reader | null = null

/** Registered by collections.ts once loaded in the browser so route loaders reuse the fresh cache. */
export function registerCatalogReader(reader: Reader) {
  clientReader = reader
}

/** Loads the catalog on the server from D1, or from the in-memory browser cache when fresh. */
export async function loadCatalog(): Promise<Game[]> {
  if (import.meta.env.SSR) return listGames()
  if (clientReader) return clientReader()
  return listGames()
}
