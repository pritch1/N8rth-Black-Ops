# NØRTH-BLACK-OPS: hand-off after M16 security sign-off (14 Dec 2026)

## Where things stand
- **Live page:** https://pritch1.github.io/N8rth-Black-Ops-Calude/ publishes from `main` / root (switched by the user 14 Dec). Push `main` only. The sandbox cannot open github.io or workers.dev: ask the user to read the version in the header.
- **Repo:** `pritch1/N8rth-Black-Ops-Calude` (add_repo with access push; clone; work from the clone). `main` = v0.16.1. Tag pushes are refused by the proxy: sign-offs are branches (`m9-signed-off`, `m13-signed-off`, `m14-signed-off`, `m15-signed-off`, `m16-security-signed-off`).
- **Milestones:** M1–M15 signed off (M15 Routing extras: v0.15.0 + fixes v0.15.1, v0.15.2; signed off 14 Dec 22:21). **M16 security section signed off** (v0.16.0 + fixes v0.16.1, 14 Dec 23:03, branch `m16-security-signed-off`). Next: M16 WRITING section (README, CHANGELOG, privacy page, checklist), user chose Sonnet; new chat with M16-WRITING-STARTER-PROMPT.md. M16 closes after the writing.
- **Roadmap:** `ROADMAP.md` (rewritten 14 Dec) replaces brief Part 7 from M15: M15 Routing extras + one permissions screen; M16 Hardening + privacy page, server status, GitHub Actions, in-game checklist; **M17 Ops (new)**; then the task-and-tweak phase; version 2 only after that. Never 1.0.0.
- **Tests (all green 14 Dec):** M1 34, M2 32, M3 103, M4 74, M5 79, M6 61, M7 27, M8 47, M9 36, M10 40, M11 40, M12 58, M13 25, M14 18, M15 35, M15b 22, M16 13, worker 20, relay 52.
  - `python3 -I tools/build.py`, then `node tools/test_Mx.js` one at a time (under ~4 min each); `cd worker && node test_worker.mjs`; `cd relay && node test_relay.mjs`.
- **User feedback:** the user had three other AI builds from the same brief tested with real logins and fed those learnings into this build; they rate this build the best. Real-game checks of THIS build are still pending.

## Cloudflare (full access given 14 Dec; account dave.pritchard@live.co.uk, subdomain `northblackops`)
- **Intel worker** `north-black-ops-intel` v0.16.0 (counts its own D1 use per day: `usage:YYYY-MM-DD`) (D1 `nbo-intelligence`, crons `*/1` and `0 *`). Source `worker/index.js`. Deploy: multipart PUT with `keep_bindings:["secret_text"]` and the D1 binding.
- **Relay** `north-black-ops-relay` v0.16.0 (keep-awake timer: an idle DO hibernates after 10 s and drops the memory-only roster; wrong-key lock 10/15 min; key 8-100 chars) (Durable Object `Room`, SQLite-backed, migration tag v1; vars `CREATORS=98335809`, `CLIENT_IDS=b4d97134…`). Source `relay/index.js`. Deploy trick: GET `content/v2` (multipart: take the text between the first blank line and the last boundary), apply string replacements, PUT with the same bindings and no migrations.
- **Open:** D1 was over its daily read limit on 14 Dec, so `migrate()` never created `kill_min`. After 00:00 UTC check `collector_state.schema = 2`, `kill_min` rows, `last_error`, D1 analytics (GraphQL `d1AnalyticsAdaptiveGroups`). Do not drop old tables without asking.
- Free plan: 100k Worker requests/day per account; HUNTERS uses one `sync` per pilot every 10 s (30 s hidden), extra characters every 20/60 s.

