# Vex loader plugin

`loader/` is a Paper plugin (`dev.vexstudio.loader`) that runs Vex Studio projects. Vex Studio ships the
prebuilt jar as `public/vex-loader.jar` and, on export, injects `plugin.yml`, `scripts/`, `gui/`, `pack/`
and `vex-manifest.json` into a copy of it. Nothing is compiled on export; the jar already contains GraalJS.

## Build

```bash
cd loader
export JAVA_HOME=/path/to/jdk      # any JDK ≥ 17 to run Gradle; the build provisions a JDK 25 toolchain itself
./gradlew build                     # compiles (release 25), runs JUnit + MockBukkit tests, builds the shaded jar
./gradlew publishToWeb              # copies build/libs/vex-loader-<v>.jar to ../public/vex-loader.jar + vex-loader.json
```

Dependencies: Paper API `26.3.build.258-stable` (compile only), GraalJS `org.graalvm.polyglot:js-community`
(shaded), MockBukkit `v26.3` and JUnit 5 (tests). The shaded jar is large (GraalJS + Truffle + ICU) but needs
nothing else on the server. On a stock JDK GraalJS runs in interpreter mode, which is plenty for plugin
scripts; a GraalVM JDK enables the JIT automatically.

## Runtime

* **Start-up.** `VexLoaderPlugin.onEnable` creates `plugins/<Name>/`, copies the project out of its own jar
  into `current/` on first run, loads menu templates (`gui/*.json`), starts the optional pack HTTP server and
  loads the scripts.
* **Scripts** run in one GraalJS `Context` (`runtime/ScriptRuntime`) with `HostAccess.NONE`, no IO, no
  threads, no native access, no `Java`/`Polyglot` builtins. Everything a script can touch is a polyglot proxy
  (`runtime/proxy/*`) that mirrors `src/runtime/vex-api.d.ts`. Pure helpers (`vex.lists.*`, `vex.randomInt`…)
  live in `vex-bootstrap.js`, evaluated before any project script.
* **Threading.** The context is entered only from the server main thread: Bukkit events, scheduler tasks and
  commands. Chat (`AsyncChatEvent`, netty thread) is bridged with `callSyncMethod` and a 5 s cap so
  `event.cancel()` still works. `await vex.wait(n)` returns a promise resolved by a scheduled task; GraalJS
  drains promise jobs whenever a host→guest call returns, so continuations run on the main thread with no
  blocking. Rule for scripts: `event.cancel()` must happen before the first `await`.
* **Events** (`runtime/EventBridge`) are registered lazily when a script subscribes and removed on reload.
  Commands (`runtime/CommandRegistrar`) attach to `plugin.yml` entries when present and are otherwise
  registered dynamically in the command map; both paths are undone on reload and clients get an updated
  command tree.
* **Menus** (`gui/MenuManager`) build one `Inventory` per player from a template, cancel clicks on locked
  slots, execute click actions (`event`, `command`, `close`, `open`, `page`, `toggle`) and dispatch
  `vex.gui.onClick/onClose` handlers with `player, menu, slot, item, clickType, page, text` (anvil input).
  Dynamic items: `playerHead` and `variable` (`{value}` in name/lore comes from the script's top-level
  variable, read through an indirect `eval` of the sanitized identifier).
* **Reload** (`/vex reload` or an apply) tears everything down — tasks, listeners, commands, open menus
  (closed with a message), the context — and loads `current/` again.

## Apply pipeline (`apply/`)

```
/vex apply <source> [sha256:h]
   BundleFetcher  (async)   https (UrlPolicy: allowlist, https-only, no private IPs, redirects re-checked, size cap)
                            file:<name>.zip from inbox/      chunks (ChunkAssembler: base64url + deflate, per sender)
   ApplyPipeline.plan (async)
                            sha256 vs command → ZipInspector (allowed paths only, no traversal, size + ratio caps)
                            → Manifest (format 1) → per-file sha256/size → signature (Ed25519 over canonical JSON)
                            → projectId must match → delta base must match → Minecraft major must match
                            → change list (added/changed/removed/kept) + warnings
   dry run summary → [require-confirm: wait for /vex confirm]
   ApplyPipeline.apply (main thread)
                            backup current/ → stage in current.tmp (delta: copy current first, drop `removed`)
                            → atomic directory swap → reload → on failure: swap back + reload old + report
                            → applied.json, prune backups, audit.log, resend pack
```

`/vex rollback [n]` restores the n-th newest backup through the same swap/reload/undo path. `/vex diff`
stops after the plan. `/vex status` prints version, bundle hash, last apply, loaded scripts, handlers, tasks,
commands, menus and pack target.

### Security summary

* `vex.admin` (default op) for every subcommand; command blocks need `command-blocks: true`.
* Allowlisted hosts, https only, private ranges refused, redirects re-validated, 20 MB download cap.
* Bundle hash pinned in the command; manifest hashes for every file; optional Ed25519 signature.
* Zip hardening: fixed path grammar (`scripts/*.js`, `gui/*.json`, `pack/pack.zip`, `vex-manifest.json`,
  `plugin.yml`, `README.md`), no `..`/absolute paths, per-entry/total size caps, compression-ratio check,
  symlink entries never materialised as links.
* Scripts run sandboxed; the only host surface is the `vex` proxy tree.
* Rate limiting per sender, audit log, actionable error text.

## Tests

`./gradlew test` runs 30 tests: zip hardening, URL policy (allowlist, private IPs, http, redirects), chunk
reassembly, canonical JSON, manifest/hash/signature verification, apply happy path, delta, rollback on a
broken script, rollback command, and MockBukkit tests that boot the plugin, load a script, run commands,
exercise `vex.wait`, check sandboxing, verify reload teardown, `/vex` permissions and menu loading/clicks.

## Verification (2026-12-06)

`./gradlew build` passes (30 tests). A real Paper 26.3 (build 273, JDK 26) boot test with the shaded jar plus an
embedded project showed 0 exceptions: scripts loaded (`serverStart` handler ran, `vex.every` ticked, `/ping`
answered before and after `await vex.waitTicks(10)`), `/vex status`, `/vex diff file:v2.zip` (dry run),
`/vex apply file:v2.zip` (delta: 1 changed, 1 removed, backup taken, audit line written, new script live),
`/vex rollback 1` (v1 restored and reloaded) and `/vex backups` all behaved as documented. Not yet exercised
on a real server: URL downloads, chunk uploads, resource-pack delivery to a client, menus opened by a player.

Server note: on JDK 24+ the JVM prints a one-time `sun.misc.Unsafe` deprecation warning from Truffle's
string implementation; start the server with `--sun-misc-unsafe-memory-access=allow` to silence it.
Truffle's resource cache is redirected to `plugins/<Name>/cache/`.

## Limitations

* `plugin.yml` cannot be changed by `/vex apply` (Bukkit reads it once); new commands still work through
  dynamic registration, but renaming the plugin or changing `api-version` needs a jar re-export.
* The chat bridge waits at most 5 s for the main thread; a lagging server can miss a cancel.
* `vex.gui.setTitleFor` uses the legacy `InventoryView#setTitle`.
* Variable placeholders in menus read top-level `let` variables only (the sanitized identifier the compiler
  emitted, e.g. `join_count`).
* Folia is not supported (`folia-supported: false`).
