# Vex runtime API (v1) — what generated scripts call

Generated scripts run inside the Vex loader plugin's GraalJS sandbox (Phase 3). They see
exactly one global, `vex`, plus standard JavaScript (`Math`, `String`, `Array`, …). There is no
`Java.type`, no reflection, no file or network access. The full typed contract is in
`src/runtime/vex-api.d.ts`; this page is the human summary.

## Registration (top-level only)

| Call | Fires | Context on `event` |
|---|---|---|
| `vex.on("playerJoin", h)` | PlayerJoinEvent | `player` |
| `vex.on("playerQuit", h)` | PlayerQuitEvent | `player` |
| `vex.on("blockBreak", h)` | BlockBreakEvent | `player`, `block` |
| `vex.on("blockPlace", h)` | BlockPlaceEvent | `player`, `block` |
| `vex.on("blockInteract", h)` | PlayerInteractEvent (right click block) | `player`, `block` |
| `vex.on("playerChat", h)` | AsyncChatEvent (re-dispatched on main thread) | `player`, `message` |
| `vex.on("playerDeath", h)` | PlayerDeathEvent | `player` |
| `vex.on("entityDeath", h)` | EntityDeathEvent | `entity`, `killer` |
| `vex.on("serverStart", h)` | after scripts load / reload | — |
| `vex.command("name", h)` | the `/name` command (also written to plugin.yml) | `sender`, `player` (or null), `args` |
| `vex.every(ticks, h)` | repeating scheduler task | — |
| `vex.gui.onClick("Menu", h)` | InventoryClickEvent in that menu | `player`, `menu`, `slot`, `item`, `clickType` |
| `vex.gui.onClose("Menu", h)` | InventoryCloseEvent | `player`, `menu` |

Every handler is `async`. `event.cancel()` cancels cancellable events.

## Timing

* `await vex.wait(seconds)` / `await vex.waitTicks(ticks)` — suspend the handler; resumes on the
  main thread via the Bukkit scheduler. Nothing blocks.
* `vex.later(seconds, async () => {})` — schedule without pausing.
* `await vex.attempt(body, onError)` — try/catch with the error message as a string.

## Wrappers

`VexPlayer`, `VexEntity`, `VexBlock`, `VexItem`, `VexLocation`, `VexWorld`, `VexSender` are small
host objects. Properties are read-only snapshots (`player.health`), mutations are methods
(`player.setHealth(20)`). Text accepts `&` colour codes everywhere.

Minecraft identifiers are Bukkit enum names (`DIAMOND_SWORD`, `ZOMBIE`, `ENTITY_PLAYER_LEVELUP`,
`SPEED`). The editor normalizes literals; `vex.id(x)` normalizes dynamic values at runtime.

## Pure helpers

`vex.randomInt`, `vex.toNumber`, `vex.pick`, `vex.trig`, `vex.numberIs`, `vex.titleCase`,
`vex.substring`, `vex.stripColors`, and `vex.lists.{repeat,random,removeValue,getIndex,setIndex,sort}`
mirror Blockly's built-in list/text semantics (1-based indexes, FROM_END, RANDOM…).

## Not yet in v1

Scoreboards, boss bars, persistent storage, economy hooks, per-player variables. These are
candidates for later block categories and would be added as new wrapper methods.
