# Vex Studio — architecture overview

Vex Studio is a browser-only (no backend) visual programming environment that turns
Scratch-style blocks into JavaScript for a GraalJS-based Paper/Spigot loader plugin.

```
Blockly workspace ──save()──▶ workspace JSON ──▶ typed AST ──▶ JS emitter ──▶ Prettier ──▶ scripts/main.js
                                              │
                                              └──▶ diagnostics (missing inputs, context errors, orphans…)
```

## Folder structure (Phase 1)

```
vex-studio/
├─ index.html, vite.config.ts, tsconfig*.json
├─ public/blockly-media/          Blockly sprites, served locally so the app works offline
├─ src/
│  ├─ main.tsx                    React entry
│  ├─ styles.css                  light/dark theme tokens, layout
│  ├─ model/
│  │  ├─ project.ts               Project / PluginMeta / ProjectSettings types, createProject()
│  │  └─ examples.ts              the "Example" project shown by the toolbar button
│  ├─ compiler/                   pure TypeScript, no DOM, fully unit-tested
│  │  ├─ ast.ts                   typed AST (Expr / Stmt / Program) + tiny builder helpers
│  │  ├─ serialized.ts            shape of Blockly's JSON serialization + walkers
│  │  ├─ registry.ts              BlockSpec type and the block registry
│  │  ├─ context.ts               Generator (walks blocks), Scope (context names), GenContext (per-block helpers)
│  │  ├─ names.ts                 safe identifier allocation (variables, functions)
│  │  ├─ diagnostics.ts           Diagnostic / DiagnosticSink
│  │  ├─ emit.ts                  AST → JavaScript text
│  │  ├─ format.ts                Prettier (browser build) wrapper
│  │  ├─ compile.ts               generateProject() (sync) and compileProject() (async, formatted)
│  │  └─ testing.ts               compileFragment() used by the generator tests
│  ├─ blocks/
│  │  ├─ categories.ts            category list, colours, order
│  │  ├─ define.ts                helpers for writing specs (def, v, dd, sh.*, b, ex…)
│  │  ├─ theme.ts                 Scratch-like Blockly theme (zelos renderer, start hats, light/dark)
│  │  ├─ toolbox.ts               builds the toolbox from the registry; defines custom blocks in Blockly
│  │  ├─ index.ts                 ensureBlocksRegistered()
│  │  └─ specs/<category>.ts      ONE FILE PER CATEGORY: Blockly definition + AST generator + examples
│  ├─ runtime/vex-api.d.ts        the runtime contract generated code targets (implemented in Java in Phase 3)
│  ├─ store/
│  │  ├─ projectStore.ts          Zustand store (project, compiled result, UI state, toasts)
│  │  └─ persistence.ts           IndexedDB autosave (idb-keyval)
│  └─ ui/
│     ├─ App.tsx                  three-pane layout, debounced compile + autosave, splitter
│     ├─ Toolbar.tsx              undo/redo/search/fit, new/example/open/save, theme, Download .js
│     ├─ BlocklyWorkspace.tsx     Blockly injection, change listener, diagnostics → block highlights
│     ├─ CodePreview.tsx          Prism-highlighted generated code
│     ├─ ProblemsPanel.tsx        clickable error list (centres the offending block)
│     └─ ErrorBoundary.tsx, Toasts.tsx, editorApi.ts, download.ts
└─ tests/                         Vitest: one test per block example + pipeline tests
```

## Adding a block

Add one object to the matching `src/blocks/specs/<category>.ts`:

```ts
{
  type: 'vex_player_heal',                 // unique id
  kind: 'statement',                       // 'hat' | 'statement' | 'reporter'
  category: 'player',
  label: 'heal player',                    // shows in source comments and the Problems list
  definition: def('statement', 'player', 'heal %1', [v('P', 'Player')]),
  shadows: { P: sh.player() },             // default blocks shown in the palette
  toAst: (ctx) => exprStmt(method(ctx.value('P'), 'setHealth', member(ctx.value('P'), 'maxHealth'))),
  examples: [ex('heal', b('vex_player_heal', {}, { P: sh.player() }), ['player.setHealth(player.maxHealth)'], ['player'])],
}
```

The toolbox, the Blockly definition, validation (required inputs) and the unit test are all
derived from this one object. `examples` are mandatory: `tests/generators.test.ts` turns each
one into a test that generates the fragment, checks it is valid JavaScript with Prettier, and
asserts the expected snippets appear.

## Generation rules worth knowing

* **Hats** become registration calls: `vex.on("playerJoin", async (event) => { … })`,
  `vex.command("name", …)`, `vex.every(ticks, …)`, `vex.gui.onClick("Menu", …)`.
  Only the context names actually used inside are declared (`const player = event.player;`).
* **Context reporters** (`player`, `block`, `message`, `sender`, `clicked slot`…) report an
  error when used outside an event that provides them. Inside a custom function, a parameter
  named `player` makes the `player` block work.
* **All handlers and functions are async**, so `wait N seconds` compiles to `await vex.wait(n)`
  and never blocks the server thread. Function calls are awaited.
* **Variables** are script-level `let` declarations initialised to `0`. Procedure parameters
  are not declared globally. Names are sanitized and de-duplicated (`join count` → `join_count`).
* **Minecraft ids** (`vex_material`, `vex_entity_type`, `vex_sound`, `vex_effect`, `vex_particle`)
  are normalized at compile time to Bukkit enum form (`minecraft:diamond sword` → `DIAMOND_SWORD`).
  Dynamic values go through `vex.id(x)` at runtime.
* **Disabled blocks** are skipped; **collapsed** blocks compile normally; **block comments** are
  emitted above the statement; each statement also gets `// <label>  [<block id>]` when
  "Block comments" is on.
* **Orphan stacks** (not under a hat) produce a warning and are not emitted.
* `compileProject()` never throws on user mistakes: it returns `ok: false` plus diagnostics, and the
  UI blocks the download until errors are fixed.
