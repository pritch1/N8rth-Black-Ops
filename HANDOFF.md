# NØRTH-BLACK-OPS: hand-off after M5 (v0.5.0)

Date: 13 Dec 2026. Use this file plus the project brief to start the next milestone in a new chat.

## 1. Where things stand
| Milestone | Version | Status |
|---|---|---|
| M1 Map core | 0.1.0 | Signed off (not deployed) |
| M2 Jump range | 0.2.0 | Signed off |
| M3 EVE login, live location | 0.3.0 | Approved (not deployed) |
| M4 Fuel and ISK | 0.4.0 | Signed off 13 Dec 2026 |
| M5 Target and staging finder | 0.5.0 | Signed off 13 Dec 2026 |
| **M6 UI shell: tabs, tools bar, HUD** | 0.6.0 | **Not started. Next.** |

- Live: nothing deployed yet. Hosting plan: GitHub Pages (repo `pritch1/N8rth-Black-Ops-Calude`, page `https://pritch1.github.io/N8rth-Black-Ops-Calude/`). No deploy zips until the user asks.
- EVE app: registered. Client ID `b4d97134ac434742ae9beb799a91fdcf` (public, PKCE, no secret). It is in `data/config.json`.
- Callback address registered on the EVE app must equal the page address exactly, including the final `/`.
- Client Secret: an old secret was shown in an earlier screenshot. The user should regenerate it. The page never uses a secret (a test checks for this).
- Admin (Advanced box): `pritch1`, set in `data/config.json` (`admins`). Escape hatch: add `?setup` to the page address on that browser.
- Repo status: the GitHub repo exists and is empty. Pushing needs the user's GitHub account linked to Claude, after which v0.5.0 is pushed from the prepared commit (see section 4).

## 2. User decisions so far (do not re-ask)
- Brief Part 13: hosting GitHub Pages first, Netlify later. Relay host undecided (decide at M12). New EVE app (done). Activity tab name PULSE. First allow list: pritch1 / The northerners. Blues and harbours at M9. No extra jump hulls.
- Working style: short chat, files not pastes, plain-language steps (max 5, exact button names), no code in chat, questions only at gates, batched, with tappable options.
- Stage-gate: one milestone per chat. Standard gate reply = what came out / files / what to check live / one decision. Sign-off word: `SIGN-OFF Mx` or `FIX <what>` (becomes 0.M.1).
- Preview first (HTML + JPEG screenshots). Deploy zip only when asked.

## 3. Files the next chat needs
1. **Project brief** `NORTH-BLACK-OPS-project-brief.txt` (in the Claude Project). Sections that matter: Part 4 (gates), Part 6 (architecture), Part 7 (roadmap, M6 scope), Part 8 (access control, for later), Part 10 (mechanics), Part 14 (sign-off template).
2. **This hand-off** (`HANDOFF.md` in the repo, and the project doc `NORTH-BLACK-OPS-handoff-M5.md`).
3. **Source code**: the GitHub repo `pritch1/N8rth-Black-Ops-Calude` (after the push). Fallback: the sandbox folder `/home/claude/NORTH-BLACK-OPS` if it still exists. It may not, so do not rely on it.
4. **The M6 starter prompt**: project doc `NORTH-BLACK-OPS-M6-starter-prompt.md`.

## 4. Getting the code into a new chat
- Preferred: the repo is pushed. The new chat calls `add_repo` (read access) for `pritch1/N8rth-Black-Ops-Calude`, then `git clone`.
- Not pushed yet: the user links GitHub at claude.ai → Settings → Connectors (GitHub), then the commit is pushed with `git push -u origin main`. Commit message: "NØRTH-BLACK-OPS v0.5.0: M1-M5".
- If no GitHub access at all: ask the user to upload the repo folder contents to GitHub (Add file → Upload files) or attach the source as a file.

## 5. Repo layout
```
index.html            built page (GitHub Pages serves this at the root)
VERSION               0.5.0 (build.py refuses to build if CHANGELOG top line differs)
CHANGELOG.md          one line per version, newest first (shown in the page)
README.md             short; full README at M16
HANDOFF.md            this file
data/config.json      {clientId, esiDate, admins}
data/universe.json    5,432 systems, gates, regions (built by tools/mkdata.py)
src/template.html     page skeleton with placeholders
src/core.css          all styles
src/fonts/            Germania One subset + OFL licence
src/core.js           data, colours, ship classes, RG state, helpers
src/map.js            canvas: draw(), FX layer, camera, pointer input
src/range.js          jump range maths, Range panel, origin
src/fuel.js           fuel per jump, isotope prices (ESI), Fuel and ISK box (M4)
src/target.js         target, midpoint, staging list, multi-hop path (M5)
src/login.js          EVE SSO (PKCE), token handling, location polling (M3)
src/me.js             my-location pin, edge arrow, account popover (M3)
src/ui.js             system card, search, Esc handling, version history
src/main.js           boot order and the test hook window.__nbo
tools/build.py        builds index.html; JS order: core, map, range, fuel, target, login, me, ui, main
tools/harness.js      Playwright harness: local server, blocks outside requests, mocks
tools/test_M1..M5.js  one test script per milestone
tools/mock_logo.png   test logo
```
Build: `python3 -I tools/build.py` (writes `dist/index.html`). Test: `node tools/test_M5.js`. Playwright and Chromium are preinstalled in the sandbox. Do not run `playwright install`.

