# NØRTH-BLACK-OPS: hand-off after M17 sign-off (15 Dec 2026)

## Where things stand
- **Live page:** https://pritch1.github.io/N8rth-Black-Ops/ (GitHub Pages publishes `main` / root). Push `main` only. The sandbox cannot open github.io or workers.dev: ask the user to read the version in the header.
- **Repo:** `pritch1/N8rth-Black-Ops` (renamed from N8rth-Black-Ops-Calude on 15 Dec 2026) (add_repo with access push; clone; work from the clone). `main` = **v0.17.5** (report.html page; relay still 0.17.4) (task-and-tweak). Tag pushes are refused: sign-offs are branches (`m9-`, `m13-`, `m14-`, `m15-`, `m16-`, `m17-signed-off`).
- **Milestones:** M1–M17 signed off. M16 = v0.16.0–0.16.4 (signed off 15 Dec 07:42). **M17 Ops = v0.17.0–0.17.2, signed off 15 Dec 13:46.** Task-and-tweak: v0.17.3 Fleet up / Stand down + fleet report; v0.17.4 fleet kill rule, zKill fallback, saved reports (15 Dec).
- **Next:** the task-and-tweak phase (0.17.x, ROADMAP.md). Gate 0 first: Sonnet Medium for one bug or one screen; Opus High for anything touching the relay, login, route maths or the intel server.
- **Version rule:** stay 0.x alpha. Never 1.0.0. "Version 2" is looked at only after the task-and-tweak phase.

- **After the rename (15 Dec):** the EVE app's callback must be the new page address. The servers check only the origin (`https://pritch1.github.io`), so they need no change. The user agent strings in worker/index.js and relay/index.js still name the old repo: update them with the next server release (GitHub redirects the old address).

## Tests (all green 15 Dec, v0.17.5; new tools/test_M17c.js for report.html)
M1 34, M2 32, M3 103, M4 74, M5 79, M6 61, M7 27, M8 47, M9 36, M10 40, M11 40, M12 68, M13 25, M14 18, M15 35, M15b 22, M16 27, M17 58, M17b 28, M17c 28, worker 32, relay 114.
- `python3 -I tools/build.py` (also copies `pwa/` files into dist/ and the repo root), `cp dist/index.html index.html`, then `node tools/test_Mx.js` one at a time (under ~4 min each); `cd worker && node test_worker.mjs`; `cd relay && node test_relay.mjs`. GitHub Actions runs them on every push to main.
- M10 "first plan under 100 ms" can miss under machine load; passes on re-run.
- The harness blocks service workers unless a test passes `sw: true`, and answers the relay `/shared` with an empty alliance list unless a test handles it.

## Cloudflare (full access; account dave.pritchard@live.co.uk, subdomain `northblackops`)
- **Intel worker** `north-black-ops-intel` **0.17.2** (D1 `nbo-intelligence`, crons `*/1` and `0 *`, schema 3). Tables: `kill_min` (7 days, compact), `our_kill` (WOMP kills in full, 90 days), `collector_state` (incl. `usage:YYYY-MM-DD`, `track_alliance` = 99010468 WOMP, looked up hourly from corp 98335809). Endpoints: summary, intelligence, esi, history, kills (≤6 h window, 7 days), ours (?days=1–14), ours/full (?from&to seconds, ≤12 h, 90 days).
- **Relay** `north-black-ops-relay` **0.17.4** (Durable Object `Room`, namespace 37db20cd…; vars CREATORS=98335809, CLIENT_IDS=b4d97134…, SHARED_ALLIANCES=99010468, SHARED_ADMINS=pritch1). Rooms: key hash, rules, roles, audit, shared op (24 h), Discord webhook (never returned), fleet record (0.17.3: `/fleet` FC/Admin up/down/forget/GET; names + ship types + fleet systems; HIDDEN left out; ends after 12 h; kept 24 h after the end; sync carries a brief `fleet` for members); saved reports (0.17.4: room path `rep` FC/Admin POST, 20/room/day, body ≤120 KB → DO "__reports" keyed `rep:<16-char id>` + `idx`, 90 days; public GET `/rep/<id>` with no login); memory-only roster incl. blue-timer end. `/shared` (DO "__shared"): alliance Ansiblex text + structures, read by WOMP pilots, written by SHARED_ADMINS.
- **Deploy method (both):** GET `content/v2`, take the text between the first blank line and the last boundary, apply exact old→new replacement pairs (made with difflib from the last deployed git version), PUT multipart with the bindings listed above and `keep_bindings:["secret_text"]`, no migrations. Then compare a whitespace-stripped SHA-256 of the deployed code with the repo file.
- Free plan: 100k Worker requests/day; D1 5M reads / 100k writes per day (resets 00:00 UTC). `last_error` still shows the 14 Dec read-limit message (the collector never clears it).

