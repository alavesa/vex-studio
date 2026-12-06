# Deploying updates with one command

After the exported jar is installed once, every later change (scripts, menus, resource pack) is
applied with a single command run in the server console or in game by an operator. Nothing is
re-uploaded by hand and the server does not restart.

## Command reference (plugin side)

| Command | What it does |
|---|---|
| `/vex apply <url> sha256:<hex>` | Download a bundle (allow-listed hosts only), verify the hash, apply it. |
| `/vex apply file:<name>.zip` | Apply a bundle you uploaded to `plugins/<Plugin>/inbox/`. |
| `/vex chunk <i>/<n> <data>` | Store chunk *i* of *n* of an inline bundle (deflate + base64url). |
| `/vex apply chunks sha256:<hex>` | Reassemble the stored chunks and apply them. |
| `/vex status` | Installed project version, bundle hash, last applied time, pack hash. |
| `/vex diff <source>` | Dry run: list what would change (scripts, menus, pack) without applying. |
| `/vex confirm` | Apply the pending bundle when `require-confirm: true`. |
| `/vex rollback [n]` | Restore one of the last *n* applied versions (default: previous). |
| `/vex reload` | Reload the currently applied scripts and menus. |
| `/vex pack [player\|all]` | (Re)send the resource pack. |

All subcommands need the `vex.admin` permission (default: op). Console works; command blocks only
when `allow-command-blocks: true`.

`<source>` for `apply` and `diff` is one of `https://…`, `file:<name>.zip` or `chunks`.

## Delivery modes (editor side)

Open **Deploy**, choose a mode, click **Generate Command**. Every click builds a bundle, bumps the
project version and stores the command in the version history (the bundle bytes are kept in the
browser so earlier versions can be re-downloaded).

**URL (default).** Download the bundle and host it anywhere public, then run
`/vex apply https://host/Plugin-v3.vex.zip sha256:<hash>`. The hash pins the file: a swapped file at
the same URL is rejected. See `docs/HOSTING.md`. With the optional relay (`relay/`) the editor
uploads for you.

**File (offline).** Upload `Plugin-v3.vex.zip` to `plugins/<Plugin>/inbox/` (FTP, host file
manager) and run `/vex apply file:Plugin-v3.vex.zip`.

**Inline (small projects).** The bundle is deflated, base64url-encoded and split into
`/vex chunk i/n <data>` commands sized for the chosen limit, finished with
`/vex apply chunks sha256:<hash>`. Limits: in-game chat 256 characters per message, command
blocks 32 500, console/RCON 32 767. The panel shows the chunk count and warns above 40 chunks.

**Full vs delta.** Once a version exists, the panel defaults to a delta bundle that contains only
files whose hash changed plus a `removed` list in the manifest. Untick *Delta* for a full bundle.

## Bundle format

```
vex-manifest.json      { format, projectId, projectName, version, createdAt, minecraftVersion, apiVersion,
                         plugin: { name, version, commands[], permissions[] },
                         files: { "scripts/main.js": { sha256, size }, … },
                         pack?: { path, sha1, url? }, delta?: { baseVersion, removed[] },
                         signature?: { alg: "ed25519", publicKey, value } }
scripts/main.js
gui/<Menu>.json
pack/pack.zip
```

Only these paths are accepted. The manifest is also inside the exported jar, so `/vex status`
works right after installation.

## Security model

* **Permission** `vex.admin` (op by default). Command blocks are off by default.
* **Host allow-list** (`allowed-hosts` in config.yml). Private and loopback addresses are refused
  unless `allow-private-hosts: true`; redirects to non-allow-listed hosts are refused.
* **Hash-pinned commands.** The `sha256:` suffix is required unless `require-hash: false`.
  The manifest's per-file hashes are checked after extraction.
* **Optional signing.** Create a key in the Deploy panel; the private key stays in the browser
  (export a backup, it is sensitive). Paste `signing-public-key: <base64>` into config.yml and
  the plugin accepts only bundles whose manifest signature verifies. The signature covers the
  canonical JSON (sorted keys) of the manifest without the `signature` field.
* **Zip hardening.** No path traversal, no symlinks, size and entry limits, only known paths.
* **Atomic apply.** Written to a temp directory, verified, backed up to `backups/<version>/`,
  swapped, hot-reloaded. Any failure rolls back automatically.
* **Audit log** of who applied what and when; rate limiting on `/vex apply`.

## Troubleshooting

| Message | Fix |
|---|---|
| host not allowed | Add the host to `allowed-hosts` (config.yml and the editor's list). |
| hash mismatch | The file changed after the command was generated. Re-upload or regenerate. |
| signature invalid / missing | The server has `signing-public-key` set; sign in the editor with the matching key. |
| bundle too large | Raise `max-bundle-bytes` or move images out of the resource pack. |
| chunk n/m missing | Chunks must all be sent in one session (they expire after 10 minutes). Use URL or File mode for big bundles. |
| pack not received | Hosts without open ports must set `pack.url` to an external URL. |
