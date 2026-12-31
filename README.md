# Lokarta

Lokarta is a derived browser MMORPG built on the upstream Jetyum engine. This
repository holds the in-browser build hosted at <https://locahost.app/>, the
local ARM64 Docker demo, artwork and docs.

## In-browser build (locahost.app)

Open <https://locahost.app/>. A Linux VM compiled to WebAssembly
([unkernel](https://unkernel.dev/)) boots inside the browser tab, starts the
Node game server in the guest and shows the client in the same page. The
loading screen reports real progress while the kernel, virtual machine and
server start.

- No server or Docker is needed at play time; the distro image is a 42 MB
  compressed EROFS built from Alpine 3.24 + Node 24 + the game.
- Character saves persist in the browser's IndexedDB data disk
  (`kwdisk:lokarta-data-v1`); clear site data to reset the local world.
- The single-view party bar (Add player, perspective switching, leader
  promotion, Regroup) works here too, including the AI companion layer.
- **Tailscale + OpenCode.ai workflow:** open the **Network & AI** panel
  (it opens on first load). Log in to Tailscale, choose an approved exit node
  from your tailnet, then use **Sign in with OpenCode.ai** (device code flow).
  The guest Linux VM reaches `opencode.ai` through the selected Tailscale exit
  node; live companion prompts are sent to the guest bridge
  `/jetyum/companion/opencode/generate`. Tailscale node keys and OpenCode OAuth
  tokens stay in this browser profile's `localStorage` only (`kw.tailscale`,
  `kw.opencode`) and are never bundled into the site or logged. Without a
  usable exit node, guest internet is blocked (fail closed); the offline Mock
  companion still works.
- Source, build steps and local testing (`http://localhost:8090/`) are in
  [`browser/README.md`](browser/README.md).
- GitHub Pages serves the generated static files from the repository root
  (`.nojekyll`); `cloudflare/headers` is the Worker that adds COOP/COEP
  headers and fixes distro Range/ETag handling on locahost.app.

## Local ARM64 Docker demo

Keep the Jetyum checkout at `../jetyum`. From this directory run
`docker compose up -d --build` and open [Lokarta](http://localhost:8000/jetyum/).
The web client uses port 8000 and the game WebSocket uses 8081, both
published on IPv4 loopback.

Select a character to play without a password. Anyone with local access
can select Dev or Devi, so keep the ports private. Each base vocation has a
male/female level 1 starter pair: Nick/Kaia (Knight), Polo/Pala (Paladin),
Soro/Sara (Sorcerer) and Dru/Ruki (Druid).
Dev (Sorcerer) and Devi (Druid) have admin rights, level 50, magic level 40
and skills at 85. Group 6 ignores spell vocation limits in this build.
Dev starts with the Duskstar Sceptre and Devi with the Divine Elderheart Rod. Both wear Divine Armor, Crown and Shoes.

The artwork stage imports all ten sheets from `docs/art/sprint-b/sheets`.
The roster uses the `divine_saves` volume. Previous `cast_saves` and `saves` volumes remain separate.
Existing volumes migrate the old cast names to the new ones on startup.

For the separate updated world on port 8001, use this command from this directory.

```sh
WEB_PORT=8001 GAME_PORT=8082 docker compose -p locahost-updated up -d --build
```

Compose initializes the saves volume once per project. Rebuilds preserve
existing players. Use `docker compose -p locahost-updated stop` to stop
the updated world and `docker compose -p locahost-updated start` to resume.

Run `docker compose build && ./docker/test.sh` to test passwordless selection,
creation, duplicate login rejection and restart persistence in a disposable
offline container. This requires the sibling Jetyum checkout with localPlayerMode.

## Two players in one window

Choose **Two players · Split screen** from the player picker or open
[the updated two-player view](http://localhost:8001/jetyum/duo.html).
Each pane connects to the same world with a separate character.
Click a pane header or press Alt+1 or Alt+2 to switch keyboard focus.
Below 1024 CSS pixels the headers switch between full-width views.
Logging out affects only that pane. Reloading the whole page closes both sessions.

## Single-view party

Open [the main client](http://localhost:8001/jetyum/) directly (or use the
hosted in-browser build at <https://locahost.app/>). The first
character leads. Use **Add player** to bring up to four available companions
into the same world. They join the party with Follow and Intuition enabled.
Only the selected character receives a full map stream.

- Click a card or press Alt+1 through Alt+5 to change perspective.
- Use the three-dot menu to promote a leader, toggle Intuition or following,
  or dismiss a companion. Promotion also changes the active perspective.
- Manual walking pauses follow until you switch away. Stop following in
  the menu keeps it off. Regroup recalls followers and re-enables follow.
- Logout ends the whole party. Character saves persist, but the party
  roster lasts only for the current connection. Combat logout rules apply.

The split-screen test page keeps independent clients and does not show
the single-view party bar. A character in use is unavailable to other sessions.

### Intuition spell rotation

In local combat, Intuition prioritizes healing. Against a visible hostile monster it chooses
among the least recently used eligible spells, breaking ties randomly. Successful rotation
casts are spaced 5–8 seconds apart, with additional per-spell intervals in
`engine/net/intuition-spells.js`. Rotation casts reserve 15% of maximum mana or 20 mana,
whichever is higher. With no healing needed, local mages fill an empty Ammo slot even outside
combat. Intuition uses the strongest affordable eligible rune (Sudden Death, Heavy Magic
Missile, Light Magic Missile), allowing the full mana cost. Regular ammo auto-fire and
reload rules apply. Equipped ammunition is never replaced by Intuition.