## 6. Test status at hand-off
- M1 34/34, M2 32/32, M3 103/103, M4 74/74, M5 79/79 (all with mocked EVE/ESI, no real game).
- M3 test server blanks the Client ID so the no-ID cases stay meaningful. The real page is checked in the "Build" section.
- Keep all five passing after every change. Run them all at each gate.

## 7. Module state (for the next chat)
- `RG`: origin, ship class, JDC, range, hide-out, pick mode, in-range list.
- `TG`: target index, sort mode, staging rows, pick mode, last result (`TG.res`).
- `FU`: JFC, JF skill, isotope, price (ESI and manual), fuel per ly per ship.
- `LG`: login state, location, follow flag, polling state, admin flag (`LG.verified`).
- `M`: camera and projection (`M.mode` 2d/3d), hover and marker.
- localStorage keys in use: `nbo.sso`, `nbo.auth`, `nbo.follow`, `nbo.pkce`, `nbo.setup`, `nbo.fuel`. Wrap every access in try/catch. Nothing else is stored yet.
- Canvas layers: `cBg` (background), `cMain` (systems, gates, range), `cFx` (animated: hover ring, origin, target, pulses, my location). Only `cFx` animates.
- Panels: the Range panel (`#rangePanel`) includes the Target box and the Fuel and ISK box. Moving these into a BLOPS tab is M6 work.

## 8. Must verify live (carried forward; not tested against the real game or hosting)
- Real SSO login and return on the hosted address, and the token call (no CORS problem expected).
- ESI location with the `compatibility_date` and `user_agent` query parameters. A fallback to `/latest/` exists if the first form is refused.
- ESI markets price route, and whether the page is allowed to read it.
- Titan fuel per ly (3000) is an assumption, shown with a warning.
- Fuel rounding up to whole units is an assumption.
- Jump Fuel Conservation applies to conduits: an assumption for M7.
- Catch orientation on the 2D map (flagged since M1).
- Route and staging numbers against Dotlan's jump planner for a few pairs.
- Known cosmetic issues: the portrait pin can overlap a system label; Pochven and other in-game jump blocks are not modelled.

## 9. M6: UI shell (next milestone, v0.6.0). Scope from brief Part 7
- Top-level tabs: BLOPS | HUNTERS | PULSE. HUNTERS and PULSE are empty placeholders until M12 and M13.
- BLOPS sub-tabs: Range | Route | Fleet | Timers | Intel. Move the existing Range panel (and the Target box) into Range. Route, Fleet, Timers and Intel are placeholders until their milestones. Decide at G1 where Target and staging sit (Route is the likely home).
- Map tools bar: Me (locate) | 2D/3D | Layers | Kills | System | Links | Pin | Settings. Kills, System, Links, Pin and Settings are shells at M6. Their content comes later (M11 and others). Do not present shells as features.
- Each tool has a mode, changeable by clicking its small mode badge: TOGGLE (click again to close), STAY (open until its X), ONCE (closes on the next map click or Esc).
- Layers popover (toggles). Build only the layers that exist now: gates, labels, range glow, region names. Others are listed as "later" or left out. Decide at G1.
- HUD chip: current system, security, kills, jumps. Clicking it opens the System panel (basic at M6: name, region, security, and the existing data).
- Pins: pinned systems appear as removable chips (click = centre, X = remove) and as stars on the map.
- Right-click menu: Inspect, Pin/Unpin, Set origin, Set target, Centre. (Mark hunter comes later.) Currently `contextmenu` is prevented on the stage, so this changes map.js.
- Toast messages for actions (the existing `flash` helper).
- Acceptance (brief):
  - each tool demonstrably behaves as toggle, stay or once
  - mode choices survive a reload
  - layers persist; nothing breaks if localStorage is blocked
- Must verify live: none listed in the brief for M6.
- Parking lot items (do not build): Discord notifications, Cloudflare relay port, per-region background tints, save/share link, corp themes.

## 10. Hand-off template (use the same shape each time)
1. Status table (section 1).
2. Decisions so far (section 2).
3. Files for the next chat, with the starter prompt file (section 3).
4. How to get the code (section 4).
5. Repo layout and test status (sections 5 and 6).
6. Module state and must-verify list (sections 7 and 8).
7. Scope of the next milestone, from the brief (section 9).
