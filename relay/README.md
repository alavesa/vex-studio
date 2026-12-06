# Vex relay (optional)

A ~120-line Node server that stores deploy bundles and hands back short, public URLs so the
Deploy panel can fill in the `/vex apply <url> sha256:…` command for you.

**The core Vex Studio app never requires it.** URL mode works with any static host (GitHub
release, S3, your own web server) and File / Inline modes need no hosting at all.

## Run

```bash
# plain Node (20+), no dependencies
PORT=8787 PUBLIC_URL=https://relay.example.com RELAY_TOKEN=change-me node relay/server.mjs

# Docker
docker build -t vex-relay relay/
docker run -d --name vex-relay -p 8787:8787 -v vex-relay-data:/data \
  -e PUBLIC_URL=https://relay.example.com -e RELAY_TOKEN=change-me vex-relay
```

Put it behind HTTPS (Caddy, nginx, a cloud load balancer); Minecraft servers download with plain
Java HTTPS and the plugin refuses `http://` unless `allow-http: true`.

| Env | Default | Meaning |
|---|---|---|
| `PORT` | 8787 | listen port |
| `PUBLIC_URL` | `http://localhost:PORT` | base of the returned URLs |
| `DATA_DIR` | `./data` | where bundles are stored |
| `MAX_BYTES` | 26214400 (25 MB) | upload limit |
| `RELAY_TOKEN` | (none) | when set, `POST /upload` needs `Authorization: Bearer <token>` |
| `TTL_DAYS` | 0 (keep) | delete bundles older than this |

## API

* `POST /upload` — body is the zip (`content-type: application/zip`) or `multipart/form-data` with a `file` part.
  Returns `{ id, url, sha256, size }`. The editor compares `sha256` with the bundle it built.
* `GET /b/<id>.zip` — the bundle, served immutable.
* `GET /health` — `{ ok: true }`.

## In the editor

Deploy → URL mode → *Optional relay URL*. Paste the relay's public base URL (and the token if you
set one). *Generate Command* then uploads the bundle and fills in the command. Add the relay's
host to **allowed hosts** in the editor and in the plugin's `config.yml`.
