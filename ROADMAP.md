# Roadmap

Stays `0.x` (alpha). History is in `CHANGELOG.md`.

## Now: the tidy (agreed 23 Dec 2026)
Tidy in place; the live tool keeps running. How the code is built changes, not what pilots see. Each step is a pull request that leaves a working tool.

| # | Step | Done when |
|---|---|---|
| 0 | Rules in the repo, stale notes removed | a new chat can start from the repo alone |
| 1 | Faster, steadier tests | full run clearly under 20 minutes, no known flaky test |
| 2 | Test copy with its own login and servers | the owner can log in there; live data untouched |
| 3 | Keep / drop list | agreed with the owner |
| 4 | One role table, enforced by both servers, a test per role; open security items | Alliance roles can be added by editing the table |
| 5 | Split the relay into files; tidy the intel server | same behaviour, all server tests pass |
| 6 | Split the report page into files | all report tests pass |
| 7 | Split the map so features stop sharing one set of names | all map tests pass |
| 8 | Voice readout, built fresh, on the test copy | the owner has heard it on a phone |

## After the tidy
1. Open to the Alliance with limited roles (who may enter, roles, privacy text).
2. Look and layout ideas from the two page audits.
3. New features, from the owner's to-do list.
