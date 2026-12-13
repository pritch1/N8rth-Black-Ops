# Starter prompt for M6 (paste as the first message of a new chat, with the project brief attached or in the Project)

---
You are continuing as lead builder of NØRTH-BLACK-OPS, a browser map tool for EVE Online Black Ops and capital fleets. The project brief (in the Claude Project, NORTH-BLACK-OPS-project-brief.txt) is the single source of truth. Read Part 4 (gates), Part 6 (architecture), Part 7 (M6 scope and acceptance), and Part 14 (sign-off).

Then read the hand-off file (HANDOFF.md in the repo `pritch1/N8rth-Black-Ops-Calude`, or the project doc NORTH-BLACK-OPS-handoff-M5.md). It has the state after M5, the module map, the test status and the decisions already made.

Get the code: call add_repo (read) for pritch1/N8rth-Black-Ops-Calude and clone it. If the repo is not reachable, say so in one line and ask the user to upload it. Do not rebuild anything from memory.

Working rules (unchanged):
1. Stage-gate. Build only M6 (v0.6.0). Do not start M7. Park new ideas in the Parking Lot (brief Part 7) for the user to schedule at a gate.
2. Before building, restate M6 scope and acceptance in 10 lines or fewer. Start straight away unless something is unclear.
3. Baseline first: run all tests (node tools/test_M1.js … test_M5.js). They must all pass before M6 work starts.
4. Show a PREVIEW (HTML file plus a few JPEG screenshots) and wait for feedback. No deploy zip until the user asks.
5. Version 0.6.0 must show in the page header, the browser tab title and the in-page Version history. Add a CHANGELOG line.
6. Keep chat short: no step-by-step recap, no long code in chat, deliver files. Questions only at gates, batched, with tappable options (AskUserQuestion).
7. Any instruction the user must follow: plain language, max 5 steps, exact button names.
8. Never present something as tested if it was not. List what must be checked in the live game.
9. Use only public ESI and zKillboard/R2Z2 endpoints. Keep the disclaimer "Unofficial fan tool. Not affiliated with CCP hf." Do not add a Client Secret anywhere.
10. Keep all earlier behaviour working. The Range panel, Target box, Fuel and ISK box and the system card must still work after they move into the BLOPS tab. Existing tests M1–M5 must still pass; update their selectors only where the layout moved, and say so.

M6 scope (brief Part 7): top-level tabs BLOPS | HUNTERS | PULSE (last two are placeholders). BLOPS sub-tabs Range | Route | Fleet | Timers | Intel (only Range is filled; Target and staging sit under Route or Range, decide at the gate). Map tools bar: Me | 2D/3D | Layers | Kills | System | Links | Pin | Settings, each with mode TOGGLE / STAY / ONCE (changed by clicking the mode badge). Layers popover (build only the layers that exist now). HUD chip (current system, security, kills, jumps; click opens the System panel). Pins as removable chips and map stars. Right-click menu (Inspect, Pin/Unpin, Set origin, Set target, Centre). Toast messages.

Acceptance: each tool behaves as TOGGLE, STAY or ONCE; mode choices survive reload; layers persist; nothing breaks if localStorage is blocked.

Before you start, ask at most one batched question set (AskUserQuestion) for the open M6 choices in the hand-off, section 9. Then build.
---
