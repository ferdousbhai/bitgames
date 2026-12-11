# BitGames

> **Retired on 2026-12-11.** BitGames is no longer developed and `bitgames.store` has been
> taken down. Local browser games live directly in Omarchy's Game Vibes (`omarchy-make-game`)
> or standalone HTML folders, and shareable AI mini-apps are covered by Google Labs tools
> without running a hosted game store. The code stays here as history.

A web game store built on BitChat's technology. Games are made with Blender and three.js by people's own AI agents, run on each creator's own Cloudflare account, and are shipped through the creator MCP and reviewed through a skill and CLI.

## Layout

- `apps/store`: the game store (TanStack Start and TanStack DB on Cloudflare Workers, with D1 for the catalog and Durable Objects for multiplayer rooms and nearby discovery). Creators host the original game files; the store plays only hash-verified files through its playback gateway and pins each reviewed shipment
- `packages/game-sdk`: the multiplayer (`/vendor/bitgames/multiplayer-1.js`) and talking-characters (`/vendor/bitgames/talk-1.js`) SDKs
- `examples/<game>`: twelve curated original games, each a standalone creator project deployed to its own Worker (see [the catalogue](examples/CATALOGUE.md))
- `packages/protocol`: TypeScript port of BitChat's binary packet format, padding, compression and fragmentation
- `packages/webrtc`: peer-to-peer transport for those packets over WebRTC data channels
- `apps/signal`: small WebSocket server that introduces peers to each other (game traffic never passes through it)
- `apps/lab`: browser page that measures latency, loss and throughput between devices
- `reference/bitchat-ios`: the public-domain BitChat source we port from (see its PROVENANCE.md)

## Running the store

The store is live at https://bitgames.store and deploys from `main` with the [`cf` CLI](https://developers.cloudflare.com/) using `apps/store/cloudflare.config.ts`. There is no local store setup: run `pnpm test` locally and check changes on the deployed store.

From `apps/store`, log in once with `pnpm exec cf auth login`, then deploy (`pnpm run deploy` vendors three.js and the game SDKs, then runs `cf deploy`; existing Worker secrets persist across deploys, while D1 migrations must be run explicitly):

```sh
pnpm db:migrate:remote
pnpm run deploy --secrets-file secrets.production.env   # ADMIN_KEY=... and TURNSTILE_SECRET=...
pnpm seed:remote   # optional: publish the repository's deployed example games
```

Games load three.js and the game SDKs from the production store's `/vendor/` (`PUBLIC_ORIGIN` in `apps/store/src/lib/site.ts`), so keep that address stable.

## How games are hosted and kept safe

- Each game deploys to the creator's Cloudflare account from the starter files returned by `get_context` with `gameId` and `includeStarter=true` (`apps/store/src/server/starter.ts`).
- `bitgames.mjs` records every public file's SHA-256 in `public/bitgames.json`. Limits are 40 files, 50 MB total and 25 MB per file.
- `publish_game` validates a Cloudflare version URL, downloading and hashing declared files with streaming limits, timeouts and same-origin redirects only. `checkOnly: true` validates without changing playback or review.
- Each shipment records its allowed file list and metadata in D1. `/game-assets/<versionId>/<path>` serves only recorded files, after verifying the bytes. Verified responses may be cached. Extra endpoints, changed upstream files and upstream cookies/headers never reach the game.
- A sandboxed wrapper restricts frame navigation to the exact shipment; gateway response CSP permits only that shipment's files and BitGames' trusted `/vendor/` libraries. Use relative paths for game assets; requests to the creator's upstream origin are blocked inside BitGames.
- Shipping immediately updates the stable `/try/<token>` link. Review governs store listing; the listed version stays until approval. Review links include a pinned submission id. Decisions atomically compare the inspected submission and game revision, including metadata edits.
- A scheduled job (`*/10 * * * *`) revalidates listed deployments; a hash mismatch removes the listing, and the gateway independently rejects changed bytes on cache misses.

## Making games with a local coding agent

1. A grown-up opens `/make`, passes the human check, and gets a creator key and separate recovery code. Save both. The page provides Claude Code, Codex and generic Streamable HTTP MCP configuration.
2. Install Blender 5.2 for 3D assets. Agents use Blender CLI with reproducible Python builders, starting with existing assets or trusted libraries when suitable.
3. Log in to the creator's Cloudflare account once with `npx cf auth login`.
4. Ask the agent to read `get_context`, register the game with `save_game`, then read `get_context` with `gameId` and `includeStarter=true` for starter files. The agent writes files, builds, tests in its browser and deploys using its own filesystem and shell tools.
5. `publish_game` with the version URL returns a stable `playUrl` for sandbox/multiplayer testing and sharing. A reviewer decides whether to list it in the store.

The MCP endpoint is `/mcp` (streamable HTTP, stateless, `Authorization: Bearer bg_...`; implemented in `apps/store/src/server/mcp.ts`). It exposes five tools:

