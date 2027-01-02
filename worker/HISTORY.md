# The intel server, version by version

Designed for the Cloudflare FREE plan: 5M D1 rows read/day, 100k rows written/day, 10 ms CPU per run.
Budget (approx.): writes ~4.5k/day, reads ~40k/day from cron + 1 row per API call (cached 30 s per isolate).
The old tables (killmails, archive_queue, esi_snapshots) are left untouched and are never queried.
- 0.16.0 (M16): the collector counts its own D1 rows read/written per UTC day ("usage:YYYY-MM-DD", one upsert per run) and the
summary shows them for the page's server status panel; report token compared in constant time; 500s no longer echo errors.
- 0.17.1 (M17 battle reports): every kill where OUR alliance (the alliance of corporation TRACK_CORP, looked up at EVE every hour) is
killer or victim is kept IN FULL (all attackers) for 90 days in table our_kill. /api/v1/ours lists them (for the page's "Our fights"),
/api/v1/ours/full returns the full kills of a window (battle report + replay). Public killmail data only.
- 0.17.6 (O-11): CORPORATION ONLY. Every read needs the EVE login of a pilot in MEMBER_CORPS (default TRACK_CORP), except /health,
/api/v1/reports (its own token) and /api/v1/ours/full, which battle report links use: those stay open to anyone with the link and
show public killmails only. 401 login = no valid login, 403 not_corp = another corporation. The login is checked here with CCP's
keys and is never stored. The corporation is asked again every 30 minutes and for every renewed login.
- 0.17.7: watches the feed for pilots the relay lists (private binding ROOMS to its class Room); see watchIds(). Nothing about them is kept here.
- 0.17.8: also sends the killmail number and, for kills with at most 60 attackers, who else was on it.
- 0.17.6 (O-2, S11): windows not in memory are limited per address (20 in 10 min), per server copy (30 in 10 min, 90 an hour) and by
the rows they really read (150,000 an hour), so nobody can use up the day's database allowance.
- 0.17.9: the page that may read is a setting (PAGE_URL), for the test copy.
- 0.17.10: who may read is in ../server/access.js, one table for both servers.
- 0.17.11: the one file is now one file per job. Same behaviour.
- 0.17.12: the shared role table changed (private rooms are gone).
- 0.17.13: logins work again on Cloudflare; the fault of 0.17.11 and 0.17.12 is told in ../relay/HISTORY.md under 0.17.26.
- 0.17.14: faults are written to Cloudflare's log (the error only, never a request or a login).
- 0.17.15: /api/v1/ours/classes, the campaign counters of the build page (kills and losses per ship type, 7, 30 and 90 days).
- 0.17.16: /api/v1/voice/<key>, the report read aloud: recordings made elsewhere, kept 200 days in Workers KV (binding VOICE; without it: no
recordings). Open to anyone with the report, like /ours/full; putting one in needs a pass that lives for a day at most.
- 0.17.17: the campaign counters by day (/ours/classes?from=&to=, whole days since 1970; a day older than the 90 days of kills keeps its numbers for 400
  days), and /ours/kills, the kills behind one counter, put together by D1 as text. Rows of /ours end with the ship lost.
- 0.17.18: answers northblackops.com, and for now the address of before.
- 0.17.20: /api/v1/reports (camps sent by script, never used by the page) and its secret INTEL_REPORT_TOKEN are gone. Lives at intel.northblackops.com.
  Limits per address count an IPv6 block (/64) as one. Pilots' notes for a story go after 30 days, and a full list still takes a pilot's first note.
- 0.17.21: of pods also the dearest one; /ours/kills?by=isk starts with the dearest.
- 0.17.22: the kill feed keeps up when somebody uploads weeks of old killmails at once (27 and 28 Dec 2026: over 1,000, the feed stood still for two hours).
  A pile (10 in a row over a day old, and those 33, 67 and 100 further on too) is stepped over and written down in "r2z2_backlog"; it is read between 01:00 and
  06:00 EVE time, after the live kills, into the minutes the kills happened. A new kill in the middle of a pile waits until then as well.
  At most 30 reads a run, 150 ms apart (zKillboard: 15 a second for one address, 403 or 429 above it). Told to slow down: what was read is kept, then
  a pause of 3 minutes, doubled up to 15 while nothing can be read, or what Retry-After asks. A run stops after 40 seconds, so two never overlap.
  Kills over a day old go into the minute they happened, by day too (before: the minute they were read).
- 0.17.23: our corporation's kills are kept for good (the rest of the alliance's 90 days, as before), also while it is in no alliance. Kills from before the ones
  we have are NOT fetched (owner, 28 Dec 2026). The counters of 7, 30 and 90 days leave older kills out; a campaign's list goes back 500 days for our corporation.
  /ours/full answers for any time; for a window older than 90 days "alliance" is the one our corporation was in then. Of a fight with over 500 attackers ours are kept first.
- 0.17.24: /api/v1/holes, the open Thera and Turnur holes, for pilots of the corporation. EVE-Scout's public list is read when a map asks and ours is 5 minutes old
  (no timer, so the test copy has it too), kept as one row "holes". Cannot be read: the last list stays, with its time.
- 0.17.25: for the ROAM view of the map. /api/v1/capitals (Hunters, FCs and Admins; the room that keeps the roles is asked through ROOMS): pilots, and EVE's own capitals, who
  killed somebody with a capital ship, in gangs of up to 15, without our own; one row of text a day in the new table cap_day, 90 days. Schema 4 adds only that table.
  /api/v1/recent: every kill of the last 70 minutes. /api/v1/hours: EVE's numbers of this hour and the last; with ?sys= the last 48 of one system.
- 0.17.26: /api/v1/battles for the map: every battle of the last 48 hours in New Eden, put together from the kills as they come in (battles.js). Two rows of collector_state, no new table.
- 0.17.27: every kill in kill_min now carries its hash (15th value), and /api/v1/battle gives the numbers and hashes of the kills of a fight, so that a report of a fight without us
  does not depend on zKillboard. Open without a login, as /ours/full is: the same is on zKillboard for everybody.
- 0.17.28: smartbombs (bombs.js): who killed with them, where the victim died and what lies nearest (a gate), two days, one row of collector_state. /api/v1/bombs, for every pilot of ours.
