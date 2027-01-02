# The relay, version by version

What each part does and why. Newest rules win over older lines.

- Identity: the EVE SSO access token (JWT) is verified here with CCP's public keys (RS256). Tokens are never stored.
- Admission: room key (only its SHA-256 is stored) + verified EVE login + an enabled allow rule (character, corporation or alliance).
- The roster (who shares, role, system, ship, time) lives in the room's MEMORY only: never written to storage, gone on OFF or restart.
- Stored per room (Durable Object storage): key hash, allow rules, roles (Admin/FC), settings, audit trail. Never locations.
- Anything without a valid login + key gets the same 404. Only the tool's own web address may call it from a browser.
- 0.12.2: a pilot can be HIDDEN (still reporting, seen by nobody but themself; an Admin can switch on "see hidden pilots", which is
   written to the audit trail). Admins can assign (lock) a pilot's role.
- 0.15.2: Cloudflare hibernates an idle Durable Object after 10 s without requests and drops its memory, so pilots vanished
   between polls ("appears, then disappears"). A pending timer stops hibernation: every request re-arms a 90 s keep-awake timer.
   Locations still never touch storage; when nobody has called for 90 s the room may sleep and forget them, as before.
- 0.16.0 (M16 security review): 10 wrong room keys from one pilot in 15 minutes lock that pilot out of the room for 15 minutes
   (written to the audit trail once); room keys must be 8-100 characters on the server too; oversized bodies are refused before
   they are read.
- 0.17.0 (M17 Ops): a shared op (target + planned jump route) set by FC/Admin, stored with the room settings (expires after 24 h);
   each pilot's blue-timer end may travel with their report (memory only, like the location); an Admin can store a Discord webhook
   (kept only here, never sent back to any page) and FC/Admin pages can ask the room to post short alerts to it (rate-limited,
   no @mentions, no links).
- 0.17.2: one alliance-wide store (not a room): Ansiblex bridges and pinned structures set by the page Admin (SHARED_ADMINS: character
   names or IDs), readable by any logged-in pilot of the alliance (0.17.18: of MEMBER_CORPS only). No locations of pilots.
- 0.17.3: "Fleet up / Stand down" (FC/Admin). While a fleet is up (at most 12 h) the room records, with the room settings, the
   names of the pilots who report, the ship types they fly and the systems the fleet passed through (a list of systems, not who
   was where). 0.17.6: the FC's page also sends EVE's fleet member list (fleet boss only) as {id, ship} pairs ("ships"), which
  fills in the ship type of pilots ALREADY in the record whose own login has no Ship type permission; nobody is added that way.
  HIDDEN pilots are left out (and taken out if they switch to HIDDEN). Only FC/Admin can read the record; members see
   only that a fleet is up. The record is forgotten 24 h after the fleet ends, or at once when an FC/Admin forgets it.
- 0.17.4: saved battle reports. An FC/Admin can save a finished report (the kill IDs, hashes and values, the systems, and for a fleet
   report the fleet record: pilot names and ship types). It is kept 90 days in its own store ("__reports", not a room) under a random
   16-character ID, and ANYONE with the link can read it, without a login (the user chose this, 15 Dec 2026). At most 20 saves per room
   per day. No room name, room key or locations are kept with it.
- 0.17.5: a third role, FLEET (line pilots): only FC/Admin see them (and they see themselves). Join links: a pilot who has the room
   name and key but is not on the allow list is put on a waiting list (name, corporation, alliance, wanted role; no location) until an
   FC or Admin approves (adds a "char" allow rule) or denies (blocked 24 h); waiting entries go after 24 h. "Pilots using the tool":
   the alliance store ("__shared") notes each WOMP pilot who opens the page (name, corporation, alliance, first and last seen; pages
   check in every 10 minutes), forgotten after 7 days; only SHARED_ADMINS can read the list.
- 0.17.7: pilot feedback ("__feedback" store). POST /feedback with a short note (up to 1000 characters), the page and version; the
   EVE login is optional (with it, the character name is kept). Limits: 3 notes per 10 minutes and 20 per day from one address (kept
   only as a hash, in memory), 100 notes a day in all, at most 300 kept, each forgotten after 90 days. Only SHARED_ADMINS read (GET)
   or delete (POST ?del=<id>) them.
