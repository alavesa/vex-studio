# Hosting a deploy bundle (URL mode)

The plugin downloads bundles over HTTPS from hosts you allow-list. Any static file host works.

## GitHub release (free, recommended)

1. In any repository (it can be empty), open **Releases → Draft a new release**, pick a tag such as `v3`.
2. Attach the `.vex.zip` from the Deploy panel and publish.
3. Copy the asset link: `https://github.com/<you>/<repo>/releases/download/v3/Plugin-v3.vex.zip`.
4. Paste it into **Bundle URL**; the command updates. GitHub redirects to
   `objects.githubusercontent.com`, which is in the default allow-list together with `github.com`.

Gists cannot hold binary files; use a release instead.

## S3 / Cloudflare R2 / DigitalOcean Spaces

Upload with public-read, copy the object URL (`https://<bucket>.s3.<region>.amazonaws.com/Plugin-v3.vex.zip`).
Add that host to `allowed-hosts` in the editor and in `plugins/<Plugin>/config.yml`.

## Your own web server

Copy the file into the web root. HTTPS is expected; plain `http://` only works when the plugin's
config has `allow-http: true`. Keep the file at a versioned name (the panel already names bundles
`Plugin-v<version>.vex.zip`) so caches never serve a stale version.

## The optional relay

`relay/` is a tiny Node server (also a Dockerfile) that stores bundles and returns short URLs.
Run it, paste its URL into **Optional relay URL** and *Generate Command* uploads for you.
Add the relay's host to the allow-list. Details in `relay/README.md`.

## Firewalled servers / hosts without open ports

Downloading works as long as the *server* can reach the internet. If it cannot, use **File mode**
(upload the bundle to `plugins/<Plugin>/inbox/`) or **Inline mode** for small projects.

Resource packs are different: players' clients must reach the pack URL. If the host does not
allow the plugin's built-in HTTP server port, upload the pack somewhere public and set
`pack.url` in config.yml (the Deploy panel's *Public resource pack URL* writes it into the manifest).
