# Vex Studio

A Scratch-like visual programming environment for Minecraft Java Edition (Paper/Spigot) plugins.
Drag blocks, see the JavaScript immediately, download it, and (from Phase 3 on) export a
ready-to-install `.jar` or push updates to a running server with one command.

Runs entirely in the browser. No backend, no account; projects autosave to IndexedDB.

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | Block editor + JS generation | **done** (this release) |
| 2 | Minecraft block/item picker, version selector | next |
| 3 | Loader plugin (GraalJS) + `.jar` export | planned |
| 4 | GUI designer + resource pack generation | planned |
| 5 | `/vex apply` deploy command, bundles, signing | planned |
| 6 | `project.yml` import/export, Playwright, polish | planned |

## Setup

```bash
npm install
npm run dev        # http://localhost:5180
npm test           # Vitest: ~210 generator + pipeline tests
npm run typecheck
npm run build      # static site in dist/
```

Node 20+ is required. The app uses Blockly 13, React 19, Vite 8, Zustand 5, Prettier 3
(browser build) and idb-keyval.

## Using the editor

* **Palette (left)** — 15 colour-coded categories. Drag a yellow *Events* hat block first
  (e.g. *when player joins*), then stack actions under it.
* **Workspace (centre)** — zoom with the wheel or the ± controls, drag to pan, right-click a
  block for *Duplicate / Add comment / Collapse / Disable / Delete*. `Ctrl+Z` / `Ctrl+Shift+Z`
  undo and redo, `Ctrl+C` / `Ctrl+V` copy and paste, `Ctrl+F` or the *Search* button finds blocks.
* **Code (right)** — the generated `scripts/main.js`, Prettier-formatted and highlighted,
  updates as you edit. Turn *Block comments* off to hide the `// label [block id]` lines.
* **Problems (right)** — every missing input, misplaced context block (e.g. *player* inside
  *every N seconds*) or orphan stack is listed; click one to jump to the block. Blocks with
  problems get a red or amber outline and a warning icon. **Download .js is blocked while
  errors exist.**
* **Toolbar** — *New*, *Example* (a small showcase plugin), *Open…* / *Save as…* (project JSON,
  YAML comes in Phase 6), light/dark theme, *Download .js*.

## The generated code

Scripts target the Vex runtime API (see [docs/RUNTIME_API.md](docs/RUNTIME_API.md) and
`src/runtime/vex-api.d.ts`), a safe wrapper the loader plugin exposes to GraalJS. Example:

```js
let join_count = 0;

vex.on("playerJoin", async (event) => {
  const player = event.player;
  join_count = Number(join_count) + 1;
  player.sendMessage(["&aWelcome, ", player.name, "! You are visitor #", join_count].join(""));
  await vex.wait(2);
  player.playSound("ENTITY_PLAYER_LEVELUP", 1, 1);
});

vex.command("heal", async (event) => {
  const sender = event.sender;
  if (sender.isPlayer) event.player.setHealth(20);
  sender.sendMessage("&dYou feel refreshed.");
});
```

How the pipeline works and how to add a block: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Block categories (Phase 1)

173 blocks: Events (14 incl. commands, timers, menu click/close, cancel event) · Player (20) ·
World (12) · Blocks (9) · Items (11) · Entities (13) · Commands (8) · Messages (9) · GUI/Menus (13) ·
Control (16 incl. if/else, loops, wait, try, logic) · Variables (3) · Functions (5) · Math (11) ·
Text (15) · Lists (14). Every block has an example that doubles as its unit test.

## Known limitations (Phase 1)

* **Minecraft ids are free text** (`vex_material`, entity, sound, effect, particle blocks). They
  are normalized to Bukkit enum form but not validated against a list until Phase 2's picker.
* **Multi-select drag** is not available: the `@mit-app-inventor/blockly-plugin-workspace-multiselect`
  plugin does not yet support Blockly 13. Marquee selection will be revisited when it does
  (or implemented in-house in Phase 6).
* **Offline mode** works for the dev/build output once cached by the browser, but there is no
  service worker yet (planned for Phase 6 with `vite-plugin-pwa`). Blockly's media is served
  locally so no CDN is required.
* The *player* block inside a custom function requires a parameter named `player` (the Problems
  panel says so).
* Variables are global to the plugin and initialised to `0`; there are no per-player variables yet.
* The code preview is a static highlight; nothing is executed in the browser.
* Generated code depends on the Phase 3 loader. Until then, `Download .js` gives you the script
  to inspect, not something a server can run.
