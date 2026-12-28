# Lokarta in-browser (local prototype)

Runs the Lokarta server inside a Linux VM compiled to WebAssembly
([unkernel](https://unkernel.dev/)) directly in the browser tab, with no
Docker or remote server needed at play time.

## Run locally

Requires Node 26 and the built Docker image `locahost-game` (from the repo
root: `docker compose build`).

```sh
cd browser
npm install
npm run fetch-distro        # downloads alpine.erofs into distros/
npm run build:relay         # bundles websocketOver/fetchOver into public/wsrelay.js
npm run refresh-app         # copies /app from locahost-game into browser/app
npm run prepare-disk        # installs Node in the guest, copies the app, seeds the cast
npm start                   # http://localhost:8090/
```

Open <http://localhost:8090/>. The loading screen shows real progress while
the kernel loads, the guest boots and the Node server starts (roughly
15–25 s on first boot). There is no wrapper chrome once ready: the game
fills the viewport with its own single-view party bar at the top.
Browser saves live in the IndexedDB overlay `kwdisk:lokarta-saves-v1` over
the read-only base disk, so characters and progress survive reloads. To reset
the browser world, delete that IndexedDB database or clear site data.

Re-run `refresh-app` and `prepare-disk` after changing server/client code or
the cast.

## How it works

- `public/index.html` + `public/app.js` boot unkernel with Alpine and the
  pre-provisioned sparse data disk (`distros/lokarta-data.img`).
- The page starts `node engine/serve.js --config local.js` in the guest.
- `public/vm-sw.js` (service worker, scope `/vm/`) relays guest HTTP through
  `vm.fetch()`; `public/vm-ws.js` tunnels the game's `ws://localhost:8081`
  through `vm.connect()` and `websocketOver()` (`relay/` bundled to
  `public/wsrelay.js`). These relay files come from unkernel (MIT).
- The game client is shown in an iframe at `/vm/<vmId>/8000/jetyum/`.

## Notes / limits

- Prototype runs the kernel inline (single CPU, main thread) and takes
  ~13 s warm boot. Worker mode / OPFS is the next step.
- Only loopback inside the guest is used; the guest has no network (except
  the one-time provisioning done by `prep.mjs`).
- The data disk image is 4 GiB sparse (only non-zero blocks are stored/served).
