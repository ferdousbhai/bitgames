# BitGames example tooling

Shared scripts for the twelve curated original games listed in `catalogue.mjs` (see [AGENTS.md](../../AGENTS.md) for design and touch-safety rules).

- `build.mjs` refreshes each game's shipment manifest (`public/bitgames.json`) with its `bitgames.mjs` and regenerates `examples/catalogue/games.json` and `examples/CATALOGUE.md`.
- `serve.mjs` previews the local catalogue and games at `http://localhost:4173` (override the port with `EXAMPLES_PORT`).
- `assets.mjs` runs a game's Blender CLI builders headless with eight threads: `blender/models.py` (or `cars.py` and `props.py` for `crash-racers`) plus auxiliary texture builders (`dragon-glide/blender/nest_blanket.py`, `memory-match/blender/mat_texture.py`).

```sh
node examples/_studio/build.mjs
node --test examples/_studio/tests/*.test.mjs
EXAMPLES_PORT=4213 node examples/_studio/serve.mjs
node examples/_studio/assets.mjs balloon-pop
```

Automated tests only check manifests, metadata and tooling; play edited games in a real browser before release. See [AGENTS.md](../../AGENTS.md#blender-assets) for Blender asset sourcing, provenance and rebuild rules.

Before deploying examples with `examples/publish.mjs`, log in to Cloudflare once with `pnpm --dir apps/store exec cf auth login` (verify with `pnpm --dir apps/store exec cf auth whoami`).
