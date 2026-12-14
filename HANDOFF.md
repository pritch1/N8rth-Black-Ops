# NØRTH-BLACK-OPS: hand-off after M14 preview (14 Dec 2026)

## Where things stand
- **Live page:** https://pritch1.github.io/N8rth-Black-Ops-Calude/ should show v0.12.0 (Pages publishes `main` since 14 Dec). This session could NOT check the live page (sandbox blocks github.io and workers.dev; Chrome was not connected).
- **Milestones:** M1–M13 signed off (M10–M13 on 14 Dec, branch `m13-signed-off`); **M14 built, not signed off**. Earlier: M1–M9 signed off (M9 sign-off branch `m9-signed-off`; tag push was refused by the proxy). **M10, M11, M12 built and pushed, none signed off yet.** Branches `m10-preview`, `m11-preview`, `m12-preview`.
- **Tests (all green 14 Dec):** M1 34, M2 32, M3 103, M4 74, M5 79, M6 61 (HUNTERS placeholder check replaced), M7 27, M8 46, M9 35, M10 36, M11 40, M12 56 (v0.12.3), worker 16, relay 42.
  - `python3 -I tools/build.py`, then `node tools/test_Mx.js` one at a time; `cd worker && node test_worker.mjs`; `cd relay && node test_relay.mjs`.
  - M6 and M9 tests gained mocks for `/api/v1/summary` and `/history` (M11 now reads them when Kills / Intel are opened).

## What M10–M12 added
- **M10 Safe jump route planner** (`src/plan.js`): Route tab box under Target. Modes Harbours only / Balanced / Fastest, extra-jumps slider, Part 11 tiers and penalties, supers/titans need a Keepstar, timing optimiser (picks "jump when blue ≤ T" with the earliest time to be fresh again: arrival + blue above 10 min), safe route on the map (only when Intel is started; otherwise the M5 path stays). NPC station systems added to `data/universe.json` (`npc`, via `tools/mknpc.py`).
- **M11 Kills** (`src/kills.js`): Kills window (9 tiles, switchable; Corp & Alliance; Local intel; Me), live-kills map layer, MY STATS (click your portrait pin or "My stats" in the login box), System panel extras, optional scope `esi-killmails.read_killmails.v1`. Intel worker **0.11.0 deployed 14 Dec** (richer killmails in `/api/v1/summary`).
- **M12 Hunters** (`src/hunters.js` + `relay/`): HUNTERS tab, share switch (ON by default, OFF remembered, OFF = leave at once), roles, rooms with key + EVE login + allow rules, Admin/FC, matrix, revoke all FC, key rotation, audit, who-can-see-me, link lines (animated), alerts within N jumps, Demo mode, optional scopes ship type + waypoint.
  - **Relay deployed 14 Dec:** worker `north-black-ops-relay` (Durable Object `Room`, SQLite-backed, free plan), https://north-black-ops-relay.northblackops.workers.dev (`/health`). Vars: `CREATORS=98335809` (The Northerners can create rooms), `CLIENT_IDS=b4d97134…`. Config `relayUrl` in `data/config.json`.
  - eo-map.com ("Omnishift Pulse" reference) could not be read from the sandbox; link line built from brief Part 11.

## v0.12.1–0.12.2 (14 Dec, after the M12 preview)
- 0.12.1: still map for HUNTERS (no animation), portrait pins (`#huPins`), Route button on trouble makers, out-of-range staging suggestion (pinned K/F/O or NPC for Black Ops).
- 0.12.2: several characters per browser (`nbo.alts`, "+ Add character" = `startLogin('alt')`), share ON / HIDDEN / OFF, Admin "see hidden pilots" override (`?force=1`, audited), Admin role assignment (`setRole`), new default matrix (members see trouble makers only; FC/Admin see all). Relay 0.12.2 deployed (patched in place from the live script).

## M13 PULSE (v0.13.0, built 14 Dec, not signed off)
- `src/pulse.js`: history in this browser (`nbo.pulse`, per system x UTC hour sums, one counter per hour) recorded hourly after PULSE was opened once (`nbo.pulsecfg.auto`), plus `/api/v1/history` (busiest 150 per hour). Prediction w = n/(n+2) with the assumed shape when n = 0 (labelled). Ratting, third party, camps, hour charts (UTC + local), bubble-camp gates, Ansiblex lines typed as "A » B" (layer `ansiblex`). Test M13 25/25.
- M14 instruction from the user: no background at all; do not change the colour palette.

## v0.13.1 (14 Dec)
- HUNTERS: one POST `/r/{room}/sync` (report + roster) every 10 s, 30 s when the tab is hidden; alts every 20/60 s; relay STALE 75 s. Relay 0.13.1 deployed (live script patched in place). Jump route page title; staging list in a fold (closed on phones).
- GitHub Pages now publishes from `main` / root (user switched it 14 Dec). Push `main` only; `m6-preview` is no longer used.
- v0.13.2: timing switch built (Fastest arrival / Low blue default; extra waits only at start and safe stops).

## Open items
1. D1 `nbo-intelligence` was over its free daily read limit on 14 Dec; reset at 00:00 UTC. `migrate()` first reads `schema`, which was refused, so `kill_min` did not exist yet. After the reset check: `collector_state.schema = 2`, `kill_min` row count, `last_error`, D1 analytics. If `kill_min` is still missing, fix as a patch. Do not drop old tables without asking.
2. Fatigue `invalid_scope`: EVE app needs `esi-characters.read_fatigue.v1` ticked. Same for the new optional scopes (killmails, ship type, waypoint): each must be ticked on the EVE app before its box is used.
3. Must verify live: R2Z2 from browser (M9), zKillboard stats CORS + killmail scope (M11), relay with two real pilots in two clients plus one FC (M12), real JWT verification against CCP keys, waypoint and ship type.
4. To start M12 for real: log in, HUNTERS > Room: type a room name and key (8+ characters) > Create room. You become Admin; the default allow rule is your corporation.

## Working rules (unchanged)
Stage-gate, preview first, no zip unless asked, short chat, batched questions at gates, plain steps (max 5), never call untested things tested, stay in 0.x alpha (never 1.0.0), CHANGELOG line + version in header/title/history every release.

## Code map (`src/`, build order)
core, map, range, fuel, target, login, me, shell, fleet, timers, intel, plan (M10), kills (M11), hunters (M12), ui, main.

## M14 (v0.14.0)
- No background canvas (`#cBg` removed; `#stage` CSS radial gradient in the same two colours). Keyboard on the map (arrows, + / -, 0), reduced motion (no glides/pulses), h3.sh small caps, Links window = line switches + "Edit Ansiblex bridges", Settings lists keys, 30 px tap targets on touch, plan hop text wraps on phones. Test M14 18/18; all M1–M13 green.

## Next: M15 Routing extras (brief Part 7): Ansiblex as free hops, stargate route planner with camp warnings, ship type from ESI, fleet composition from ESI.
