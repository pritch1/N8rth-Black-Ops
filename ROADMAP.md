# NØRTH-BLACK-OPS roadmap (rewritten 14 Dec 2026)

Replaces brief Part 7 from M15 onwards. **Status 15 Dec 2026: M1–M17 signed off (M17 = v0.17.0–0.17.2). Next: task-and-tweak phase.**
The rest of the brief still applies: stage-gate, preview first, no zip unless asked, short chat, never call untested things tested.
**Version rule: stay 0.x alpha. Never 1.0.0.** After M17 comes the task-and-tweak phase. "Version 2" (next generation) is looked at only after that.

## M15 Routing extras · v0.15.0
**Model check first: Opus, effort High.**
Scope (brief, unchanged):
- Ansiblex networks as free hops in jump/gate routes.
- Stargate (non-jump) route planner with camp/gang/kill warnings on each system.
- Ship type from ESI feeds the range/fuel ship class (scope already offered: esi-location.read_ship_type.v1).
- Fleet composition from ESI (esi-fleets.read_fleet.v1; fleet boss may be required, verify live) feeds the Fleet tab.
- Ansiblex import via esi-search.search_structures.v1 + esi-universe.read_structures.v1 (experimental; typed lines stay as fallback).
Added 14 Dec:
- One permissions screen: every optional EVE permission in one list in the login box (location always; fatigue, killmails, ship type, waypoint, fleet, structures), each with one line on what it is for and a note that it must be ticked on the EVE app first.
Acceptance: Ansiblex hop shortens a route when it should; gate route lists camp warnings; ship class follows the ship flown (when permitted); fleet list fills the Fleet tab; permissions screen replaces the separate tick boxes; all earlier tests green.
Must verify live: fleet read (who must be boss), structure search, ship type.

## M16 Hardening · v0.16.0 (not 1.0.0)
**Model check first: Opus, effort High for the security review; Sonnet, Medium is enough for README, privacy text and checklist.**
Scope (brief, unchanged): security review of relay and access control; performance pass; full README (install, hosting, login setup, privacy); full CHANGELOG; final regression of all milestone tests; in-page About / privacy text.
Added 14 Dec:
- Pilot privacy page in the tool: what is shared, who sees it (matrix, FC/Admin), HIDDEN and its audited Admin override, OFF, what the servers keep and for how long.
- Server status panel (Settings): intel worker and relay health and version, today's request/row use against the free-plan allowance, last collector error.
- Tests on GitHub Actions on every push (if the workflow file can be pushed from the session; otherwise give the user the steps).
- In-game test checklist (15 minutes) used before every sign-off from now on.
Acceptance: privacy page and status panel present; README complete; all tests green locally and (if possible) on Actions.

## M17 Ops · v0.17.0 (new)
**Model check first: Opus, effort High.**
All ride on the existing 10-second room sync; no new polling loops. Free plan budget stated per feature.
- Shared target and route: FC/Admin sets the op target (and the planned jump route); everyone in the room sees it on the map and in the Route tab.
- Fleet readiness: each pilot's blue timer end (if they granted fatigue) travels with their report; FC sees per-pilot readiness and "fleet ready at HH:MM".
- Discord alerts through the relay: room Admin stores a Discord webhook (kept only on the server); alerts for trouble maker in range, camp on the shared route, fleet ready. Rate-limited.
- Watchlist: names (pilots/corps/alliances) to watch; alert when one appears on killmails near you or on the shared route.
- d-scan / local reader: paste local or d-scan; pilots, ships, corps/alliances, rough threat from public killmails seen (zKill stats best-effort).
- After-action summary: killmails in a chosen time window and area (or the op's systems); ISK won/lost; copy-out text.
- Installable phone app (PWA): manifest + service worker, offline map, compact roster and ready check. No lock-screen push (needs extra server work; v2).
Acceptance: two pilots + FC see the same target; ready time matches the pilots' timers; a Discord test message arrives; watchlist alert fires once; local paste of 30 names resolves; summary totals match the killmails; the app installs on a phone.
Must verify live: Discord webhook from the relay, fatigue shared for several pilots, PWA install on iPhone and Android.

Done (signed off 15 Dec 2026): v0.17.0 Ops tab; v0.17.1 battle reports (Our fights, one-click report, replay; server keeps WOMP kills 90 days); v0.17.2 alliance bridges/structures on the relay, Fenris Creations footer, Links battle reports.

## Then: task-and-tweak phase (0.17.x)
**Model check first: Sonnet, effort Medium (Low for tiny text tweaks). Opus High for anything touching the relay, login, route maths or the intel server.**
Done: v0.17.3 Fleet up / Stand down with the fleet report (relay 0.17.3); v0.17.4 fleet kill rule, zKill fallback, saved reports (relay 0.17.4).
Next agreed (Sonnet chat): research existing battle report tools, then a mock-up of a separate report.html (no map; visual fight, ships, timeline, replay). Later: a zKill-based report page for any fight.
Parked items to settle there (PARKING-LOT.md):
- **Revisit after-action / battle reports** (user ideas 15 Dec): separate report page; more pilots + blues option; FC "Fleet up / Stand down" tracking that builds the report; sign-in-only link (no map) for numbers, alts and ships flown; fleet composition without d-scan (FC fleet read or room ship reports). Black Ops first; keep the Ops panel uncluttered.
- Room and role assignment UX on phone; other characters' portraits (options: header avatars, FC "Pilots" chip); default region / centre on login.
- First: run TEST-CHECKLIST.md in the game and fix what fails.

## Later: version 2 (next generation, still 0.x)
See the Claude doc "NØRTH-BLACK-OPS: lessons and a version 2 proposal": server-first collector with 30-day history, full op planner, ratter profiles, group stats, push notifications, phone-first redesign.

## Model and effort guide (recommendation, 14 Dec 2026)
**Model check (Gate 0, before every milestone, section or batch of fixes):** Claude states the recommended model and effort from the table below and the one it is running on, then asks the user to confirm or switch. No work starts until the user confirms. Claude cannot switch model or effort itself.
Claude cannot switch its own model or effort: you pick them in the model menu when you start (or continue) a chat. Your plan may not offer every model.

| Work | Model | Effort | Why |
| --- | --- | --- | --- |
| M15 Routing extras | Opus | High | Route maths (Ansiblex hops in the planners) and new EVE permissions touch many modules |
| M16 Hardening: security review of relay and access control | Opus | High | Mistakes here leak pilots' locations |
| M16 Hardening: README, CHANGELOG, privacy page text, checklist | Sonnet | Medium | Writing and tidying, low risk |
| M17 Ops | Opus | High | Relay changes, Discord, phone app, several features at once |
| Task-and-tweak fixes (one bug, one screen) | Sonnet | Medium | Small, well-tested changes |
| Tiny text or colour tweaks, database checks, hand-off notes | Sonnet | Low | Quick and cheap; Haiku is not advised: the code base is large and the tests must stay green |

Rule of thumb: anything touching the relay, login or route maths → Opus. One screen or one bug → Sonnet. If a Sonnet chat gets stuck twice on the same thing, move that item to Opus.
