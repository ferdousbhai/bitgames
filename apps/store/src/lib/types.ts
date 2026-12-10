export interface Game {
  id: string
  title: string
  tagline: string
  howToPlay: string
  emoji: string
  color: string
  category: string
  together: boolean
  entry: string
  /** The approved version of the game, on its creator's Cloudflare account (ends with "/"). */
  url: string
  featured: boolean
  plays: number
  likes: number
  createdAt: number
  /** URL of the cover picture, or null to show the emoji. */
  cover: string | null
}