## What exists (src/ build order)
core, map, range, fuel, target, login, me, shell, fleet, timers, intel, chat, plan, gates, kills, hunters, **ops**, **br**, status, pulse, **shared**, ui, main. Plus `pwa/` (manifest, sw.js, icons).
- **M17 ops.js** (BLOPS › Ops): shared op (FC/Admin; map, Route note), ready check (blue end from fatigue permission; "fleet ready at"), Discord settings (Admin) and alerts from FC/Admin pages (trouble maker in range, camp on op route, fleet ready), watchlist (this browser), Local / d-scan reader (ESI ids/affiliation/names), after-action summary (intel /api/v1/kills), phone app section.
- **br.js** (v0.17.1): "Our fights" (gap 15 min, ≤2 gate jumps), battle report window `win-br` (sides A/B/C from who shot whom, pilots seen, ISK, efficiency, copy text, share link `?br=t0-t1-sys.sys`), replay on the map (1×/10×/60×, slider, ISK bars). Links window: Our fights, Latest battle report.
- **v0.17.3 fleet:** ops.js `opFleet`/`renderOpFleet` (Ops › Fleet: Fleet up / Stand down / Fleet report / Forget; demo works offline); br.js `brOpenFleet`, `brFleetComp`, `renderBrFleet` (fleet part in the battle report window: Black Ops first, Force Recon, rest; bridge / conduit only / cannot; pilots + ships; our kills in fleet systems + 1 gate jump, window ≤12 h). Test: tools/test_M17b.js. v0.17.4: `brFleetKeep` (fleet pilot on the mail within their first/last ±30 s, any system; or our kill in a fleet system within the fleet ±30 s), `brZkill` (zKill systemID pastSeconds / year+month, ≤15 systems, 1.1 s apart, then ESI /killmails/id/hash, oldest first), `brSave`/`brOpenSaved` (`?rep=`).
- **shared.js** (v0.17.2): alliance bridges/structures from the relay; the Admin's browser is the alliance list (merged on login, every change pushed); others see it merged with their own (local only).
- **Phone app:** manifest + sw.js (network-first page, offline copy); CSP has worker-src/manifest-src 'self'.
- Footer: "Not affiliated with Fenris Creations (formerly CCP Games)" (CCP Games renamed May 2026). No system counts.
- Docs: README.md (install, hosting, login, servers, privacy, phone app), CHANGELOG.md, TEST-CHECKLIST.md (15 min core + Ops part), PARKING-LOT.md, ROADMAP.md, in-page About and privacy page.

## Must verify live (not yet seen in the game)
Discord posts arriving; blue timers from several pilots in the ready check; phone app install on iPhone and Android; a real WOMP fight in "Our fights" and its battle report; alliance list on a second device; plus the older M15 items (fleet read as boss, structure import, ship type follow, Ansiblex rules, two-pilot room, chat folder watching in Gener8).

## Parked (PARKING-LOT.md) for the task-and-tweak phase
- **After-action / battle report revisit (user ideas 15 Dec):** separate report page; more pilots + blues option; FC "Fleet up / Stand down" tracking that builds the report; sign-in-only link (no map) for numbers, alts and ships flown; fleet composition without d-scan (FC fleet read or room ship reports). Black Ops first; keep the Ops panel uncluttered.
- Room and role assignment UX on phone; other characters' portraits; default region / centre on login.

## Working rules
Gate 0 model check before every milestone, section or batch of fixes (state recommended + current model, wait). Stage-gate; preview first; no zip unless asked; short chat; files not pastes; questions only at gates, batched; plain steps max 5 with exact button names; never call untested things tested; stay 0.x; every release: version in header/title/history, CHANGELOG line, tests green, push `main`, ask the user to confirm the live version. "FIX <what>" = do that first. Black Ops tool first, not a generic tool.
