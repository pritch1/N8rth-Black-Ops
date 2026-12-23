# NØRTH-BLACK-OPS (alpha)

A browser intel map for EVE Online, built for Black Ops and capital fleets: jump range, safe routes, jump fatigue, threat intel, and private hunter and trouble-maker positions.

Unofficial fan tool. Not affiliated with or endorsed by Fenris Creations (formerly CCP Games). EVE Online and its logos belong to Fenris Creations.

**Live page:** https://pritch1.github.io/N8rth-Black-Ops/ (the version is at the top of the page; click it for the history).

It is one HTML file (`index.html`). The map works on its own; login and the two small servers add the rest.

---

## What it does

| Where | What you get |
| --- | --- |
| Map | 2D schematic or true space, search, security colours, pinned systems, right-click (long-press) menu |
| BLOPS › Range | Jump range by ship class and skill, fuel and ISK |
| BLOPS › Route | Target and staging finder, safe jump route, gate route with warnings, Ansiblex bridges |
| BLOPS › Fleet | Bridge and conduit fuel from a pasted d-scan or your fleet |
| BLOPS › Timers | Blue and red timers, alert under 10 minutes |
| BLOPS › Intel | Intel chat feed, camps and gangs, markers, harbours, blues, avoid list |
| BLOPS › Ops | Shared op target and route, Fleet up / Stand down with a fleet report, ready check, Discord alerts, watchlist, Local / d-scan reader, our fights with one-click battle reports and replay, after-action summary, phone app |
| HUNTERS | Private rooms: live hunters, fleet pilots (FC/Admin only) and trouble makers, distances, alerts, join links |
| PULSE | Activity patterns, ratting, camps, bubble-camp planner (estimates, never certain) |
| Tools bar | Kills, System, Links, Pins, Settings (with server status) |

---

## Using it (pilots)

1. Open the live page and press **Log in with EVE**.
2. For HUNTERS: open the join link your FC or Admin posted (or open the **HUNTERS** tab, type the **Room name** and **Room key**, press **Join**). A link asks first: press **Join and share**. Pilots not on the room's allow list wait until an FC or Admin presses **Approve**.
3. Sharing is now **ON**. Press **Share my location** to switch it **OFF**.
4. **Switch to OFF (or log out) before you close the page.** Closing the page alone leaves your last position in the room.

### Phone app

- **iPhone / iPad (Safari):** open the live page, press **Share**, then **Add to Home Screen**.
- **Android (Chrome):** open the live page, press **⋮**, then **Install app** (or **Install app** in BLOPS › Ops).
- The map then opens offline. Kills, the room and EVE need a connection. There are no lock-screen notifications.

### EVE permissions

Each extra permission must be ticked on the EVE app first. Then tick it in the login box and log in again.

| Permission | Scope | Used for |
| --- | --- | --- |
| Location (always) | `esi-location.read_location.v1` | your system on the map |
| Jump fatigue | `esi-characters.read_fatigue.v1` | blue timer, route timing |
| Killmails | `esi-killmails.read_killmails.v1` | My stats |
| Ship type | `esi-location.read_ship_type.v1` | ship class follows your ship; shown to your room |
| Waypoints | `esi-ui.write_waypoint.v1` | set autopilot destination |
| Fleet | `esi-fleets.read_fleet.v1` | read your fleet (EVE may allow the fleet boss only) |
| Notifications | `esi-characters.read_notifications.v1` | only for some roles, in a login of its own |
| Structures | `esi-search.search_structures.v1`, `esi-universe.read_structures.v1` | Ansiblex import (experimental) |

### Rooms (Admins)

- **Create room:** type a new name (3–40 letters, digits or `-`) and a key (8–100 characters). Only allowed corporations can create one; your FCs and Admins run it, as in every room.
- **Corporation only:** the relay and the intel server answer pilots of `MEMBER_CORPS` only, whatever a room's allow rules say. The corporation is checked again every 30 minutes and at each login renewal (EVE itself can lag up to an hour). Battle report links stay open to anyone. In `worker/feed.js` the same corporation is `TRACK_CORP` (or set the `MEMBER_CORPS` variable), and in `worker/lock.js` `CLIENT_IDS` is your EVE app.
- **Allow rules:** by pilot, corporation or alliance, among those pilots. Share the key privately.
- **Roles:** **Settings › Users and roles** (FC and above). One set of roles for the whole site. FCs give **Hunter** and **Approved to see hunters**; Admins also give **Admin** and **FC**. Nobody can choose Hunter, and each extra character needs its own. The page Admin (`SHARED_ADMINS`) is the owner and cannot be changed by others.
- **Rotate key** if it leaks: everyone must use the new one.
- 10 wrong keys from one pilot in 15 minutes lock that pilot out for 15 minutes.
- **Shared op (FC/Admin):** set a target in Route, then **BLOPS › Ops › Share my target and route**.
- **Corp bridges and structures:** the page Admin's Ansiblex bridges and pinned Keepstars/Fortizars are saved on the relay and shown to every logged-in pilot of the corporation (relay settings `MEMBER_CORPS`, `SHARED_ADMINS`).
- **Fleet up / Stand down (FC/Admin):** **BLOPS › Ops › Fleet up** when the fleet forms; the room records who reports, their ship types and the fleet's systems. **Stand down** opens the fleet report (fleet by ship type, Black Ops first, pilots and ships, and the kills: a fleet pilot on the killmail during their time in the fleet, or our kills in the fleet's systems, 30 seconds either side; zKillboard is used when our intel server cannot be read, or with **Check zKillboard too**). Pilots need the Ship type permission for their ship to show.
- **Saved reports (FC/Admin):** **Save report** in the battle report window keeps it on the relay for 90 days with its own link (`?rep=…`). Anyone with the link can open it, pilot names and ships included. 20 saves per room per day.
- **Battle reports:** the intel server records every kill by or against our alliance (the alliance of corporation `TRACK_CORP` in `worker/feed.js`) for 90 days. **BLOPS › Ops › Our fights**, then press a fight.
- **Report links:** a report opens as `report.html?r=<code>`. The relay keeps what the code stands for (times, systems, pilots) for 90 days, so the address does not show it. Anyone with the link can open the report. Old long links still work. If the relay cannot make a code, nothing is copied.
- **Discord (Admin):** in Discord, open **Server Settings › Integrations › Webhooks**, create one and press **Copy Webhook URL**. Paste it in **BLOPS › Ops › Discord alerts**, press **Save**, then **Send test message**. FC and Admin pages post the alerts; the relay allows 12 an hour.

