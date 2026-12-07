# Vex Studio

A Scratch-like visual programming environment for Minecraft Java Edition (Paper/Spigot) plugins.
Drag blocks, design in-game menus, and export a ready-to-install `.jar`. After the first install,
push every later change to the server with one command, with no re-uploading or restarting.

**Try it now: https://alavesa.github.io/vex-studio/** (nothing to install).

Runs fully in the browser (no backend required), works offline after the first load, and
autosaves to IndexedDB.

```
Blocks ──▶ JavaScript (scripts/main.js) ┐
Menu designer ──▶ gui/*.json            ├──▶ .jar  (prebuilt GraalJS loader + your project)
Images ──▶ resource pack (pack.zip)     ┘──▶ update bundle ──▶  /vex apply <url> sha256:<hash>
```

## Setup

```bash
npm install
npm run dev          # http://localhost:5180
npm test             # Vitest (281 tests: generators, YAML, GUI, bundles, picker, jar export)
npm run test:e2e     # Playwright (uses the dev server on :5180; needs Chrome)
npm run build        # static site in dist/ (includes the offline service worker)
npm run typecheck
```

Node 20+. Stack: Vite 8, React 19, TypeScript, Blockly 13, Zustand, Konva, JSZip, js-yaml,
Prettier (browser build), Web Crypto.

**Rebuilding the loader** (only needed when you change `loader/`): JDK 25+ and
`npm run loader:build`, then `cd loader && ./gradlew publishToWeb` copies the jar to
`public/vex-loader.jar` and writes `public/vex-loader.json`. The prebuilt jar (37.7 MB, GraalJS
inside) is committed so the app works out of the box.

## Using it

1. **Blocks** – 173 blocks in 15 categories. Start with an *Events* hat, stack actions under it.
   Block fields for items, entities, sounds, effects and particles open a searchable picker
   (all vanilla ids from `minecraft-data`; versions 1.20.4, 1.20.6, 1.21.4, 1.21.11, 26.1).
   Problems (missing inputs, wrong context, orphan stacks) show in the Problems tab and block
   export until fixed.
2. **Menus** – chest (9×1 to 9×6), hopper, dispenser/dropper and anvil menus on an accurate slot
   grid. Rectangles, circles, lines and polygons rasterize into slots; colours snap to stained
   glass, wool, concrete or terracotta. Images become slot pixel art or, in resource-pack mode,
   a custom background texture. Blocks refer to menus by name (`open menu "Main"`).
3. **Export** – set name, version, author, API version, commands and permissions, pass the
   checklist, download the `.jar` (and the resource pack separately if present).
4. **Install** – drop the jar into `plugins/`, restart once, run `/vex status`.
5. **Deploy** – in the Deploy tab, *Generate command*, paste it in the server console. Details below.

Open/save the whole project as `project.yml` (toolbar *Save as…* / *Open…* or drag a file onto
the editor). *Import plugin.yml…* prefills metadata, commands and permissions from an existing plugin.

## Deploy command reference

The command root is **`/vex`** (the original brief mixed `/vex` and `/blockcraft`; one name is used
everywhere). Permission `vex.admin` (default: op). Console works; command blocks are off by default.

| Command | What it does |
|---|---|
| `/vex apply <https-url> sha256:<hash>` | Download, verify, back up, swap atomically, hot-reload. |
| `/vex apply file:<name>.zip [sha256:<hash>]` | Same, from `plugins/<Plugin>/inbox/` (upload via FTP / panel). |
| `/vex chunk <i>/<n> <data>` then `/vex apply chunks [sha256:<hash>]` | Inline mode: the bundle travels inside the commands. |
| `/vex diff <source>` | Dry run: lists added / changed / removed files, applies nothing. |
| `/vex confirm` | Applies a pending change when `require-confirm: true`. |
| `/vex status` | Installed project, version, bundle hash, last applied time and by whom. |
| `/vex rollback [n]` · `/vex backups` | Restore one of the last N versions · list them. |
| `/vex reload` | Reload the applied scripts and menus. |
| `/vex pack [player\|all]` | Re-send the resource pack. |

Delivery modes in the editor: **URL** (default; host the bundle anywhere, GitHub release or gist,
S3, own server), **File** (offline friendly), **Inline** (small projects; shows command length
and warns about limits: chat about 256 characters, console and command blocks about 32 000).
Delta bundles contain only changed files; *full bundle* is always available. An optional
self-hosted relay lives in `relay/` (Node/Docker); the app never requires it.
Full guide: [docs/DEPLOY.md](docs/DEPLOY.md), hosting how-to: [docs/HOSTING.md](docs/HOSTING.md).

