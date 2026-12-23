/* Start of the script: colours, the ribbing lines and which loss gets which. */
'use strict';
/* NØRTH-BLACK-OPS battle report page. Opens a private link (?r=<code>), a saved report (?rep=<id>) or a kill-window link (?br=<from>-<to>-<systems>).
   With neither it shows an invented DEMO fight. No map is loaded here; "Replay on map" opens the main page. */
const COL = { A: '#4fd1e8', B: '#ff5d5d', C: '#ffb454' };
const ROLE_RANK = { 'Black Ops': 0, 'Force Recon Ship': 1 };
/* 0.17.22: banter. Comms-style ribbing about the play, never about the person. bant() is deterministic per report so a link reads the same every time. */
const bant = (arr, seed) => arr[hue(String(seed)) * (arr.length % 7 ? 7 : 1) % arr.length]; /* 0.17.78: times 7 always gave the first line of a list of 7 */
const PUN = { win: (m, bo) => ['We took ' + m, m + ' got the Northern treatment', 'Dark night at ' + m + ' (ours)'].concat(bo ? [m + ': came, saw, bridged', 'Bridge over troubled ' + m, 'Black Ops at ' + m + ', no returns'] : []), big: (m) => ['A massacre at ' + m, m + ' will be needing a new paint job', 'Closed for repairs: ' + m, 'Nothing but wrecks at ' + m], brawl: (m) => ['A brawl at ' + m, 'Handbags at dawn in ' + m, m + ': it got spicy'], bad: (m) => ['Rough night at ' + m, m + ' did not go to plan', 'We do not talk about ' + m, 'Lessons were learned at ' + m], quiet: (m) => ['Quiet at ' + m, 'Nothing to see at ' + m + ' (that is the point)'] };
const ROAST_SPOON = ['was mostly there for moral support', 'brought the guns but forgot the ammo', 'tickled the target, nothing more', 'was admiring the scenery', 'did the damage of a sneeze', 'was on a very long reload', 'has been told that the guns go pew pew'];
const ROAST_OUCH = ['did not fly what they could afford to lose', 'can someone ask if they can have the stuff?', 'was last seen as a very expensive firework', 'gave the other side an early Christmas', 'paid the tax on a very bold line', 'is now a conversation piece at the bottom of the killboard', 'went out with a very loud bang'];
const ROAST_KILL = ['Do not worry, they will be back in a new one.', 'They did not see that coming. Nobody does.', 'A moment of silence, then a loot party.', 'That one was definitely a skill issue (theirs).'];
/* 0.17.30: hazing for our losses. Every Black Ops, and any other covert ship from 1b, on a sliding scale (isk in millions); lines are random each time the page opens, without repeats until a set runs out */
const HAZE = {
  1: ['That went well.', 'Mistakes were made.', 'Nothing of value was lost.', 'Already replaced. Probably.', "I'm in a pod? Did I evolve?", 'SRP form already open.', 'Should have checked D-scan.', 'Cloak? What cloak?', 'Lag. Definitely lag.'],
  2: ['Would have lived if it was a shield super.', 'It was a tactical deposit of ISK.', 'The bait was perfect. You were the bait.', 'Forgot to align. Remembered to explode.', 'Warp to zero, explode at zero.', 'Local was not clear.', 'Selling PLEX, asking for a friend.'],
  3: ['I need a sugar daddy.', 'The ratting alt has been informed.', 'That is a lot of anomalies to run.', 'The credit card has left fleet.', 'Straight to the alliance highlights channel.', 'Their loot fairy sends its regards.', 'Somebody call the SRP officer. Gently.'] };
const HAZE_BLOPS = ['Sent a conduit straight to zKill.', 'I conduit, and my pod appeared.', 'Never not take the bait.', 'FC instructions unclear. Jumped to the cyno.', 'Portal opened. Wallet closed.', 'Bridged everyone to safety. Except me.'];
const HAZE_BLING = ['Needs more purple.', 'So shiny. So gone.', 'The loot fairy thanks you for the purples.', 'Officer fit, cadet flying.'];
/* cyno modules (normal, covert, industrial): a kill of ours that had one fitted was the bait */
const CYNO_MODS = [21096, 28646, 52694];
const baitLine = (k, list) => { let b = null; for (const x of list) if (x.v === 'B' && x.cyno && (!b || Math.abs(x.t - k.t) < Math.abs(b.t - k.t))) b = x; return b ? 'Baited by a free ' + b.ship + '.' : ''; };
const BIG_LOSS = "I'll never financially recover from this.";
const COVERT_CLS = new Set(['Black Ops', 'Stealth Bomber', 'Covert Ops', 'Force Recon Ship', 'Blockade Runner']), COVERT_CLOAK = 11578;
const SAID = new WeakMap(), USED = new Set();
const said = (k, pool) => { let l = SAID.get(k); if (l === undefined) { const free = pool.filter((x) => !USED.has(x)), from = free.length ? free : pool; l = from[Math.floor(Math.random() * from.length)]; USED.add(l); SAID.set(k, l); } return l; };
/* '' means no special line: the usual third-person one is used */
const lossLine = (k) => { if (k.isk >= 10000) return BIG_LOSS;
  const tier = k.isk >= 5000 ? 3 : k.isk >= 2000 ? 2 : 1, hazed = k.cls === 'Black Ops' || ((k.covert || COVERT_CLS.has(k.cls)) && k.isk >= 1000);
  if (hazed && k.fit > 0 && k.hull > 0 && k.fit - k.hull >= 1000) return said(k, HAZE_BLING);
  if (hazed) return said(k, k.cls === 'Black Ops' ? HAZE[tier].concat(HAZE_BLOPS, baitLine(k, D.K) || []) : HAZE[tier]);
  return tier === 3 ? said(k, HAZE[3]) : ''; };
/* the pod of the pilot on the kill of the night, if it was caught */
const podOf = (k, list) => (k.pod !== undefined ? k.pod : k.vid ? list.find((x) => (x.sid === 670 || x.sid === 33328) && x.vid === k.vid && x.v === k.v && x.t >= k.t - 0.1) || null : null);
const CHANG = ['Chang-Chang award', "Split 'em like Chang Baby!"];
const ROLE_LABEL = { 'Black Ops': 'Black Ops', 'Force Recon Ship': 'Force Recon (cyno)', 'Stealth Bomber': 'Stealth Bombers' };
const ROLE_COL = { 'Black Ops': '#ffb454', 'Force Recon Ship': '#e8f6fa' };