---

## Install your own copy (hosting)

You need a GitHub account. The map works with this part alone.

1. On GitHub, press **Fork** on this repository.
2. In your fork open **Settings › Pages**.
3. Under **Branch** choose `main` and `/ (root)`, press **Save**.
4. After a minute, open the address GitHub shows.

A forked copy still uses the original EVE app and servers, which only accept the original web address. To run your own, do the next two sections.

A double-clicked `index.html` shows the map, but EVE login needs an `https://` address (or `http://localhost`).

## Login setup (your own EVE app)

1. At https://developers.eveonline.com create an application with **Authentication & API Access**.
2. Set **Callback URL** to your page address exactly, including the final `/`.
3. Add the scopes in the table above.
4. Put the **Client ID** in `data/config.json` (`clientId`). The secret is never used: do not copy it anywhere.
5. Set `admins` in `data/config.json` to your character ID, then rebuild (below).

"Redirect URL does not match" means step 2 does not match the page address.

## Server setup (optional, Cloudflare free plan)

Skip both and the page still works: the kill feed falls back to zKillboard and HUNTERS has Demo mode only. Clear `intelUrl` and `relayUrl` in `data/config.json` in that case.

In both `wrangler.toml` files, add `PAGE_URL` under `[vars]` with your page's full address (for example `https://yourname.github.io/your-repo/`), and in the relay's also `INTEL_URL` (your intel server's address).

### HUNTERS relay (`relay/`)

1. In `relay/wrangler.toml` set `MEMBER_CORPS` (corporation IDs that may use the tool at all; pilots of any other corporation are refused), `CREATORS` (corporation, alliance or character IDs that may create rooms) and `CLIENT_IDS` (your Client ID).
2. Run `npx wrangler deploy` in `relay/`.
3. Put the address it prints in `data/config.json` (`relayUrl`).

### Intel server (`worker/`)

1. Run `npx wrangler d1 create nbo-intelligence` and put the database ID in `worker/wrangler.toml`.
2. Create the one table the server cannot create itself:
   `npx wrangler d1 execute nbo-intelligence --remote --command "CREATE TABLE IF NOT EXISTS collector_state (key TEXT PRIMARY KEY, value TEXT, updated_at INTEGER)"`
3. Run `npx wrangler deploy` in `worker/`.
4. Put the address in `data/config.json` (`intelUrl`).

`INTEL_REPORT_TOKEN` is an optional secret for posting reports by script. The page does not use it.

Free plan limits to watch: 100,000 requests a day (both servers together); 5,000,000 database rows read and 100,000 written a day. **Settings › Server status** shows them. The limits reset at 00:00 UTC.

These server steps describe the files in this repository; they have not been tried on a fresh Cloudflare account.

---

## Privacy

The full text is in the page (**Privacy** at the bottom). In short:

- Without a login, nothing about you is sent.
- Your location is shared only inside a HUNTERS room you joined, and is **ON** there until you switch it **OFF**.
- **FC and Admin** see everyone sharing, in every room.
- Your blue-timer end goes to the room only if you gave the Jump fatigue permission.
- Discord alerts are seen by everyone in that Discord channel.
- **HIDDEN** hides you from members and FCs. A room Admin can still see you; that is written to the audit trail, and you are not told on screen.
- The relay keeps locations in memory only. It stores room settings, member names and an audit trail (no locations). While a fleet is up it also stores the fleet record (pilot names, ship types, the list of systems the fleet passed through) until 24 hours after the fleet ends, and saved reports (kills, systems and, for a fleet report, pilot names and ship types; readable by anyone with the link) for 90 days.
- The relay receives your short-lived EVE login pass with each request, checks it and does not store it.
- Log out and "Leave the room on this browser" remove you and your extra characters at once. Closing the page does not.

---

## Known limits

- **Not yet checked in the live game:** fleet read, structure search and import, ship type following, Ansiblex rules, two-pilot room use, intel chat folder watching, Discord posts from the relay, blue timers shared by several pilots, Fleet up / Stand down with real pilots, phone app install on iPhone and Android. Use `TEST-CHECKLIST.md`.
- ESI kill and jump numbers are hourly. A quiet system is not proven safe.
- The page cannot type into EVE chat.
- The intel server's public addresses have no rate limit of their own, so heavy outside traffic could use up the daily allowance.

---

## Development

```
python3 -I tools/build.py            # builds dist/index.html from src/ + data/
cp dist/index.html index.html        # what GitHub Pages publishes
node tools/run_tests.js              # every test, several at a time (Playwright + Chromium)
```

- `src/` is the source; never edit `index.html` by hand.
- `VERSION` and the top line of `CHANGELOG.md` must match.
- GitHub Actions runs every test on each pull request and each push to `main`.
- Versions stay `0.x` (alpha). Plan: `ROADMAP.md`. Rules for working on the code: `CLAUDE.md`.

Map data: the public EVE static data export, via `cjkilman/eve-sde-dump`. Title font: Germania One (SIL Open Font License).
