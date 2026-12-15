# NØRTH-BLACK-OPS: user to-do list (not scheduled; the user decides at a gate)

- Default region: choose a region the map shows on load. When logged in, option to centre on your current system instead. (asked 14 Dec 2026)
- Timers window (M8 note): floating, movable window; pops up when fatigue is read after a jump. (built in M8)
- Version policy: stay in alpha (0.x.y) after M16. Do NOT call it 1.0.0. Add a task-and-tweak phase before any beta. (14 Dec 2026)
- From the brief: Discord/Slack notifications, Cloudflare relay port, per-region background tints, save/share link, corp themes.
- Room and role assignment feels clunky and not mobile friendly; revisit after a PC test (noted 14 Dec 2026, "later tonight").
- Other characters' portraits down the right (admin only?): options given 14 Dec, waiting for the user's choice.
- M14 instruction (14 Dec 2026): remove the need for a background (no procedural nebula); change nothing in the colour palette.

## Revisit: after-action / battle reports (user ideas, 15 Dec 2026; built so far: v0.17.1 "Our fights" + battle report + replay; v0.17.3 Fleet up / Stand down + fleet report)
Keep the Ops tab uncluttered: anything big goes on its own page, not in the panel.
1. Separate battle report page (own address, e.g. report.html?br=...): sides, pilots, ships, ISK killed and lost, etc. Shareable.
   User chose (15 Dec): a separate light report.html with no map; "Replay on map" opens the main page. Next after v0.17.3.
2. Show more pilots; option to count blues as "us" (server would need the blue list: room Admin sets it, or the page sends it).
   User asked (15 Dec): can the blue list come from ESI? Possible with the EVE permission esi-alliances.read_contacts.v1 (alliance contacts,
   +5/+10); a login change (Opus). To verify live which characters may read it. Undecided: whether the server also records blue-only fights.
3. FC fleet start / end: "Fleet up" starts tracking time and location; "Stand down" ends it and builds the report for that window.
   BUILT v0.17.3 (names + ships + fleet systems kept 24 h after the end, FC/Admin only; HIDDEN/OFF not recorded). Not yet tested in the game.
4. Low clutter (see above).
5. Sign-in-only link (no map): a small page that only asks for the EVE login and then reports to the room. Uses: fleet numbers, tracking alts,
   and the actual ships flown by hunters and trouble makers (ship type permission). Feasible: same relay, a cut-down page.
6. Fleet composition without d-scan: ship types and numbers. Feasible two ways: (a) the FC's own EVE fleet read (fleet permission; EVE may
   allow only the fleet boss), (b) every pilot's reported ship type in the room. Black Ops first: bridge mass/fuel, cyno ships, conduit-able.
   (b) BUILT v0.17.3 inside the fleet report (Black Ops, Force Recon, rest; bridge / conduit-only / cannot). (a) not yet merged in.
7. (15 Dec, user) Stand down could disband the EVE fleet: ESI has no disband, only "kick member" one by one (esi-fleets.write_fleet.v1, fleet
   boss / command roles). PARKED until the in-game test of the fleet read; then Opus, with a confirm pop-up.
8. (15 Dec, user) Fleet report kill rule (fleet pilots ±30 s + fleet systems), zKill fallback, saved reports 90 days: BUILT v0.17.4.
9. (15 Dec, user) Before the report page mock-up (Sonnet chat): research existing battle report tools (what works, what to do better).
   Not a copy: a visual of the fight, ships used, a timeline, a battle recreation / replay.
10. (15 Dec, user) A zKillboard-based battle report page for any fight (no fleet of ours needed); could become a separate tool.
11. (15 Dec, user) Pull fleet members and ships via the alliance's SeAT or Alliance Auth (their stored EVE logins) instead of pilots
   opening the page. PARKED, revisit. Notes: the FC's own EVE fleet read (fleet boss) already lists every member's ship and system
   without SeAT; check that first. SeAT/Auth risks: a different use than pilots agreed to (no OFF/HIDDEN, no opt-out), a powerful
   SeAT API key stored on our server, EVE developer terms on passing data on, and the SeAT admins must agree.
12. (15 Dec, user) Join links with approval, FLEET role, Pilots using the tool (Admin), all permissions at login: BUILT v0.17.5. Not yet tested in the game.
13. (15 Dec, user) Several Black Ops in different regions: Range from picker; fatigue for every character and the fleet in Timers; chip cycles ON/HIDDEN/OFF; Server status Admin only: BUILT v0.17.7. Not yet tested in the game. Red timer for extra characters: not readable from EVE.
Note: this tool is a Black Ops tool first; build for that game play, not a generic tool.
