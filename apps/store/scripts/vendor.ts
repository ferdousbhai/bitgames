/**
 * Builds public/vendor/, the only code games may load besides their own files:
 * - three/: the latest three.js and its addons, copied from node_modules, minus
 *   the addons that load code or models from a third-party CDN (NO_CDN_ADDONS)
 * - bitgames/multiplayer-1.js: the multiplayer SDK, bundled from packages/game-sdk
 * - bitgames/talk-1.js: the talking-characters SDK, bundled from packages/game-sdk
 * Every game imports /vendor/three/, so upgrading `three` in package.json
 * upgrades all games at once.
 */
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
import { join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
// three's exports map hides package.json, so read it from the installed folder directly.
const threeDir = resolve(root, 'node_modules', 'three')
const { version } = JSON.parse(readFileSync(join(threeDir, 'package.json'), 'utf8')) as { version: string }
const vendor = join(root, 'public', 'vendor')
const target = join(vendor, 'three')
const stamp = join(target, 'VERSION')
const addons = join(target, 'examples', 'jsm')

/**
 * Addons (under examples/jsm/) that import code or fetch models from skypack,
 * jsDelivr or unpkg, plus the ones that import them. Games couldn't use them
 * anyway (the game CSP blocks those hosts), so they aren't hosted at all.
 * Keep src/server/guide.ts in step.
 */
const NO_CDN_ADDONS = [
  'physics/', // Ammo, Jolt and Rapier from jsDelivr and skypack
  'loaders/TTFLoader.js', // opentype.js
  'loaders/3DMLoader.js', // rhino3dm
  'libs/demuxer_mp4.js', // mp4box
  'webxr/XRControllerModelFactory.js', // controller models
  'webxr/XRHandMeshModel.js', // hand models
  'webxr/XRHandModelFactory.js', // imports XRHandMeshModel
  'webxr/OculusHandModel.js', // imports XRHandMeshModel
]
const leftOut = (path: string) => NO_CDN_ADDONS.some((addon) => (addon.endsWith('/') ? `${path}/`.startsWith(addon) : path === addon))
// Part of the stamp, so a copy made under different rules is made again.
const copied = `${version} without ${NO_CDN_ADDONS.join(' ')}`

if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== copied) {
  // Drop the previous copy, and any old versioned folders from before /vendor/three/.
  rmSync(vendor, { recursive: true, force: true })
  cpSync(join(threeDir, 'build'), join(target, 'build'), {
    recursive: true,
    filter: (src) => !src.endsWith('.cjs'),
  })
  const jsm = join(threeDir, 'examples', 'jsm')
  cpSync(jsm, addons, {
    recursive: true,
    filter: (src) => !leftOut(relative(jsm, src).split(sep).join('/')),
  })
  // Addons.js re-exports every addon; drop the lines for the ones left out, or it wouldn't load.
  const index = join(addons, 'Addons.js')
  const lines = readFileSync(index, 'utf8').split('\n')
  writeFileSync(index, lines.filter((line) => !leftOut(/^export \* from '\.\/(.+)';$/.exec(line)?.[1] ?? '')).join('\n'))
  cpSync(join(threeDir, 'LICENSE'), join(target, 'LICENSE'))
  writeFileSync(stamp, copied)
  console.log(`vendored three@${version}`)
}

// Rebuilt every time: they're small, and they change with the SDK source.
for (const [source, name] of [['multiplayer.ts', 'multiplayer-1.js'], ['talk.ts', 'talk-1.js']]) {
  await build({
    entryPoints: [resolve(root, '..', '..', 'packages', 'game-sdk', 'src', source)],
    outfile: join(root, 'public', 'vendor', 'bitgames', name),
    bundle: true,
    format: 'esm',
    target: 'es2022',
    minify: true,
    legalComments: 'none',
    logLevel: 'warning',
  })
}

/**
 * Hosts whose code must never reach a game through /vendor/. Each file listed
 * here mentions one only where nothing is loaded: say where when adding one.
 */
const CDN = /["'`]https?:\/\/(?:[^"'`]*\.)?(?:skypack\.dev|jsdelivr\.net|unpkg\.com|esm\.sh|cdn\.[^"'`]*)/
const CDN_MENTIONS: Record<string, string> = {
  'three/examples/jsm/exporters/DRACOExporter.js': 'a <script src> in a doc comment',
  'three/examples/jsm/libs/chevrotain.module.min.js': "the default CSS and script for chevrotain's syntax-diagram HTML, which three never makes",
}
const cdnFiles = (readdirSync(vendor, { recursive: true, encoding: 'utf8' }) as string[])
  .map((path) => path.split(sep).join('/'))
  .filter((path) => /\.m?js$/.test(path) && !(path in CDN_MENTIONS) && CDN.test(readFileSync(join(vendor, path), 'utf8')))
if (cdnFiles.length) {
  throw new Error(`public/vendor/ files load from a CDN; leave them out in scripts/vendor.ts (NO_CDN_ADDONS):\n  ${cdnFiles.join('\n  ')}`)
}
