# The test copy

A second NØRTH-BLACK-OPS with its own servers, database and EVE app. Nothing done there touches the live tool.

| Part | Name | Notes |
|---|---|---|
| Page | `north-black-ops-dev` (`page.js`) | https://north-black-ops-dev.northblackops.workers.dev/ serves the built files of the `dev` branch and swaps in the test servers. Variables `BRANCH`, `CLIENT_ID` |
| Relay | `north-black-ops-relay-test` | same code as `relay/index.js`; variables `PAGE_URL`, `INTEL_URL`, `CLIENT_IDS`, `CREATORS`, `MEMBER_CORPS`, `SHARED_ADMINS`; secret `FLEETKEY_SECRET` (typed by the owner) |
| Intel server | `north-black-ops-intel-test` | same code as `worker/index.js`; variables `PAGE_URL`, `CLIENT_IDS`; database `nbo-intelligence-test` |

- **No timer on the test intel server**, normally: the free daily limits are shared with the live one. ON since 31 Dec 2026, 23:40, on the owner's yes, only while he tests the ROAM view; switch it off afterwards (an empty list of schedules on `north-black-ops-intel-test`), at once if the live server gets more 429 answers from zKillboard. Without it, its kills are a copy (public killmails), so new kills do not appear there and "last hour" lists go quiet. `python3 -I tools/fill_roam.py` prints the script that copies the last hours again, with EVE's hourly numbers and the capital pilots (first used 30 Dec 2026).
- To show a branch there, move `dev` to it: `git push origin <branch>:dev`.
- The page is marked TEST COPY in red at the top.
- Logins of the live EVE app are refused by the test servers, and the other way round.
