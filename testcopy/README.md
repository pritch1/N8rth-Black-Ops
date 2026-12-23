# The test copy

A second NØRTH-BLACK-OPS with its own servers, database and EVE app. Nothing done there touches the live tool.

| Part | Name | Notes |
|---|---|---|
| Page | `north-black-ops-dev` (`page.js`) | https://north-black-ops-dev.northblackops.workers.dev/ serves the built files of the `dev` branch and swaps in the test servers. Variables `BRANCH`, `CLIENT_ID` |
| Relay | `north-black-ops-relay-test` | same code as `relay/index.js`; variables `PAGE_URL`, `INTEL_URL`, `CLIENT_IDS`, `CREATORS`, `MEMBER_CORPS`, `SHARED_ADMINS`; secret `FLEETKEY_SECRET` (typed by the owner) |
| Intel server | `north-black-ops-intel-test` | same code as `worker/index.js`; variables `PAGE_URL`, `CLIENT_IDS`; database `nbo-intelligence-test` |

- **No timer on the test intel server**: the free daily limits are shared with the live one. Its kills are a copy made on 23 Dec 2026 (public killmails), so new kills do not appear there and "last hour" lists go quiet.
- To show a branch there, move `dev` to it: `git push origin <branch>:dev`.
- The page is marked TEST COPY in red at the top.
- Logins of the live EVE app are refused by the test servers, and the other way round.