- 0.17.12: link cards for Discord. The report page's "Copy link" sends a few NUMBERS about a report (where it opens, the system IDs,
   start time, ISK destroyed and lost, ship counts, the kill of the night's ship type and value); no names, no text. The relay looks
   up the system and ship names at EVE, keeps the card 90 days in its own store ("__cards") and answers GET /b/<id> with a small
   page whose Open Graph tags Discord reads (headline, numbers, ship picture) and which sends a person on to the report. Anyone may
   make a card (the report itself is public); other web sites are refused; 20 per 10 minutes and 200 a day from one
   address (kept only as a hash, in memory), 3000 a day in all; the same numbers give the same card.
   The page may add the card's picture: a 1200x630 JPEG it draws itself (up to 350 KB), served at /b/<id>.jpg. Anything that is not
   such a JPEG is dropped (the card then shows the ship picture). At most 300 new pictures a day and 1500 kept (oldest dropped first).
   Anyone can add a picture (the user's choice "B for now", 17 Dec 2026); a security review is to follow.
- 0.17.8: the fleet boss's EVE fleet list places EVERY fleet member: a member with no live report of their own is added to the
   roster as FLEET (seen only by FC/Admin, marked "eve") with the system and ship EVE gives, and to the fleet record. A pilot who
   reports HIDDEN is never added; a pilot reporting live keeps their own entry. EVE entries go when the member leaves the fleet and
   are not listed 10 minutes after the last fleet read. Fleet requests may be up to 32 KB (300 members).
- 0.17.9: the server reads the EVE fleet itself. An FC/Admin may give the room a fleet-only EVE key (one extra EVE login that asks
   only for esi-fleets.read_fleet.v1; POST /r/<room>/fleetkey). The refresh token is kept ENCRYPTED (AES-GCM, key from the worker
   secret FLEETKEY_SECRET, tied to the character ID) in the room's storage, never sent back to any page, deleted by "Stop", when EVE
   revokes it, or after 30 days unused. While a fleet is up the room wakes every minute (Durable Object alarm), and for each key
   reads that pilot's fleet; the boss's member list places every member exactly as the boss's page does (0.17.8).
- 0.17.11: landing times. A pilot's page may add "jump" (EVE's last_jump_date from the fatigue read, ms) to its report. While a
   fleet is up, a jump after Fleet up is kept in the fleet record with the system the pilot reports (at most FLEET_JUMPS per pilot),
   so the battle report can time "first pilot landed -> first kill". HIDDEN pilots send none and are never kept.
- 0.17.16 (security review, 18 Dec 2026): S1 option B: 5 new card pictures a day per address, and the page Admin lists card
   pictures (GET /card) and removes one (POST /card?del=<id>; the card stays, with the ship picture). S3: CCP's login keys load
   again at most once a minute for an unknown key ID. S5: 50 new cards a day per address; cards of saved reports are pushed out last.
   S8: once SHARED_ADMINS holds a character ID, only IDs count. S9: test addresses (localhost) no longer allowed. S12: the 100-a-day
   limit counts notes without a name only, and those go first when the store is full. Cards can say "Lossmail of the night" (loss).
- 0.17.14 (item 45, 18 Dec 2026): automatic fleet reports. A room that holds a fleet key checks every 2 minutes whether that pilot is
   boss of an EVE fleet; if so and no fleet is up, the fleet record starts by itself (as if Fleet up was pressed) and the fleet is read
   every minute. When EVE says 3 times in a row that the fleet is gone (or the key holder is no longer boss), it stands down by itself
   and the report is saved from our intel server's kills (the fleet's systems or pilots, Fleet up to the end); with no kills or losses
   nothing is kept and the record is deleted. Fleet up / Stand down by hand work as before; a fleet started by hand is not ended by itself.
- 0.17.13 (security review S2, 17 Dec 2026): cards are looked up at EVE only for real system numbers (known space from the map's
   list, plus wormhole space) and ship numbers under 1,000,000; each address gets 30 tries per 10 minutes, counted BEFORE EVE is
   asked (failed tries count too); at most 30 EVE name look-ups a minute per server copy; numbers EVE said do not exist are remembered
   and never asked again. EVE blocks a server that makes too many failed requests, which would stop room logins.
