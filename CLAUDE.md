# NØRTH-BLACK-OPS: rules for anyone (or any Claude) working on this code

An intel map and battle report tool for EVE Online, Black Ops first. Corporation only today (The Northerners, 98335809); the Alliance later, with limited roles.
**This repository is public.** Never commit secrets, private notes, target data, or anyone's email address.

## Before you start
1. `git fetch` and read `CHANGELOG.md` (top lines) and `ROADMAP.md`. Several chats may push here: work from the newest `main`.
2. Work on a branch. Never commit to `main` (it is protected).
3. If you have the owner's Claude project, its START-HERE doc wins over this file where they differ.

## Rules of work
- The owner is not a developer: short, plain replies; files instead of pasted text; at most 5 steps, with exact button names.
- Never call untested things tested. Tests use pretend EVE data. Only the owner can try a real EVE login.
- **Going live** means merging to `main` or updating a live server. Both need the owner's yes each time. Waiting for it does not stop work: build the next step on top.
- Passwords, keys and secrets are typed by the owner, never by Claude, and never into a chat.
- Black Ops tool first, not a generic tool. Versions stay `0.x`.
- During the tidy, a change must not alter what pilots see.

## Parts
| Part | Source | Runs on |
|---|---|---|
| Map page | `src/*.js`, `src/core.css`, `src/template.html` | GitHub Pages, `index.html` |
| Report page | `src/report.html` | GitHub Pages, `report.html` |
| Build-a-report page | `src/build.html` | GitHub Pages, `build.html` |
| Relay (rooms, roles, fleet, cards, links, locator) | `relay/` | Cloudflare Worker `north-black-ops-relay`, one Durable Object class `Room` |
| Intel server (kills, collector) | `worker/` | Cloudflare Worker `north-black-ops-intel`, D1 `nbo-intelligence` |
| Who may do what (both servers) | `server/access.js` | the one role table; `server/test_access.mjs` tries every role against both servers |
| Phone app files | `pwa/` | copied to the site root by the build |
| Test copy (own page address, servers, database, EVE app) | `testcopy/` | see `testcopy/README.md` |

Map scripts are joined in the order of the `JS` list in `tools/build.py`. They share one scope: a name defined in one file is visible in all of them.
`index.html`, `report.html`, `build.html`, `sw.js`, the icons and the manifest in the root are **built files**. Never edit them.

Servers: `relay/index.js` and `worker/index.js` only say what Cloudflare may call; the other files there hold one job each (first line of each file says which). A room is one class put together from parts: `room.js` lists them. `server/` is used by both: `access.js` (who may do what), `eve.js` (checks the EVE login). `HISTORY.md` in each folder tells why things are as they are.

Special stores in the relay (Durable Object names; no room can have such a name): `__shared` bridges, structures, who opened the page; `__feedback` pilot notes; `__cards` Discord cards; `__links` private report links; `__reports` saved reports; `__locator` locator data. Room `n8rth` holds the site-wide roles.

## Build and test
```
python3 -I tools/build.py && cp dist/index.html index.html
export NODE_PATH="$(npm root -g)"        # needs: npm i -g playwright, npx playwright install chromium
node tools/run_tests.js                  # everything, several at a time
node tools/run_tests.js M12 M17o relay   # only these
```
- `VERSION` and the top line of `CHANGELOG.md` must match (`version | date | text`). Raise it for anything that changes a built page.
- Small change: run the tests that touch it. Before a pull request: run everything.
- Tests must never reach a real server; the harness blocks that. Pages expose `window.__nbo` for tests: keep it working.
- A test that fails now and then is a bug in the test. Fix it; do not add a retry.

## Pull request and release
1. Push the branch, open a pull request to `main` (`gh api repos/pritch1/N8rth-Black-Ops/pulls`; `gh pr` may not work). The check `test` must be green.
2. Tell the owner what changes for pilots. Merge only on the owner's yes.
3. GitHub Pages publishes `main` within a few minutes. Ask the owner to read the version at the top of the page.

## Server deploy (after the owner's yes)
1. Server first, page second. New server code must work with the page that is live, and with one open since before the deploy.
2. Through the Cloudflare API: GET `/accounts/{id}/workers/scripts/{name}/content/v2` and check that the live files' SHA-256 are the last ones deployed (START-HERE has them). If not, stop: someone else deployed.
3. PUT the new code with the same bindings, plus `keep_bindings: ["secret_text"]`, or the secrets are lost. No migrations unless a new class was added.
4. Check `/health` shows the new version, then record version, hash and undo version.
- The free plan's daily limits (100,000 requests; 5M rows read, 100,000 written) are shared by the whole Cloudflare account.
- A server is several files: upload every `.js` in its folder plus the two in `server/`, with their paths as module names (`relay/index.js`, `server/access.js` ...) and `main_module` = its `index.js`. `python3 -I tools/pack_server.py relay` prints the list with hashes. When a file in `server/` changes, deploy both.
- `wrangler.toml` files are a record of the live settings, not what deploys them.

## Things EVE taught us
- Cloudflare puts an idle Durable Object to sleep after 10 s and its memory is lost. Rooms keep themselves awake (`KEEP_MS`).
- EVE blocks a server that makes too many failed requests. Check IDs before asking, and count limits before the request.
- EVE's corporation list can lag up to an hour. Fleet members can be read by the fleet boss only.
- No EVE permission shows another pilot's ship or place: that comes from killmails, or from their own login.
- zKillboard: about one request a second.
