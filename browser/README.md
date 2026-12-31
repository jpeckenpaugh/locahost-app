# Lokarta in-browser

Runs the Lokarta server inside a Linux VM compiled to WebAssembly
([unkernel](https://unkernel.dev/)) directly in the browser tab, with no
Docker or remote server needed at play time.

## Run locally

Requires Node 26, Docker (linux/arm64), and the sibling Jetyum checkout
(`../jetyum`) plus the unkernel fork (`UNKERNEL_DIR`, default
`~/git/exp2/unkernel-main`). The Docker image `locahost-game` is needed to
refresh the prepared app bundle.

```sh
cd browser
npm install
npm run build:relay         # bundles websocketOver/fetchOver into public/wsrelay.js
npm run refresh-app         # copies /app from locahost-game into browser/app
npm run build:image         # builds distros/lokarta-<hash>.erofs.zip + manifest.json
npm start                   # http://localhost:8090/
```

Open <http://localhost:8090/>. The loading screen shows real progress while
the kernel loads, the guest boots and the Node server starts. There is no
wrapper chrome once ready: the game fills the viewport with its own
single-view party bar at the top. Browser saves live in the IndexedDB data
disk `kwdisk:lokarta-data-v1`; clear site data to reset the world.

Re-run `refresh-app` and `build:image` after changing game code or the cast
(also rebuild the Docker image first).

## How it works

- The distro image is Alpine 3.24 + Node 24 (`node:sqlite`) + the Lokarta
  app, built by `build-image.sh` into a compressed read-only EROFS image.
- `public/index.html` + `public/app.js` boot unkernel with that distro, a
  `net` spec carrying a Tailscale node and a persistent data disk created in
  the browser from the bundled template. Tailscale runs on the page thread;
  its events drive the **Network & AI** panel and node keys are kept in
  `localStorage` (`kw.tailscale`). Selecting an approved exit node routes the
  guest's internet and DNS through the tailnet; while the chosen node is
  unusable that traffic is refused rather than sent elsewhere.
- The page starts `node engine/serve.js --config local.js` in the guest.
- OpenCode.ai Auth uses the device-code flow: the guest server endpoints under
  `/jetyum/companion/opencode/` call `opencode.ai/console/auth/device/*` and the
  inference endpoint through the guest network (and therefore through the
  Tailscale exit node in the hosted build). The OAuth credential stays in this
  browser profile's `localStorage` (`kw.opencode`) and is sent per request to
  the guest bridge; it is never baked into the image, site or logs. The local
  Docker demo can still use `tools/companion-proxy.py` on loopback instead.
- `public/vm-sw.js` (service worker, scope `/vm/`) relays guest HTTP through
  `vm.fetch()`; `public/vm-ws.js` tunnels the game's `ws://localhost:8081`
  through `vm.connect()` and `websocketOver()` (`relay/` bundled to
  `public/wsrelay.js`). These relay files come from unkernel (MIT).
- The game client is shown in an iframe at `/vm/<vmId>/8000/jetyum/?party=1`.

## Deploy to https://locahost.app/

`./deploy.sh` copies the static build (page, relay, unkernel SDK, distro
image, manifest) into the repository root; commit and push those changes so
GitHub Pages serves the updated site with `.nojekyll`. The Cloudflare Worker
in `../cloudflare/headers` sits in front of Pages on `locahost.app/*` to add
the COOP/COEP headers (cross-origin isolation) and keep the distro image's
Range/ETag handling and mutable entry files correct. Deploy the Worker after
changing it:

```sh
cd ../cloudflare/headers && npx wrangler deploy
```

The published files at the repository root are generated; edit
`browser/public/` and run `npm run deploy` rather than editing the root copies.

## Notes / limits

- Boots the SMP kernel in a Web Worker with 4 guest CPUs and shared memory
  (the page is cross-origin isolated). Append `?cpus=N` or `?worker=0` to
  compare configurations.
- Guest HTTP and WebSockets between the page and the guest are relayed by the
  page. Guest internet (for OpenCode.ai inference) uses the Tailscale exit
  node selected in the **Network & AI** panel; a Wisp backend is only kept as
  a fallback path (override with `?wisp=`).
- Each browser profile has its own local world (saves in IndexedDB), Tailscale
  node state (`kw.tailscale`) and OpenCode.ai credential (`kw.opencode`).