- 0.17.17 (22 Dec 2026): private report links. A report link used to spell out the start, the end, the systems and the pilots of a
   fight. The page now gives the link part (checked by cardSrc, nothing else is accepted) to POST /link and gets a random-looking
   10-character code; the page then opens as report.html?r=<code> and asks GET /link/<code> what to show. The code is made from the
   link and a secret random salt that never leaves this store ("__links"), so it cannot be decoded; the same link gives the same code.
   Kept 90 days from the last time the link was asked for. ANYONE with the code can open the report, as before. The Discord card page
   sends a reader to report.html?r=<card id> (16 characters), so it no longer shows the long link either. Limits: 40 new links per
   10 minutes and 100 a day per address (kept only as a hash, in memory), 2000 a day in all, 20000 kept (oldest dropped first).
   (0.17.22: the test copy has its own servers, so this relay answers our own page only.)
- 0.17.18 (22 Dec 2026, O-11): CORPORATION ONLY. Rooms (N8RTH included), bridges and structures answer pilots of MEMBER_CORPS only
   (falls back to CREATORS); anyone else, alliance pilots and pilots an FC would let in included, gets 403 "not_corp". The corporation
   comes from EVE's affiliation list and is asked again every 30 minutes and whenever the pilot's login is renewed (about every 20
   minutes); EVE itself can take up to an hour to show a change. If EVE does not answer, the last answer counts for at most 2 hours.
   A refused pilot is taken off the room's roster at once and their fleet key is deleted; fleet keys are checked every 30 minutes too.
   Reports, report links and Discord cards stay open to anyone with the link, and feedback stays open.
- 0.17.10: the home room "n8rth" (HOME_ROOM). No key: every pilot of MEMBER_CORPS is in it (allow rules = those corporations),
   the page Admin (SHARED_ADMINS) is its Admin, it is created on first use, and by default each pilot sees only their own pin
   (FC and Admin always see everyone). FC and the other roles are given there once and follow the pilot.
- 0.17.19 (22 Dec 2026, O-20): ONE SET OF ROLES for the whole site. N8RTH's settings hold them (Admin, FC, Hunter, "approved"); every other
   room asks N8RTH (at most every ROLES_MS) and no longer has roles of its own. GET/POST /roles = the "Users and roles" page.
   The page Admin (SHARED_ADMINS) is the owner: always Admin and FC, and nobody can change that. Admins give Admin and FC; FC and above
   give Hunter and "approved". HUNTER IS NEVER CHOSEN: a report may only say trouble or fleet; a pilot who was given Hunter shows as hunter.
   Hunters are protected. Below FC a pilot gets only their own entry, plus: a hunter gets APPROVED trouble makers; an approved trouble
   maker gets hunters; an approved hunter gets other approved hunters. FC and Admin get everyone (HIDDEN as before). Giving or taking
   Hunter clears "approved", so an approval never changes its meaning by itself. The old "Who sees what" switches are gone.
   The check-in (/shared?ping=1) may say trouble or fleet, so the page can show it; kept 7 days with the name, no location.
