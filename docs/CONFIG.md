# Loader `config.yml` reference

The exported plugin creates `plugins/<PluginName>/config.yml` on first start. Every key, with its default:

| Key | Default | Meaning |
|---|---|---|
| `require-hash` | `true` | URL applies must carry `sha256:<hash>`; a file that changed at the same URL is rejected. `file:` and `chunks` sources may omit it. |
| `require-confirm` | `false` | `/vex apply` only shows the dry-run summary; `/vex confirm` (within `confirm-timeout-seconds`) applies it. |
| `signing-public-key` | `""` | Ed25519 public key (base64, raw 32 bytes or SPKI) from the editor's Deploy panel. When set, unsigned or wrongly signed bundles are refused. |
| `require-signature` | `false` | Forced to `true` whenever `signing-public-key` is set. |
| `allowed-hosts` | GitHub hosts | Download allowlist. A host matches when it equals an entry or is a subdomain of it. `"*"` allows all (not recommended). |
| `allow-private-hosts` | `false` | Permit URLs resolving to loopback / RFC 1918 / link-local / CGNAT / unique-local addresses (e.g. a relay on your LAN). |
| `allow-http` | `false` | Permit plain `http://` downloads. |
| `command-blocks` | `false` | Let command blocks run `/vex`. Console and operators always can. |
| `max-bundle-size-mb` | `20` | Maximum download / inbox file size. |
| `max-unpacked-size-mb` | `64` | Maximum total unpacked size (single entries are capped at 32 MB). |
| `download-timeout-seconds` | `30` | Connect and read timeout. |
| `keep-backups` | `5` | Number of `backups/` folders kept for `/vex rollback`. |
| `rate-limit-seconds` | `10` | Minimum interval between apply/diff fetches per sender. |
| `confirm-timeout-seconds` | `60` | How long a pending `/vex confirm` stays valid. |
| `pack.url` | `""` | External resource-pack URL (overrides the built-in server and the bundle's URL). |
| `pack.required` | `false` | Players who decline the pack are disconnected. |
| `pack.prompt` | text | Prompt shown with the pack request (`&` colours allowed). |
| `pack.server.enabled` | `false` | Serve `current/pack/pack.zip` over HTTP from the server process. |
| `pack.server.bind` | `0.0.0.0` | Interface to bind. |
| `pack.server.port` | `8765` | Port. Must be reachable from players' machines. |
| `pack.server.public-url` | `""` | URL players use, e.g. `http://play.example.com:8765`. Guessed from bind/port when empty. |

## Resource pack delivery

Order of precedence: `pack.url` → `pack.url` in the bundle manifest → the built-in server (if enabled). The pack is sent to every online player after an apply and to each player one second after joining, with the SHA-1 from the manifest so clients cache it correctly.

**Firewalls:** Minecraft clients download packs straight from the URL. Shared hosts that do not open extra ports cannot use the built-in server; upload `pack.zip` somewhere public (a GitHub release asset works) and set `pack.url`, or set the public pack URL in the editor's Deploy panel so it ends up in the bundle.

## Permissions

| Node | Default | Grants |
|---|---|---|
| `vex.admin` | op | every `/vex` subcommand |

Script-defined commands get no permission unless the project's export settings assign one.

## Data folder

```
plugins/<Name>/
  config.yml
  applied.json          { version, projectId, bundleSha256, appliedAt, by }
  audit.log             one line per apply / rollback / rejection
  current/              scripts/, gui/, pack/pack.zip, vex-manifest.json  (what runs)
  inbox/                drop bundles here for /vex apply file:<name>.zip
  backups/v<N>-<time>/  previous versions for /vex rollback
```