## What exists (code map, `src/` build order)
core, map, range, fuel, target, login, me, shell, fleet, timers, intel (M9), plan (M10), kills (M11), hunters (M12), pulse (M13), ui, main.
- **M10 plan.js:** safe route (Harbours only / Balanced / Fastest, extra-jump slider, Part 11 tiers), timing switch Fastest arrival / Low blue (waits only at start and safe stops).
- **M11 kills.js:** Kills window (9 tiles, Corp & Alliance, Local intel, Me), live kills layer, MY STATS, System panel extras.
- **M12 hunters.js + relay/:** rooms (key + EVE login + allow rules), ON / HIDDEN / OFF, Admin/FC, matrix (default: only FC/Admin see everyone), audited "see hidden pilots", role assignment, several characters per browser, portraits, stacked pins (+N), Route to trouble maker, out-of-range staging suggestion, alerts, Demo mode.
- **M13 pulse.js:** history in browser + server history, ratting, third party, camps, hour charts, bubble-camp planner, Ansiblex lines.
- **M14:** no background canvas (CSS backdrop, palette unchanged), map keys, reduced motion, headings, Links/Settings windows filled, phone tap targets.
- **M15 gates.js (after plan.js):** Ansiblex hops in jump route (target.js `jumpPathAx`), safe route (`plDijkstra(..., ax)`, hop = W/4, no fuel/fatigue/wait) and the new gate route (Shortest / Safer, warnings per system, drawn while its box is open, capitals no high-sec). Ansiblex text still lives in PULSE (`PU.cfg.ansi`); `parseAnsi` calls `ansiChanged()`. Not for carrier/dread/FAX/super/titan (CCP Sept 2026 update). Import from EVE (search " » ", read structures, type 35841). login.js `PERMS` list + `esiAuth()`, `shipRead()` (every 30 s, also feeds HUNTERS); range.js "Follow the ship I fly"; fleet.js "Read my fleet from EVE".
- **v0.15.1 fixes:** `ansiSplitLine` (pulse.js; names with "-" broke parsing, so bridges never drew); import keeps own-alliance bridges only (owner corp -> alliance, public ESI); ratting skips blue sov; HUNTERS `huWhyNot()` messages, room name cleaned, re-render on login (me.js); "Grant roles" section (Hunter / Trouble maker / FC / Admin); blues Admin-only (`advancedVisible()`); right-click Add Keepstar/Fortizar/other (intel.js `harbActions`); **chat.js** intel chat feed (folder watch via showDirectoryPicker, file pick, paste; UTF-16 logs; rings 15 min; alert within N jumps; nothing sent).
- **M16 (security section) v0.16.0:** CSP meta built by tools/build.py (script pinned by sha256; connect-src EVE, zKill, *.workers.dev); status.js = Server status in Settings (fetches only when Settings opens, max once a minute); .github/workflows/tests.yml.
- **v0.16.1:** chat.js follows every live log of the channel (newest session per character by the time in the FILE NAME; Windows may not update an open file's last-changed time); status line shows checked / last new line. login.js keeps polling every 30 s while hidden, so the jump pop-up works with EVE in front.
- **Known residual risks (accepted 14 Dec):** intel worker public endpoints can be hammered (no edge cache on workers.dev) and burn D1 reads; tokens/room key in localStorage (CSP protects); CSP allows any *.workers.dev; CSP not yet seen on the live page.
- **Pending checks:** D1 after the 00:15 UTC reset (14 Dec was 63M rows read, writes over limit: mostly 10:00-13:00 UTC from the old collector); intel chat folder watching and the hidden-page timers pop-up need a live check.
- **M15 must verify live:** fleet read (boss only?), structure search / import, ship type follows, Ansiblex rules (red timer assumed not to block a hop); room join; folder watching in the user's browser (Gener8, Chromium-based).
- EVE app permissions the user should tick: location, fatigue, killmails, ship type, waypoint, fleet (esi-fleets.read_fleet.v1), structures (esi-search.search_structures.v1 + esi-universe.read_structures.v1).

## Parked (PARKING-LOT.md)
- Room and role assignment UX on phone: revisit after the user's PC test (a 9 pm reminder was set in the old chat).
- Other characters' portraits: header avatars and/or FC "Pilots" chip, waiting for the user's choice.
- Default region / centre on login.

## Working rules
**New (14 Dec): Gate 0 model check.** Before any milestone, section or batch of fixes, state the recommended model and effort (ROADMAP.md, end) and the current model; wait for the user to confirm or switch.
Stage-gate; preview first; no zip unless asked; short chat; files not pastes; questions only at gates, batched; plain steps max 5 with exact button names; never call untested things tested; stay 0.x; every release: version in header/title/history, CHANGELOG line, tests green, push `main`, ask the user to confirm the live version.

## Next
M16 (ROADMAP.md), after Gate 0 (Opus High for the security review; Sonnet Medium for the writing).