- 0.17.20 (22 Dec 2026, O-19): LOCATOR. A role only the owner gives (to a pilot's main). Holders share one list of target pilots; anyone
   else gets the usual 404 and nothing in any answer says the list exists. Everything lives in one store ("__locator"):
   the targets, where and in what each was last seen, 90 days of sightings, and the locator keys. A holder links a locator character by
   logging in to EVE with it (one permission: esi-characters.read_notifications.v1). Both logins are checked together; the character may
   be outside the corporation and gets no access of its own. Its key is kept like a fleet key (AES-GCM, tied to the character ID, never
   sent back) and used every LOC_EVERY_MS to read its EVE notifications: only locate results for listed targets are kept, the rest is
   dropped unread. A key is deleted on Remove, when EVE revokes it, or when its main loses the role or leaves the corporation.
   Our intel server asks this store which pilots are listed (loc-ids) and sends their killmails (loc-hits) through a private Cloudflare
   binding to this class; neither path can be reached from outside.
- 0.17.21 (23 Dec 2026): LOCATOR alerts, habits and company. A killmail less than an hour old with a target in the ship we want makes an
   alert: only holders who are also FC or Admin get it (closing it on one device closes it on the others), and, if the owner has set one,
   a Discord webhook gets one message (the address is kept encrypted and never sent back; at most 30 an hour; the only mention it can
   make is the one Discord role the owner entered). Habits and company come from the target's public killmails of the last 90 days: the
   list from zKillboard once when a target is added, each killmail from EVE, a few a minute, then the live feed. Company = the other
   attackers on kills with at most 60 of them; kept as IDs for 90 days and deleted with the target.
- 0.17.23 (23 Dec 2026): who may do what is one table, server/access.js, shared with the intel server. Same rules as before.
- 0.17.24 (23 Dec 2026): the one file is now one file per job; the EVE login check is shared with the intel server (../server/eve.js).
  Same behaviour, but for one thing: with no CLIENT_IDS set, no login is accepted (before: a login of any EVE app).
- 0.17.25 (23 Dec 2026): N8RTH is the one room. Private rooms are gone, and with them room keys, allow rules, the waiting list and the wrong-key
  lock (the owner's choice). Any other room name gives a plain 404; an old room keeps no EVE key and wakes no more.
- 0.17.26 (23 Dec 2026): 0.17.24 and 0.17.25 refused every login on Cloudflare (seen on the test copy, never live): server/eve.js called EVE as
  `o.fetcher(...)`, which the real engine refuses ("Illegal invocation") and Node does not. server/test_engine.mjs now runs both servers on that engine.
- 0.17.27 (23 Dec 2026), found by a separate reviewer, all older than the split: CCP's key list not answering is now "eve_unreachable" (503), no
  longer "no login" (404), and no longer costs an FC the fleet key or a holder the locator key; a fleet key stopped or given while a fleet read is
  on its way stays as the pilot left it; the number of an automatic report goes to FCs and Admins only; faults are written to Cloudflare's log; an Admin counts as
  approved to see and be seen by hunters.
- 0.17.28 (23 Dec 2026): blues and enemy Ansiblex bridges are one list for every pilot, kept next to the bridges and structures (`__shared`). Same
  rights: every pilot reads, the Admin writes. They are changed one step at a time (`blue: { add | del | eve }`, `foe: { add | del }`) and the
  server works the step into its list; a page never sends the whole list. `blues: null` means nobody ever set one. The five-minute check-in answers
  with the time of the last change, so open pages fetch a new list by themselves. Going back to 0.17.27 drops both at the Admin's next bridge save.
- 0.17.30 (26 Dec 2026): fleet attendance (`attend.js`). When a fleet ends (Stand down, by itself, 12 hours over, or a new Fleet up) one small record is
  written: times, who ran it, pilots and hulls. Two pilots at least. If EVE's own member list was read, only its members count, not everyone who had
  the tool open. The alarm counts kills and losses 10 minutes later (killmails come late; pods left out; 10 tries). No systems are kept. `GET /r/n8rth/att`,
  ability `fleet.run`; 90 days; Forget removes the last fleet here too. The kills come over the private link `INTEL`: a worker of ours cannot reach
  another at its public address (error 1042), so the automatic reports of 0.17.14 never saved on Cloudflare. Now that they do: a fleet without kills is
  looked at again for 10 minutes before its record goes (a new fleet may start meanwhile), a Fleet up pressed while the kills are read is left alone, and
  a fleet stood down by hand does not start again by itself while the EVE fleet is still open. Under 3 minutes a fleet is not counted.
- 0.17.31: /camp, the named campaign: one at a time, a name, a first day, and a last day or a target (so many of a ship class, or billions of ISK). FC and
  Admin set it, every pilot of the corporation reads it. relay/campaign.js.
- 0.17.32: /sides, who was on which side of a fight (open to read; FC and Admin set it at /r/n8rth/sides). A fight is known by its systems and its time, so
  every link to it shows the same. Report links may end with &corp=1. relay/sides.js.
- 0.17.33: our own address, northblackops.com. Links for Discord are made with go.northblackops.com (the same relay); the address of before is still answered.
- 0.17.34: the address of the room's Discord webhook is encrypted where it is kept, like the locator's; one from before is encrypted the first time the room wakes up.
  Going back to 0.17.33 or older: room alerts stop until an Admin saves the webhook again.
  Asks the intel server by its new name, intel.northblackops.com. Limits per address count an IPv6 block (/64) as one (server/asker.js). No other site may
  show the Discord card page inside its own.
- 0.17.35: the role table has a row for Hunter ("capitals", used by the intel server only). The answer other rooms get about the roles now names the owner too, so that
  the intel server can ask it through its private link. Nothing else changes. Must go up before or together with intel 0.17.25.
- 0.17.36: Locator, { op: "place", id, sys }: a holder says where a target is now. Kept in the history with who said it; the same pilot again within ten minutes replaces his own. Not counted as activity in the usual hours.