**Security model.** `sha256:` hash pinning, optional Ed25519 signing (private key stays in the
browser, public key goes in `config.yml`), host allowlist, private-IP and redirect checks, zip
hardening (traversal, symlinks, unknown paths, size and compression-ratio limits), rate limit,
audit log, automatic rollback if loading the new scripts fails, scripts run in a GraalJS
context with host access disabled (no `Java.type`, no IO).

## config.yml reference (plugin side)

Created at `plugins/<Name>/config.yml`. Full text with defaults and the pack-delivery caveats:
[docs/CONFIG.md](docs/CONFIG.md).

| Key | Default |
|---|---|
| `require-hash` | `true` (URL applies need `sha256:`) |
| `require-confirm` | `false` |
| `signing-public-key` | `""` (set it to accept only signed bundles) |
| `allowed-hosts` | GitHub hosts |
| `allow-private-hosts` / `allow-http` | `false` / `false` |
| `command-blocks` | `false` |
| `max-bundle-size-mb` / `max-unpacked-size-mb` | `20` / `64` |
| `download-timeout-seconds` · `rate-limit-seconds` · `confirm-timeout-seconds` | `30` · `10` · `60` |
| `keep-backups` | `5` |
| `pack.url` · `pack.required` · `pack.prompt` | `""` · `false` · text |
| `pack.server.enabled` · `.bind` · `.port` · `.public-url` | `false` · `0.0.0.0` · `8765` · `""` |

## project.yml schema

Metadata, plugin settings, serialized block workspace, variables, menus and elements, assets,
commands, permissions and deploy settings (mode, allowed hosts, pack URL, signing public key,
version history). Validation reports every problem with its path and line number; older
formats are migrated. Round trip export → import is lossless (tested).
Schema and examples: [docs/PROJECT_YML.md](docs/PROJECT_YML.md).

## More documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) – compiler pipeline, folder structure, how to add a block
- [docs/RUNTIME_API.md](docs/RUNTIME_API.md) – the `vex` API generated scripts call
- [docs/LOADER.md](docs/LOADER.md) – loader plugin internals, threading model, limitations
- [docs/DEPLOY.md](docs/DEPLOY.md), [docs/HOSTING.md](docs/HOSTING.md), [docs/CONFIG.md](docs/CONFIG.md), [docs/PROJECT_YML.md](docs/PROJECT_YML.md)

## What is verified

| Area | Evidence |
|---|---|
| Block generators, pipeline, YAML, GUI raster/export, picker, bundles, deltas, signing, jar export | Vitest, all passing |
| Loader: zip hardening, allowlist, hashes, signatures, rollback, sandbox, GUI click dispatch | 30 JUnit + MockBukkit tests |
| Exported jar from the web app on real Paper 26.3 | Booted with 0 exceptions; `/vex status` and a script command worked from the console |
| Apply / diff / rollback on real Paper 26.3 | Run from the console with file bundles (by the loader build) |
| Editor, picker, designer, export and deploy panels | Driven in headless Chrome, screenshots reviewed; 7 Playwright flows pass |
| Offline mode | Production build reloaded and compiled the Example project with the network off |

## Known limitations

- **Not tested with a real Minecraft client:** menu opening and clicking, anvil text input,
  resource-pack download and the custom-font background glyph offsets, chat-event timing under load.
- **Not tested over the network:** HTTPS bundle downloads from a live host, the relay upload from
  the panel, chunked apply typed into a live console (unit-tested only).
- **No true transparency** in vanilla inventories: opacity is simulated by shade blending or
  dithering, and the designer warns about it. Shapes are rasterized to the slot grid.
- **Multi-select drag in the block workspace** is missing: the Blockly multiselect plugin does not
  support Blockly 13 yet. Copy/paste and undo/redo work.
- **Item thumbnails are generated placeholders**, not Minecraft textures (no assets are bundled).
- **Minecraft data** covers five versions; other versions use the nearest lower one.
- **Paper 26.3 and Java 25+** are required to run the loader; the build targets Paper API 26.3
  only. Spigot-only servers are untested. On JDK 24+ a one-time `sun.misc.Unsafe` warning appears
  unless started with `--sun-misc-unsafe-memory-access=allow`.
- **GraalJS runs in interpreter mode** on a stock JDK (fast enough for plugin logic, slower than
  JIT-compiled GraalVM).
- **Loader jar is 37.7 MB** and lives in git; rebuilding it adds that to history each time. Move it to
  GitHub Releases if you rebuild often.
- **Variables** are plugin-global and start at 0; no per-player variables, scoreboards, boss bars
  or persistent storage yet.
- `plugin.yml` changes (new commands) need a jar re-export and a restart; `/vex apply` hot-reloads
  scripts and menus only. Commands created by blocks register dynamically.
- Status and diff output is human-readable chat, not machine-readable.
- Signing keys live in the browser's IndexedDB; clearing site data loses the private key unless
  you exported the backup.
