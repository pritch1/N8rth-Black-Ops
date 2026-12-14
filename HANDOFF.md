# NØRTH-BLACK-OPS: hand-off after M9 preview (14 Dec 2026)

## Where things stand
- **Live page:** https://pritch1.github.io/N8rth-Black-Ops-Calude/ shows v0.9.0.
  - GitHub Pages currently publishes from branch `m6-preview`, which is kept equal to `main`.
  - The user was asked to switch Pages to `main` / root. Until they confirm, push `main:m6-preview` after every release, then check the version with WebFetch plus a `?v=` cache-buster.
- **Repo:** `pritch1/N8rth-Black-Ops-Calude`.
  - `main` = v0.9.0, including the root `index.html`, which is a copy of `dist/index.html`.
  - Branches: `m7-preview`, `m8-preview`, `m9-preview`.
- **Milestone status:**
  - M1–M8 signed off.
  - **M9 (Threat intel, v0.9.0) is built and in live testing. Not signed off yet.** The user's next reply is `SIGN-OFF M9` or `FIX <what>`.
- **Tests:** M1 34, M2 32, M3 103, M4 74, M5 79, M6 61, M7 27, M8 46, M9 35, worker 15. All pass.
  - Run them with `python3 -I tools/build.py`, then `node tools/test_Mx.js` (one at a time, under about 110 s each).
  - Run the worker test with `cd worker && node test_worker.mjs`.

## Open items at hand-off
1. **Fatigue login error.** EVE answered `invalid_scope` for `esi-characters.read_fatigue.v1`.
   - The scope name is correct. The EVE app (Client ID `b4d97134…`) does not have the scope ticked yet. The user edited the callback, not the scopes.
   - The user was given 5 steps to add the scope.
   - Workaround: untick "Also read my jump fatigue" in the login box.
   - Offered as a possible v0.9.1: a warning under that tick box. EVE shows its error on its own page, so the tool's friendly message never appears.
2. **Cloudflare database check after midnight UTC.**
   - The D1 database `nbo-intelligence` hit the free-tier daily read limit today. The day's totals were 63M rows read and 2.5M written; the limits are 5M and 100k.
   - A scheduled check is set for 00:25 UK time on 15 Dec, in the OLD chat. In a new chat, do the check yourself:
     - Query `collector_state`: `schema` must be `2`. Also read `last_error`, `r2z2_status`, `summary_cache` and `intel_cache`.
     - Count the rows in `kill_min`.
     - Read the D1 analytics for rows read and written (GraphQL query `d1AnalyticsAdaptiveGroups`).
     - Report briefly.
   - Do NOT drop the old tables (`killmails`, `archive_queue`, `esi_snapshots`, about 148 MB) without asking. They are never read, so they cost nothing.
3. **Live checks still pending for M9:**
   - R2Z2 read directly from the browser (CORS untested).
   - Own-alliance blue and sov rings after login.
   - Whether the flags make sense in game.

## Cloudflare (the user gave full access on 14 Dec)
- **Account:** dave.pritchard@live.co.uk. workers.dev subdomain: `northblackops`.
- **Worker:** `north-black-ops-intel`.
  - URL: https://north-black-ops-intel.northblackops.workers.dev. Health check at `/api/v1/health`, which reports version 0.9.0.
  - Source: `worker/index.js`. Deployed through the Cloudflare API with a multipart PUT; `metadata.keep_bindings:["secret_text"]` keeps the secret.
  - Bindings: D1 `DB` → `ff342295-adb7-4dd3-af32-e501e676874d`, and the secret `INTEL_REPORT_TOKEN` (never read it).
  - Cron triggers: `*/1` (R2Z2 collector, intel cache every 5 min) and `0 *` (hourly ESI snapshot, pruning).
  - Design budget: about 40k reads and 4.5k writes a day, and under 10 ms CPU per run.
  - API: `/summary`, `/intelligence`, `/esi` and `/history` read a single cached row each. `/reports` needs the token.
- **Concerns already told to the user:**
  - Changing production without review. Rollback is under Deployments.
  - The access is too broad. Suggested scoping it to Workers Scripts plus D1.
  - Parallel sessions. One overwrote work today and also deployed the worker 7 times.
  - Untrusted data: killmails and web pages.
  - `intel_reports` may hold private intel.
  - Cost, if the user ever upgrades.

## User decisions to remember
- **M9 choices:**
  - Kill feed: the worker first, then zKillboard direct as fallback.
  - Harbours: all of WOMP's sov counts as harbour. Keepstar (K) and Fortizar (F) pins are kept separate because it matters for capitals.
  - No extra blues; the user's own alliance is added automatically after login.
- **Version rule:** never release 1.0.0. Stay at 0.x alpha, with a task-and-tweak phase before any beta.
- **Parking lot (`PARKING-LOT.md`):** default region on load, or centre on the logged-in system.
- **Not built in M9:** alliance contacts import (needs `esi-alliances.read_contacts.v1`).

## Working rules (unchanged)
- Stage-gate: one milestone at a time.
- Preview the HTML and JPEGs first. No deploy zip unless asked.
- Short chat. Deliver files, not pastes.
- Questions only at gates, batched, using AskUserQuestion.
- Plain-language steps for the user: max 5, with exact button names.
- Never call untested things tested.
- Public ESI, zKillboard and R2Z2 only. Keep the disclaimer. No Client Secret.
- Every release: show the version in the header, the tab title and the history, add a CHANGELOG line, and keep all tests green.
- Commit attribution: end commit messages with the lines given in the session's system reminder.

## Code map (`src/`, built in this order by `tools/build.py`)
core, map, range, fuel, target, login, me, shell, fleet, timers, **intel** (M9), ui, main

- `intel.js` is the M9 module. It holds the `IN` state, stored as localStorage `nbo.intel`. It starts only after the Intel tab has been opened once (`cfg.auto`), which keeps earlier tests quiet.
- `CONFIG.intelUrl` lives in `data/config.json`.
- Test hook: `__nbo.intel` {IN, start, changed, harbour, flags, zone, feedTick, tick}.

## Next: M10, Safe jump route planner (brief Part 7 and Part 11)
- Modes: Harbours only, Balanced, Fastest. A slider sets how many extra jumps are allowed.
- Every landing is classified using Part 11's penalties.
- Avoid camps, gangs and hunter zones, using M9's `IN.flags` and `IN.zone`.
- A timing optimiser picks waits so blue fatigue stays low.
- The route is drawn on the map. Plan under 100 ms.
- Use M9 harbours, including the Keepstar/Fortizar distinction for capitals (Keepstars for supers and titans).