| Tool | Capability |
| --- | --- |
| `get_context` | Guide, owned games, details and review notes; with `gameId`, version history and optional starter files (`includeStarter=true`). Follow `nextHistoryCursor` using `historyCursor` for older versions. Use `includeGuide=false` after onboarding. |
| `save_game` | Register a new game or edit metadata. Editing details cancels pending review; publish again when ready. |
| `publish_game` | Validate with `checkOnly`, ship a deployed URL, or restore previous files using `versionId`. A restore creates a new submission; it does not bypass store review. |
| `withdraw_submission` | Withdraw the exact `submissionId` from review while keeping the shared link playable. |
| `delete_game` | Remove a game and its history from BitGames. Manage its Cloudflare Worker locally. |

On `/make`, a current key or recovery code can list your games and private links, rotate credentials (replacing both immediately while preserving ownership) or revoke MCP access (leaving games playable; the recovery code restores access). If both credentials are lost, there is no account-based recovery.

For Claude Code in this repository, set `BITGAMES_CREATOR_KEY` in the environment where Claude Code starts. The checked-in `.mcp.json` connects the `bitgames` server with that key; approve it once when Claude Code asks.

For Codex, set `BITGAMES_CREATOR_KEY` in the environment where Codex starts, then run:

```sh
codex mcp add bitgames --url https://bitgames.store/mcp --bearer-token-env-var BITGAMES_CREATOR_KEY
```

Or use a trusted project's `.codex/config.toml`:

```toml
[mcp_servers.bitgames]
url = "https://bitgames.store/mcp"
bearer_token_env_var = "BITGAMES_CREATOR_KEY"
```

See [Codex MCP documentation](https://developers.openai.com/codex/mcp). Reconnect or restart the agent after changing its connection settings.

## Reviewing games

Review decides which shipped games are listed in the store. Trusted creator accounts (`UPDATE creators SET trusted = 1 WHERE id = ?`) skip the queue and have each checked shipment listed at once. Ask Claude Code or Codex in this repository to “review the submitted games”: the [review-games skill](.agents/skills/review-games/SKILL.md) inspects source, plays pinned versions in a browser, and approves or returns games with feedback (uncertain or untested games stay waiting).

Review runs through a CLI and authenticated JSON API at `/api/review`. Set `BITGAMES_ADMIN_KEY` to the store's `ADMIN_KEY` in the agent's environment (never in command arguments); the CLI talks to `https://bitgames.store` (override with `BITGAMES_ORIGIN`).

From the repository root:

```sh
node apps/store/scripts/review.mjs queue --scope waiting
node apps/store/scripts/review.mjs inspect GAME
node apps/store/scripts/review.mjs status GAME --version VERSION
node apps/store/scripts/review.mjs file GAME index.html --version VERSION
node apps/store/scripts/review.mjs approve GAME --submission VERSION --revision REVISION
node apps/store/scripts/review.mjs reject GAME --submission VERSION --revision REVISION --note "What to fix"
node apps/store/scripts/review.mjs inspect GAME --listed
node apps/store/scripts/review.mjs take-down GAME --revision REVISION --note "Reason"
```

The CLI outputs JSON, exits nonzero on errors, blocks redirects and never retries decisions automatically. Run `node apps/store/scripts/review.mjs --help` (or `pnpm --dir apps/store review --help`) for all flags, and see [the review-games skill](.agents/skills/review-games/SKILL.md) for pagination, hash verification and timeout recovery. You can also review by hand at `/admin` with the admin key.

## The curated examples catalogue

Run `pnpm examples:serve` and open http://localhost:4173 to browse the twelve original games by age or activity.

- `pnpm examples:assets <game-id>` rebuilds a game's assets with Blender CLI; `pnpm examples:build` packages the originals.
- `pnpm examples:check` builds and validates the example games and tooling.

See [the studio guide](examples/_studio/README.md) for tooling details and [AGENTS.md](AGENTS.md) for quality and touch-safety rules.

## Crash Racers

Race or play bumper cars with up to 4 players across Ubud, Helsinki, Montreal, Dino Valley or Stunt Park, on separate devices in the same home (BitGames' family lobby over WebRTC) or alone against bots.

- Rebuild the Blender models: `pnpm examples:assets crash-racers`
- Deploy an example and record its new version in `game.json`: `node examples/publish.mjs crash-racers`, then `pnpm --dir apps/store seed:remote` to list that version
- Debug hooks: open `/try/<token>?debug` (or the version URL with `index.html?debug&city=montreal&mode=smash`) and use `window.__crash`

## Running the WebRTC lab

```sh
pnpm install
pnpm signal   # ws://0.0.0.0:8788
pnpm lab      # http://<this machine's LAN IP>:5173
```

Open the lab URL on two or more devices on the same Wi-Fi, use the same room name, and click Join.

## Tests

```sh
pnpm test
pnpm typecheck
```

## License

MIT, see [LICENSE](LICENSE). Third-party code keeps its own license: `reference/bitchat-ios` is public domain (Unlicense) and `examples/crash-racers/public/lib/cannon-es.js` is MIT (see the license file next to it).
