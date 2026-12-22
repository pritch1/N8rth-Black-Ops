/* NØRTH-BLACK-OPS relay (M12): private Hunters / Trouble Makers rooms. Cloudflare Worker + one Durable Object per room.
   Alpha. Unofficial fan tool. Not affiliated with CCP hf.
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
     The dev test address may use the report parts (/link, /card, /rep) only: never rooms, logins or the alliance store.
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
     attackers on kills with at most 60 of them; kept as IDs for 90 days and deleted with the target. */
const VERSION = "0.17.21";
const ORIGINS = ["https://pritch1.github.io"];
const DEV_ORIGIN = "https://north-black-ops-dev.northblackops.workers.dev", DEV_PATHS = /^\/(link|card|rep)(\/|$)/; /* 0.17.17: the dev page may use the report parts only */
const JWKS_URL = "https://login.eveonline.com/oauth/jwks";
const ISSUERS = ["login.eveonline.com", "https://login.eveonline.com"];
const ESI = "https://esi.evetech.net/latest";
const UA = "NORTH-BLACK-OPS-relay/" + VERSION + " (+https://github.com/pritch1/N8rth-Black-Ops)";
const BAD_KEY_MAX = 10, BAD_KEY_MS = 15 * 60000; /* 0.16.0: wrong-key lock */
const KEEP_MS = 90000;             /* 0.15.2: keep the room awake this long after the last request (memory-only roster) */
const STALE_MS = 75000;            /* a pilot who has not reported for 75 s is shown greyed as "not reporting" (never removed) */
const VIEWER_MS = 40000;           /* someone who polled the roster in the last 40 s counts as "can see me now" */
const chosen = (x) => (x === "trouble" ? "trouble" : "fleet"); /* 0.17.19: what a pilot may choose; Hunter is only ever given */
const ROLES_MS = 5000, ROLES_GRACE_MS = 300000, ROLE_MAX = 1000; /* 0.17.19: how often a room asks N8RTH for the roles; longest use of an old answer if that fails; longest role list */
const LEAD_OPS = ["grantHunter", "revokeHunter", "approve", "unapprove"], ADMIN_OPS = ["grantFC", "revokeFC", "revokeAllFC", "grantAdmin", "revokeAdmin"], OWNER_OPS = ["grantLocator", "revokeLocator"];
const LOC_ROOM = "__locator", LOC_SCOPE = "esi-characters.read_notifications.v1", LOC_EVERY_MS = 600000, LOC_KEEP_MS = 90 * 86400000, LOC_TARGETS = 100, LOC_KEYS = 40, LOC_KEYS_EACH = 5, LOC_HIST = 300; /* 0.17.20 */
const LOC_FRESH_MS = 3600000, LOC_SAME_MS = 30 * 60000, LOC_ALERTS = 20, LOC_POSTS = 30, LOC_BACK = 200, LOC_BACK_RUN = 25, LOC_GANG = 60; /* 0.17.21: newest sightings only; the same ship in the same system again within 30 min is no new alert; Discord posts an hour; old killmails read per target / per run (free plan: 50 requests a run); biggest gang that counts as company */
const PODS = [670, 33328]; /* a capsule says where a pilot is, not what they fly */
const WAIT_MS = 24 * 3600000, WAIT_MAX = 60, DENY_MS = 24 * 3600000; /* 0.17.5: join requests */
const SEEN_KEEP_MS = 7 * 86400000, SEEN_WRITE_MS = 5 * 60000, SEEN_MAX = 2000; /* 0.17.5: pilots using the tool */
const OP_MS = 24 * 3600000;        /* 0.17.0: a shared op is forgotten after 24 h */
const FLEET_MAX_MS = 12 * 3600000, FLEET_KEEP_MS = 24 * 3600000; /* 0.17.3: a fleet ends by itself after 12 h; its record goes 24 h after the end */
const EVE_STALE_MS = 150000, EVE_DROP_MS = 600000; /* 0.17.8 */
const FK_IDLE_MS = 120000, AUTO_MISS = 3, AUTO_TRIES = 10, INTEL = "https://north-black-ops-intel.northblackops.workers.dev"; /* 0.17.14: watching for a fleet; 3 reads without it = closed */
const FK_EVERY_MS = 60000, FK_KEEP_MS = 30 * 86400000, FK_MAX = 10, FK_SCOPE = "esi-fleets.read_fleet.v1", TOKEN_URL = "https://login.eveonline.com/v2/oauth/token"; /* 0.17.9 */
const FLEET_PILOTS = 300, FLEET_SYS = 300, FLEET_SHIPS = 8, FLEET_SAVE_MS = 120000, FLEET_JUMPS = 12; /* 0.17.11 */
const FB_KEEP_MS = 90 * 86400000, FB_TOTAL = 300, FB_DAY_ALL = 100, FB_IP_10 = 3, FB_IP_DAY = 20, FB_TEXT = 1000; /* 0.17.7 */
const CARD_KEEP_MS = 90 * 86400000, CARD_TOTAL = 5000, CARD_IP_10 = 20, CARD_IP_DAY = 50, CARD_DAY_ALL = 3000; /* 0.17.12 */
const CARD_IMG_MAX = 350000, CARD_IMG_TOTAL = 1500, CARD_IMG_DAY_ALL = 300, CARD_IMG_IP_DAY = 5; /* 0.17.16 (S1 option B): 5 new pictures a day per address */ /* 0.17.12: card pictures (JPEG 1200x630 drawn by the report page) */
const LINK_KEEP_MS = 90 * 86400000, LINK_TOTAL = 20000, LINK_IP_10 = 40, LINK_IP_DAY = 100, LINK_DAY_ALL = 2000, DAY_MS = 86400000; /* 0.17.17 */
const CORP_MS = 30 * 60000, CORP_GRACE_MS = 2 * 3600000, CORP_RETRY_MS = 15000; /* 0.17.18: corporation re-check, longest use of an old answer while EVE is down, pause after a failed look-up */
const REPORT_PAGE = "https://pritch1.github.io/N8rth-Black-Ops/report.html";
const REP_KEEP_MS = 90 * 86400000, REP_DAY_MAX = 20, REP_KILLS = 600, REP_MAX_BYTES = 120000, REP_TOTAL = 5000; /* 0.17.4 */
const HOOK_RE = /^https:\/\/(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\/\d{5,25}\/[\w-]{20,100}$/;
const ALERT_KINDS = { trouble: "Trouble maker in range", camp: "Camp on the op route", ready: "Fleet ready", test: "Test" };
const ALERT_SAME_MS = 15 * 60000, ALERT_HOUR_MAX = 12; /* the same alert once per 15 min; at most 12 posts per room per hour */
function alertText(t) { /* no control characters, no links, no mentions, short */
  return String(t || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\b(https?:\/\/|www\.)\S*/gi, "").replace(/@/g, "@\u200b").replace(/\s+/g, " ").trim().slice(0, 280);
}
const HOME_ROOM = "n8rth"; /* 0.17.10 */
const OLD_SETTINGS = { fcSeeAll: true, matrix: { hunter: { hunters: false, trouble: false }, trouble: { hunters: false, trouble: false } } }; /* 0.17.19: only so that a page from before v0.17.69 can still draw its Room admin panel */

const originAllowed = (o, request) => ORIGINS.includes(o) || (o === DEV_ORIGIN && DEV_PATHS.test(new URL(request.url).pathname));
function cors(request) {
  const o = request.headers.get("Origin") || "";
  const ok = originAllowed(o, request); /* 0.17.16 (S9): test addresses no longer allowed */
  return { "Access-Control-Allow-Origin": ok ? o : ORIGINS[0], "Access-Control-Allow-Methods": "GET,POST,OPTIONS", "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Room-Key", "Access-Control-Max-Age": "86400", "Vary": "Origin" };
}
const originOk = (request) => { const o = request.headers.get("Origin"); return !o || originAllowed(o, request); };
function json(request, data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(request) } }); }
const nothing = (request) => json(request, { error: "not_found" }, 404);
const b64uBytes = (s) => { s = s.replace(/-/g, "+").replace(/_/g, "/"); while (s.length % 4) s += "="; const b = atob(s); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
const b64uJson = (s) => JSON.parse(new TextDecoder().decode(b64uBytes(s)));
async function sha256(text) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)); return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join(""); }

/* ---------- EVE token verification ---------- */
let jwks = null, jwksAt = 0;
const keyCache = new Map(), idCache = new Map(), charCache = new Map();
async function getKey(kid, fetcher) { /* 0.17.16 (S3): an unknown key ID makes CCP's keys load again at most once a minute */
  const old = !jwks || Date.now() - jwksAt > 3600000, unknown = !!jwks && !jwks.keys.some((k) => k.kid === kid);
  if (old || (unknown && Date.now() - jwksAt > 60000)) {
    const r = await fetcher(JWKS_URL, { headers: { Accept: "application/json", "User-Agent": UA } });
    if (!r.ok) throw new Error("jwks " + r.status);
    jwks = await r.json(); jwksAt = Date.now(); keyCache.clear();
  }
  if (keyCache.has(kid)) return keyCache.get(kid);
  const jwk = jwks.keys.find((k) => k.kid === kid && k.kty === "RSA");
  if (!jwk) throw new Error("unknown key");
  const key = await crypto.subtle.importKey("jwk", { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  keyCache.set(kid, key);
  return key;
}
/* returns { id, name } or null */
async function verifyToken(token, env, fetcher) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3 || token.length > 4096) return null;
  const h = await sha256(token), hit = idCache.get(h);
  if (hit && hit.exp > Date.now()) return hit.who;
  let head, body;
  try { head = b64uJson(parts[0]); body = b64uJson(parts[1]); } catch (_) { return null; }
  if (head.alg !== "RS256" || !head.kid) return null;
  let key; try { key = await getKey(head.kid, fetcher); } catch (_) { return null; }
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64uBytes(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  if (!ok) return null;
  const aud = [].concat(body.aud || []), now = Date.now() / 1000;
  if (!ISSUERS.includes(body.iss) || !aud.includes("EVE Online") || !(+body.exp > now - 30)) return null;
  const allowed = String(env.CLIENT_IDS || "").split(",").map((s) => s.trim()).filter(Boolean);
  if (allowed.length && !aud.some((a) => allowed.includes(a))) return null;
  const m = /^CHARACTER:EVE:(\d+)$/.exec(String(body.sub || "")); if (!m) return null;
  const who = { id: +m[1], name: String(body.name || "Pilot").slice(0, 40), iat: (+body.iat || 0) * 1000 }; /* iat: when EVE issued this login (0.17.18) */
  idCache.set(h, { who, exp: Math.min(+body.exp * 1000, Date.now() + 600000) });
  if (idCache.size > 500) idCache.delete(idCache.keys().next().value);
  return who;
}
let corpFailAt = 0;
async function charInfo(id, fetcher, since = 0) { /* public: corporation and alliance. 0.17.18: asked again every 30 min and for a login issued after the last answer */
  const c = charCache.get(id), now = Date.now();
  if (c && now - c.at < CORP_MS && c.at >= since) return c.v;
  try {
    if (now - corpFailAt < CORP_RETRY_MS) throw new Error("esi paused");
    let row = null;
    try {
      const r = await fetcher(ESI + "/characters/affiliation/", { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": UA }, body: JSON.stringify([id]) });
      if (!r.ok) throw new Error("esi " + r.status);
      row = (await r.json()).find((x) => +x.character_id === id);
      if (!row || !(+row.corporation_id > 0)) throw new Error("esi: no corporation");
    } catch (e) { corpFailAt = now; throw e; }
    const v = { corp: +row.corporation_id, alliance: +row.alliance_id || 0 };
    charCache.delete(id); charCache.set(id, { at: now, v }); if (charCache.size > 2000) charCache.delete(charCache.keys().next().value);
    return v;
  } catch (e) { if (c && now - c.at < CORP_GRACE_MS) return c.v; throw e; }
}
/* 0.17.18: the lock. Only these corporations use the tool */
const memberCorps = (env) => list(env.MEMBER_CORPS || env.CREATORS).map(Number).filter((x) => x > 0);
const isMember = (info, env) => info.corp > 0 && memberCorps(env).includes(info.corp);

/* ---------- Worker: checks the login, then hands the request to the room ---------- */
async function handle(request, env, fetcher = fetch) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request) });
  const url = new URL(request.url);
  if (url.pathname === "/health") return json(request, { ok: true, service: "nbo-relay", version: VERSION });
  const bp = /^\/b\/([A-Za-z0-9_-]{16})$/.exec(url.pathname); /* 0.17.12: the Discord link card, open to any reader (Discord has no Origin) */
  if (bp) return cardPage(request, env, bp[1]);
  const bi = /^\/b\/([A-Za-z0-9_-]{16})\.jpg$/.exec(url.pathname); /* 0.17.12: the card's picture */
  if (bi) return cardImage(request, env, bi[1]);
  if (!originOk(request)) return json(request, { error: "forbidden" }, 403);
  if (url.pathname === "/card") return card(request, env, fetcher);
  if (url.pathname === "/link") return linkMake(request, env); /* 0.17.17 */
  const lp = /^\/link\/([A-Za-z0-9]{10}|[A-Za-z0-9_-]{16})$/.exec(url.pathname); if (lp) return linkRead(request, env, lp[1]);
  if (url.pathname === "/shared") return shared(request, env, fetcher);
  if (url.pathname === "/roles") return roles(request, env, fetcher); /* 0.17.19 */
  if (url.pathname === "/loc") return locator(request, env, fetcher); /* 0.17.20 */
  if (url.pathname === "/feedback") return feedback(request, env, fetcher);
  const rp = /^\/rep\/([A-Za-z0-9_-]{16})$/.exec(url.pathname); /* 0.17.4: a saved battle report, readable by anyone with the link */
  if (rp) {
    if (request.method !== "GET") return nothing(request);
    const r = await env.ROOMS.get(env.ROOMS.idFromName("__reports")).fetch(new Request("https://room/rep-get?id=" + rp[1]));
    return new Response(r.body, { status: r.status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": r.status === 200 ? "public, max-age=300" : "no-store", ...cors(request) } });
  }
  const m = /^\/r\/([a-z0-9-]{3,40})\/(report|roster|sync|leave|create|admin|me|op|alert|fleet|fleetkey|rep|wait)$/.exec(url.pathname);
  if (!m) return nothing(request);
  const auth = request.headers.get("Authorization") || "", tok = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const who = tok ? await verifyToken(tok, env, fetcher) : null;
  if (!who) return nothing(request);
  let info; try { info = await charInfo(who.id, fetcher, who.iat); } catch (_) { return json(request, { error: "eve_unreachable" }, 503); }
  if (!isMember(info, env)) { /* 0.17.18: off the roster at once, and no fleet key is kept */
    try { await env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(new Request("https://room/gone", { method: "POST", headers: { "X-NBO-Who": JSON.stringify({ id: who.id, name: who.name }) } })); } catch (_) { /* the refusal stands anyway */ }
    return json(request, { error: "not_corp" }, 403);
  }
  const raw = request.headers.get("X-Room-Key") || "", key = raw.length >= 8 && raw.length <= 100 ? raw : ""; /* 0.16.0: same rule as the page */
  const maxBody = m[2] === "rep" ? REP_MAX_BYTES : m[2] === "fleet" ? 32000 : 4000; /* 0.17.8: fleet list of up to 300 */ /* 0.17.4: a saved report may be larger */
  if (+(request.headers.get("Content-Length") || 0) > maxBody) return json(request, { error: "too_big" }, 413);
  const stub = env.ROOMS.get(env.ROOMS.idFromName(m[1]));
  const body = request.method === "POST" ? await request.text() : "";
  if (body.length > maxBody) return json(request, { error: "too_big" }, 413);
  const inner = new Request("https://room/" + m[2] + url.search, { method: request.method, headers: { "Content-Type": "application/json", "X-NBO-Who": JSON.stringify({ ...who, ...info }), "X-NBO-KeyHash": key ? await sha256("nbo-room:" + m[1] + ":" + key) : "", "X-NBO-Creators": String(env.CREATORS || ""), "X-NBO-Room": m[1], ...(m[1] === HOME_ROOM ? { "X-NBO-Home": "1", "X-NBO-Corps": memberCorps(env).join(","), "X-NBO-Admins": String(env.SHARED_ADMINS || "") } : {}) }, body: request.method === "POST" ? body : undefined });
  const r = await stub.fetch(inner);
  return new Response(r.body, { status: r.status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(request) } });
}

/* ---------- 0.17.2: alliance-wide bridges and structures ---------- */
const list = (v) => String(v || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
/* 0.17.16 (S8): the page Admin. Once the list holds a character ID, only IDs count (names can change hands); names only for an old list. */
function listed(v, who) { if (!who) return false; const a = list(v), ids = a.filter((x) => /^\d+$/.test(x)); return ids.length ? ids.includes(String(who.id)) : a.includes(String(who.name).toLowerCase()); }
async function shared(request, env, fetcher) {
  const auth = request.headers.get("Authorization") || "", tok = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const who = tok ? await verifyToken(tok, env, fetcher) : null;
  if (!who) return nothing(request);
  let info; try { info = await charInfo(who.id, fetcher, who.iat); } catch (_) { return json(request, { error: "eve_unreachable" }, 503); }
  if (!isMember(info, env)) return json(request, { error: "not_corp" }, 403); /* 0.17.18 */
  const admin = listed(env.SHARED_ADMINS, who);
  if (+(request.headers.get("Content-Length") || 0) > 20000) return json(request, { error: "too_big" }, 413);
  const body = request.method === "POST" ? await request.text() : "";
  if (body.length > 20000) return json(request, { error: "too_big" }, 413);
  const stub = env.ROOMS.get(env.ROOMS.idFromName("__shared"));
  const q = new URL(request.url).searchParams, mode = q.get("seen") === "1" ? "?seen=1" : q.get("ping") === "1" ? "?ping=1" + (q.has("role") ? "&role=" + chosen(q.get("role")) : "") : ""; /* 0.17.5 */
  const r = await stub.fetch(new Request("https://room/shared" + mode, { method: request.method, headers: { "Content-Type": "application/json", "X-NBO-Who": JSON.stringify({ ...who, ...info }), "X-NBO-Shared-Admin": admin ? "1" : "" }, body: request.method === "POST" ? body : undefined }));
  return new Response(r.body, { status: r.status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(request) } });
}
/* ---------- 0.17.19: Users and roles (FC and above) ---------- */
async function roles(request, env, fetcher) { /* GET: every pilot seen in 7 days and every role holder. POST { op, id, name }: change one role, answers with the new list */
  if (request.method !== "GET" && request.method !== "POST") return nothing(request);
  const auth = request.headers.get("Authorization") || "", tok = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const who = tok ? await verifyToken(tok, env, fetcher) : null;
  if (!who) return nothing(request);
  let info; try { info = await charInfo(who.id, fetcher, who.iat); } catch (_) { return json(request, { error: "eve_unreachable" }, 503); }
  if (!isMember(info, env)) return json(request, { error: "not_corp" }, 403);
  if (+(request.headers.get("Content-Length") || 0) > 1000) return json(request, { error: "too_big" }, 413);
  const body = request.method === "POST" ? await request.text() : "";
  if (body.length > 1000) return json(request, { error: "too_big" }, 413);
  const h = { "Content-Type": "application/json", "X-NBO-Who": JSON.stringify({ ...who, ...info }) }, at = (name) => env.ROOMS.get(env.ROOMS.idFromName(name));
  const r = await at(HOME_ROOM).fetch(new Request("https://room/roles", { method: request.method, headers: { ...h, "X-NBO-Room": HOME_ROOM, "X-NBO-Home": "1", "X-NBO-Corps": memberCorps(env).join(","), "X-NBO-Admins": String(env.SHARED_ADMINS || "") }, body: request.method === "POST" ? body : undefined }));
  const R = await r.json(); if (r.status !== 200) return json(request, R, r.status);
  const s = await (await at("__shared").fetch(new Request("https://room/shared?seen=1", { headers: { ...h, "X-NBO-Shared-Admin": "1" } }))).json(); /* only reached by an FC or Admin: the room above said yes */
  if (!s.ok) return json(request, { error: "slow_down" }, 429);
  const loc = (path) => at(LOC_ROOM).fetch(new Request("https://room/" + path)).then((x) => x.json()).catch(() => ({})); /* 0.17.20 */
  if (request.method === "POST" && /revokeLocator/.test(body)) await loc("loc-check"); /* that pilot's locator keys go at once */
  const alts = R.me.owner ? (await loc("loc-keys")).alts || {} : {};
  const P = new Map(s.pilots.map((p) => [p.id, { id: p.id, name: p.name, corp: p.corp, last: p.last, role: chosen(p.role) }]));
  for (const id of [...R.owners, ...R.admins, ...R.fcs, ...R.hunters, ...R.approved, ...R.locators]) if (!P.has(id)) P.set(id, { id, name: R.names[id] || "#" + id, corp: 0, last: 0, role: "fleet" });
  for (const [id, p] of P) { p.owner = R.owners.includes(id); p.admin = p.owner || R.admins.includes(id); p.fc = p.owner || R.fcs.includes(id); p.hunter = R.hunters.includes(id); p.approved = R.approved.includes(id); p.locator = p.owner || R.locators.includes(id); if (alts[id]) p.alts = alts[id]; }
  return json(request, { ok: true, me: R.me, now: s.now, today: s.today, week: s.week, pilots: [...P.values()] });
}
/* ---------- 0.17.20: locator (holders of the role only) ---------- */
async function locator(request, env, fetcher) { /* GET: targets and my locator characters; GET ?h=<id>: one target's sightings; POST { op, ... } */
  if (request.method !== "GET" && request.method !== "POST") return nothing(request);
  const auth = request.headers.get("Authorization") || "", tok = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const who = tok ? await verifyToken(tok, env, fetcher) : null;
  if (!who) return nothing(request);
  let info; try { info = await charInfo(who.id, fetcher, who.iat); } catch (_) { return json(request, { error: "eve_unreachable" }, 503); }
  if (!isMember(info, env)) return json(request, { error: "not_corp" }, 403);
  if (+(request.headers.get("Content-Length") || 0) > 10000) return json(request, { error: "too_big" }, 413);
  const body = request.method === "POST" ? await request.text() : "";
  if (body.length > 10000) return json(request, { error: "too_big" }, 413);
  let alt = null; if (body) { try { const b = JSON.parse(body); if (b.op === "key" && jwtScopes(b.at).includes(LOC_SCOPE)) alt = await verifyToken(b.at, env, fetcher); } catch (_) { alt = null; } } /* the second login: proves the same person holds both */
  const r = await env.ROOMS.get(env.ROOMS.idFromName(LOC_ROOM)).fetch(new Request("https://room/loc" + new URL(request.url).search, { method: request.method, headers: { "Content-Type": "application/json", "X-NBO-Who": JSON.stringify({ ...who, ...info }), "X-NBO-Alt": alt ? JSON.stringify({ id: alt.id, name: alt.name }) : "" }, body: request.method === "POST" ? body : undefined }));
  return new Response(r.body, { status: r.status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(request) } });
}
/* EVE's locate result is YAML: characterID and a targetLocation block whose keys are numbers (3 region, 4 constellation, 5 system, 15 station).
   Read loosely (quoted or bare keys, block or one-line form). null = it does not look like that. */
function readLocate(text) {
  const t = String(text || ""), c = /(?:^|\n)\s*characterID:\s*(\d+)/.exec(t), m = /(?:^|\n)targetLocation:([^\n]*(?:\n[ \t]+[^\n]*)*)/.exec(t);
  const num = (k) => { const x = m && new RegExp("(?:^|[\\s{,])['\"]?" + k + "['\"]?:\\s*(\\d+)").exec(m[1]); return x ? +x[1] : 0; };
  return c && okSys(num(5)) ? { id: +c[1], sys: num(5), st: num(15) > 0 } : null;
}
function cleanShared(b, old) {
  const out = { ansi: old.ansi || "", harb: old.harb || [] };
  if (typeof b.ansi === "string") out.ansi = b.ansi.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ").slice(0, 8000);
  if (Array.isArray(b.harb)) out.harb = b.harb.filter((h) => Array.isArray(h) && Number.isSafeInteger(+h[0]) && +h[0] >= 30000000 && +h[0] < 33000000 && ["K", "F", "O"].includes(h[1])).slice(0, 500).map((h) => [+h[0], h[1]]);
  return out;
}

/* ---------- 0.17.7: pilot feedback ---------- */
async function feedback(request, env, fetcher) {
  const auth = request.headers.get("Authorization") || "", tok = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const who = tok ? await verifyToken(tok, env, fetcher) : null;
  const admin = listed(env.SHARED_ADMINS, who);
  const q = new URL(request.url).searchParams, del = q.get("del") || "";
  if (request.method === "GET" || del) { if (!admin) return nothing(request); }
  else if (request.method !== "POST") return nothing(request);
  if (+(request.headers.get("Content-Length") || 0) > 4000) return json(request, { error: "too_big" }, 413);
  const body = request.method === "POST" ? await request.text() : "";
  if (body.length > 4000) return json(request, { error: "too_big" }, 413);
  const ip = await sha256("nbo-fb:" + (request.headers.get("CF-Connecting-IP") || "none"));
  const path = request.method === "GET" ? "fb-list" : del ? "fb-del?id=" + encodeURIComponent(del) : "fb-add";
  const stub = env.ROOMS.get(env.ROOMS.idFromName("__feedback"));
  const r = await stub.fetch(new Request("https://room/" + path, { method: request.method, headers: { "Content-Type": "application/json", "X-NBO-Fb-Who": who ? JSON.stringify(who) : "", "X-NBO-Fb-Ip": ip }, body: request.method === "POST" ? body : undefined }));
  return new Response(r.body, { status: r.status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(request) } });
}

/* ---------- 0.17.12: Discord link cards for battle reports ---------- */
/* The same headline and number format as the report page, so the card and the page agree. */
const CARD_PUN = { win: (m) => ['We took ' + m, m + ': came, saw, bridged', 'Bridge over troubled ' + m, 'Black Ops at ' + m + ', no returns', m + ' got the Northern treatment', 'Dark night at ' + m + ' (ours)'], big: (m) => ['A massacre at ' + m, m + ' will be needing a new paint job', 'Closed for repairs: ' + m, 'Nothing but wrecks at ' + m], brawl: (m) => ['A brawl at ' + m, 'Handbags at dawn in ' + m, m + ': it got spicy'], bad: (m) => ['Rough night at ' + m, m + ' did not go to plan', 'We do not talk about ' + m, 'Lessons were learned at ' + m], quiet: (m) => ['Quiet at ' + m, 'Nothing to see at ' + m + ' (that is the point)'] };
const cardHue = (t) => { let h = 0; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const cardIsk = (m) => (m >= 1000 ? (m / 1000).toFixed(2) + 'b' : Math.round(m) + 'm');
const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const nameCache = new Map();
function cardSrc(t) { /* where the card sends a reader: only the three report link kinds, nothing else */
  /* 0.17.15: also roam=<start>-<end>-<pilot ids> (Follow me). May end with &all=1 (kill-window links only: kills without us added) and &s=<group>:<A|B|C>,... (sides moved by hand, up to 60) */
  const m = /^(rep|zk|br|roam)=([^&]+)(&all=1)?(&s=\d{5,12}:[ABC](?:,\d{5,12}:[ABC]){0,59})?$/.exec(String(t || "")); if (!m) return null;
  const ok = m[1] === "rep" ? /^[A-Za-z0-9_-]{16}$/ : m[1] === "zk" ? /^(k\d{3,12}|3\d{7}-\d{12})$/ : m[1] === "roam" ? /^\d{9,11}-\d{9,11}-\d{6,12}(\.\d{6,12}){0,59}$/ : /^\d{9,11}-\d{9,11}-[\d.]{0,400}$/;
  if (m[3] && m[1] !== "br") return null;
  return ok.test(m[2]) ? m[1] + "=" + m[2] + (m[3] || "") + (m[4] || "") : null;
}
/* ---------- 0.17.17: private report links ---------- */
async function linkMake(request, env) { /* { src: "br=..." } -> { ok, id }: the page then uses ?r=<id> */
  if (request.method !== "POST") return nothing(request);
  if (+(request.headers.get("Content-Length") || 0) > 3000) return json(request, { error: "too_big" }, 413);
  const text = await request.text(); if (text.length > 3000) return json(request, { error: "too_big" }, 413);
  let src = null; try { src = cardSrc(JSON.parse(text).src); } catch (_) { src = null; }
  if (!src) return json(request, { error: "bad_link" }, 400);
  const ip = await sha256("nbo-link:" + (request.headers.get("CF-Connecting-IP") || "none"));
  const r = await env.ROOMS.get(env.ROOMS.idFromName("__links")).fetch(new Request("https://room/link-put", { method: "POST", headers: { "Content-Type": "application/json", "X-NBO-Link-Ip": ip }, body: JSON.stringify({ src }) }));
  return json(request, await r.json(), r.status);
}
async function linkRead(request, env, id) { /* a 10-character link code, or the 16-character ID of a Discord card */
  if (request.method !== "GET") return nothing(request);
  const isCard = id.length === 16, r = await env.ROOMS.get(env.ROOMS.idFromName(isCard ? "__cards" : "__links")).fetch(new Request("https://room/" + (isCard ? "card-get" : "link-get") + "?id=" + id));
  if (r.status !== 200) return nothing(request);
  const src = cardSrc((await r.json()).src);
  return src ? json(request, { ok: true, src }) : nothing(request);
}
function cleanCard(b) {
  if (!b || typeof b !== "object") return null;
  const src = cardSrc(b.src), num = (x, hi) => (Number.isFinite(+x) && +x >= 0 && +x <= hi ? Math.round(+x * 100) / 100 : null);
  const sys = Array.isArray(b.sys) ? [...new Set(b.sys.filter(realSys).map(Number))].slice(0, 4) : []; /* 0.17.13: real systems only */
  const t0 = +b.t0, k = num(b.k, 1e9), l = num(b.l, 1e9);
  if (!src || !sys.length || !okInt(t0, 1041379200, Math.floor(Date.now() / 1000) + 86400) || k === null || l === null) return null;
  const nk = okInt(b.nk, 0, 5000) ? +b.nk : 0, nl = okInt(b.nl, 0, 5000) ? +b.nl : 0, nd = okInt(b.nd, 0, 10000) ? Math.max(+b.nd, nk + nl) : nk + nl;
  let best = null; if (b.best) { if (!okInt(b.best.type, 1, 999999) || num(b.best.isk, 1e9) === null) return null; best = { type: +b.best.type, isk: num(b.best.isk, 1e9) }; } /* 0.17.13: a bad ship number is refused, not dropped */
  return { src, sys, t0, k, l, nk, nl, nd, best, ...(best && b.loss === true ? { loss: true } : {}) }; /* 0.17.16: best is our biggest loss */
}
async function esiNames(ids, fetcher) { /* system and ship names from EVE, cached */
  const want = ids.filter((i) => !nameCache.has(i));
  if (want.some((i) => badIds.has(i))) throw Object.assign(new Error("bad id"), { bad: true }); /* 0.17.13: EVE already said no */
  if (want.length) {
    if (!esiBudget(Date.now())) throw Object.assign(new Error("busy"), { busy: true });
    const r = await fetcher(ESI + "/universe/names/?datasource=tranquility", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": UA }, body: JSON.stringify(want) });
    if (r.status === 404) { for (const i of want) badIds.add(i); while (badIds.size > 5000) badIds.delete(badIds.values().next().value); throw Object.assign(new Error("bad id"), { bad: true }); } /* some ID does not exist */
    if (!r.ok) throw new Error("esi " + r.status);
    for (const x of await r.json()) if (x && okInt(x.id, 1, 2147483647)) nameCache.set(+x.id, { name: plain(x.name, 60), cat: String(x.category || "") });
    while (nameCache.size > 5000) nameCache.delete(nameCache.keys().next().value);
  }
  return (id) => nameCache.get(id) || null;
}
async function card(request, env, fetcher) {
  const q = new URL(request.url).searchParams, del = q.get("del") || "";
  if (request.method === "GET" || del) { /* 0.17.16 (S1): the page Admin lists card pictures and deletes one */
    const auth = request.headers.get("Authorization") || "", tok = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
    const who = tok ? await verifyToken(tok, env, fetcher) : null;
    if (!listed(env.SHARED_ADMINS, who) || (del && request.method !== "POST")) return nothing(request);
    const r = await env.ROOMS.get(env.ROOMS.idFromName("__cards")).fetch(new Request("https://room/" + (del ? "card-del?id=" + encodeURIComponent(del) : "card-list")));
    return new Response(r.body, { status: r.status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(request) } });
  }
  if (request.method !== "POST") return nothing(request);
  const LIM = 2000 + Math.ceil(CARD_IMG_MAX * 4 / 3) + 100;
  if (+(request.headers.get("Content-Length") || 0) > LIM) return json(request, { error: "too_big" }, 413);
  const text = await request.text(); if (text.length > LIM) return json(request, { error: "too_big" }, 413);
  let c, raw = null; try { raw = JSON.parse(text); c = cleanCard(raw); } catch (_) { c = null; }
  if (!c) return json(request, { error: "bad_card" }, 400);
  const ip = await sha256("nbo-card:" + (request.headers.get("CF-Connecting-IP") || "none"));
  if (!cardAllowed(ip, Date.now())) return json(request, { error: "slow_down" }, 429); /* 0.17.13: counted before EVE is asked */
  let nm; try { nm = await esiNames([...c.sys, ...(c.best ? [c.best.type] : [])], fetcher); } catch (e) { return e && e.bad ? json(request, { error: "bad_card" }, 400) : e && e.busy ? json(request, { error: "slow_down" }, 429) : json(request, { error: "eve_unreachable" }, 503); }
  const sysN = c.sys.map((i) => nm(i)).filter((x) => x && x.cat === "solar_system").map((x) => x.name);
  if (sysN.length !== c.sys.length) return json(request, { error: "bad_card" }, 400);
  const ship = c.best ? nm(c.best.type) : null; if (c.best && !(ship && ship.cat === "inventory_type")) return json(request, { error: "bad_card" }, 400);
  const out = { ...c, sysN, shipN: ship ? ship.name : "" }, img = cardJpeg(raw && raw.img);
  const r = await env.ROOMS.get(env.ROOMS.idFromName("__cards")).fetch(new Request("https://room/card-put", { method: "POST", headers: { "Content-Type": "application/json", "X-NBO-Card-Ip": ip }, body: JSON.stringify({ card: out, img: img ? raw.img : "" }) })); /* the checked base64 as sent */
  const j = await r.json(); if (j && j.id) j.url = new URL(request.url).origin + "/b/" + j.id;
  return json(request, j, r.status);
}
function cardJpeg(t) { /* a 1200x630 baseline or progressive JPEG, whole, up to CARD_IMG_MAX bytes; anything else gives null */
  if (typeof t !== "string" || !t || t.length > Math.ceil(CARD_IMG_MAX * 4 / 3) + 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(t)) return null;
  let u; try { u = b64d(t); } catch (_) { return null; }
  if (u.length < 200 || u.length > CARD_IMG_MAX || u[0] !== 0xff || u[1] !== 0xd8 || u[u.length - 2] !== 0xff || u[u.length - 1] !== 0xd9) return null;
  for (let i = 2; i + 9 < u.length;) {
    if (u[i] !== 0xff) return null;
    const m = u[i + 1], len = (u[i + 2] << 8) | u[i + 3];
    if (m === 0xc0 || m === 0xc1 || m === 0xc2) { const h = (u[i + 5] << 8) | u[i + 6], w = (u[i + 7] << 8) | u[i + 8]; return w === 1200 && h === 630 ? u : null; }
    if (m === 0xd9 || m === 0xda) return null; i += 2 + len;
  }
  return null;
}
function cardHtml(c, self, id) {
  const ms = c.sysN[0], eff = c.k + c.l > 0 ? Math.round(100 * c.k / (c.k + c.l)) : 0;
  const kind = !c.nd ? "quiet" : !c.nk ? "bad" : eff >= 75 ? "big" : eff >= 55 ? "win" : eff >= 45 ? "brawl" : "bad", list = CARD_PUN[kind](ms);
  const head = list[cardHue(ms + c.t0) * 7 % list.length], d = new Date(c.t0 * 1000).toISOString();
  const pl = (n, w) => n + " " + w + (n === 1 ? "" : "s");
  const desc = ["Destroyed " + cardIsk(c.k) + " · Lost " + cardIsk(c.l) + " · " + eff + "% ISK win rate",
    c.best && c.shipN ? (c.loss ? "Lossmail of the night: " : "Kill of the night: ") + c.shipN + " (" + cardIsk(c.best.isk) + ")" : "",
    pl(c.nk, "kill") + ", " + c.nl + (c.nl === 1 ? " loss" : " losses") + " · " + c.sysN.join(" → ") + " · " + d.slice(0, 10) + " " + d.slice(11, 16) + " EVE"].filter(Boolean).join("\n");
  const go = REPORT_PAGE + "?" + (/^rep=[A-Za-z0-9_-]{16}$/.test(c.src) ? c.src : "r=" + id), pic = !!c.img, img = pic ? self + ".jpg" : c.best ? "https://images.evetech.net/types/" + c.best.type + "/render?size=512" : "https://images.evetech.net/corporations/98335809/logo?size=256";
  return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>' + esc(head) + ' · NØRTH-BLACK-OPS</title>' +
    '<meta property="og:site_name" content="NØRTH-BLACK-OPS battle report"><meta property="og:type" content="website">' +
    '<meta property="og:title" content="' + esc(head) + '">' + (pic ? '' : '<meta property="og:description" content="' + esc(desc) + '">') + /* with the picture, the numbers are in it */
    '<meta property="og:url" content="' + esc(self) + '"><meta property="og:image" content="' + esc(img) + '">' +
    (pic ? '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:type" content="image/jpeg"><meta name="twitter:card" content="summary_large_image">' : c.best ? '<meta property="og:image:width" content="512"><meta property="og:image:height" content="512"><meta name="twitter:card" content="summary_large_image">' : '<meta name="twitter:card" content="summary">') +
    '<meta name="theme-color" content="' + (eff >= 55 ? "#4fd1e8" : eff >= 45 ? "#ffb454" : "#ff5d5d") + '">' +
    '<meta http-equiv="refresh" content="0;url=' + esc(go) + '"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="background:#05080d;color:#e8f6fa;font:16px system-ui,sans-serif;padding:24px"><p>Opening the battle report… <a style="color:#4fd1e8" href="' + esc(go) + '">Open it</a></p></body></html>';
}
async function cardImage(request, env, id) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("", { status: 405 });
  const r = await env.ROOMS.get(env.ROOMS.idFromName("__cards")).fetch(new Request("https://room/card-img?id=" + id));
  if (r.status !== 200) return new Response("", { status: 404, headers: { "Cache-Control": "no-store" } });
  const u = b64d((await r.json()).img);
  return new Response(request.method === "HEAD" ? null : u, { status: 200, headers: { "Content-Type": "image/jpeg", "Content-Length": String(u.length), "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" } });
}
async function cardPage(request, env, id) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("", { status: 405 });
  const r = await env.ROOMS.get(env.ROOMS.idFromName("__cards")).fetch(new Request("https://room/card-get?id=" + id));
  const H = { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; img-src https:; style-src 'unsafe-inline'", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
  if (r.status !== 200) return new Response('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Report link expired · NØRTH-BLACK-OPS</title></head><body><p>This battle report link has expired or does not exist. <a href="' + REPORT_PAGE + '">Open the report page</a></p></body></html>', { status: 404, headers: { ...H, "Cache-Control": "no-store" } });
  const c = await r.json(), self = new URL(request.url).origin + "/b/" + id;
  return new Response(request.method === "HEAD" ? null : cardHtml(c, self, id), { status: 200, headers: { ...H, "Cache-Control": "public, max-age=3600" } });
}

/* 0.17.13 (security review S2): a card is only looked up at EVE for REAL systems, never for made-up numbers, and only within the
   address limit, counted BEFORE EVE is asked. EVE blocks a server that makes too many failed requests, which would stop room logins.
   Known space from the map's own system list (ranges, offset from 30000000), plus wormhole space. */
const CARD_SYS = "1-5333,10141,11392,11407,11672,12505,12547,12715,13410,13489,14971,15042,15305,20141,21392,21407,21672,22505,22547,22715,23410,23489,24971,25042,25305,30141,31392,31407,31672,32505,32547,32715,33410,33489,34971,35042,35305,40141,41392,41407,41672,42505,42547,42715,43410,43489,44971,45042,45305-49,100000,1000001-2604".split(",").map((t) => { const [a, n] = t.split("-").map(Number); return [30000000 + a, 30000000 + a + (n || 0)]; });
const realSys = (x) => { const v = +x; return Number.isSafeInteger(v) && CARD_SYS.some(([a, b]) => v >= a && v <= b); };
const CARD_TRY_10 = 30, CARD_ESI_MIN = 30; /* per server copy: tries per address per 10 min (failed ones too); EVE name look-ups per minute */
const cardTries = new Map(), cardEsi = [], badIds = new Set();
function cardAllowed(ip, now) { /* false = slow down; counts this try */
  const l = (cardTries.get(ip) || []).filter((t) => now - t < 600000);
  if (l.length >= CARD_TRY_10) { cardTries.set(ip, l); return false; }
  l.push(now); cardTries.set(ip, l); if (cardTries.size > 2000) cardTries.delete(cardTries.keys().next().value);
  return true;
}
function esiBudget(now) { while (cardEsi.length && now - cardEsi[0] > 60000) cardEsi.shift(); if (cardEsi.length >= CARD_ESI_MIN) return false; cardEsi.push(now); return true; }

/* ---------- 0.17.4: saved battle reports ---------- */
const okSys = (x) => Number.isSafeInteger(+x) && +x >= 30000000 && +x < 33000000;
const okInt = (x, lo, hi) => Number.isSafeInteger(+x) && +x >= lo && +x <= hi;
const plain = (t, n) => String(t || "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);
function cleanReport(b, now) { /* null if not a sensible report */
  if (!b || typeof b !== "object") return null;
  const t0 = +b.t0, t1 = +b.t1, nowS = Math.floor(now / 1000);
  if (!okInt(t0, nowS - 91 * 86400, nowS + 60) || !okInt(t1, t0, t0 + 12 * 3600 + 120)) return null;
  const kills = Array.isArray(b.kills) ? b.kills.filter((k) => Array.isArray(k) && okInt(k[0], 1, 1e13) && /^[0-9a-f]{0,64}$/i.test(String(k[1] || "")) && Number.isFinite(+k[2]) && +k[2] >= 0).slice(0, REP_KILLS).map((k) => [+k[0], String(k[1] || "").toLowerCase(), Math.round(Math.min(+k[2], 1e15))]) : [];
  const sys = Array.isArray(b.sys) ? [...new Set(b.sys.filter(okSys).map(Number))].slice(0, FLEET_SYS) : [];
  let fleet = null;
  if (b.fleet && typeof b.fleet === "object") {
    const f = b.fleet, ms = (x) => (okInt(x, (t0 - 86400) * 1000, (t1 + 86400) * 1000) ? +x : t0 * 1000);
    fleet = { byName: plain(f.byName, 40), endByName: plain(f.endByName, 40), peak: okInt(f.peak, 0, 10000) ? +f.peak : 0,
      sys: Array.isArray(f.sys) ? [...new Set(f.sys.filter(okSys).map(Number))].slice(0, FLEET_SYS) : [],
      pilots: Array.isArray(f.pilots) ? f.pilots.filter((p) => p && okInt(p.id, 1, 2147483647)).slice(0, FLEET_PILOTS).map((p) => ({ id: +p.id, name: plain(p.name, 40) || "Pilot",
        ships: Array.isArray(p.ships) ? [...new Set(p.ships.filter((x) => okInt(x, 1, 2147483647)).map(Number))].slice(0, FLEET_SHIPS) : [], first: ms(p.first), last: ms(p.last),
        jumps: Array.isArray(p.jumps) ? p.jumps.filter((x) => Array.isArray(x) && okInt(x[0], (t0 - 86400) * 1000, (t1 + 86400) * 1000) && okSys(x[1])).slice(0, FLEET_JUMPS).map((x) => [+x[0], +x[1]]) : [] })) : [] };
  }
  if (!kills.length && !fleet) return null;
  return { v: 1, t0, t1, kills, sys, fleet };
}
function repId() { const b = new Uint8Array(12); crypto.getRandomValues(b); return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_"); }

/* ---------- 0.17.9: fleet keys, encrypted at rest ---------- */
const b64e = (u8) => btoa(String.fromCharCode(...u8));
const b64d = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
async function fkCryptoKey(env) {
  const sec = String(env.FLEETKEY_SECRET || ""); if (sec.length < 32) return null;
  return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", new TextEncoder().encode("nbo-fleetkey:" + sec)), "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function fkSeal(env, id, rt) {
  const k = await fkCryptoKey(env); if (!k) throw Object.assign(new Error("no_secret"), { kind: "setup" });
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(String(id)) }, k, new TextEncoder().encode(rt)));
  return { c: b64e(c), iv: b64e(iv) };
}
async function fkOpen(env, id, box) {
  const k = await fkCryptoKey(env); if (!k) throw Object.assign(new Error("no_secret"), { kind: "setup" });
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64d(box.iv), additionalData: new TextEncoder().encode(String(id)) }, k, b64d(box.c)));
}
const jwtScopes = (t) => { try { return [].concat(b64uJson(String(t).split(".")[1]).scp || []).map(String); } catch (_) { return []; } };

/* ---------- Durable Object: one room ---------- */
export class Room {
  constructor(state, env) {
    this.state = state; this.env = env;
    this.roster = new Map();   /* MEMORY ONLY: charId -> { id, name, role, sys, ship, note, at } */
    this.viewers = new Map();  /* charId -> { at, cls } who polled recently (for "who can see me") */
    this.rate = new Map();     /* charId -> [timestamps] */
    this.cfg = null;
    this.keep = 0;             /* 0.15.2: keep-awake timer */
    this.badKeys = new Map();  /* 0.16.0: charId -> [times of wrong keys] (memory only) */
    this.sent = new Map();     /* 0.17.0: alert kind+key -> time posted (memory only) */
    this.posts = [];           /* 0.17.0: times of Discord posts in the last hour */
  }
  keepAwake() { clearTimeout(this.keep); this.keep = setTimeout(() => { this.keep = 0; }, KEEP_MS); }
  async load() {
    if (this.cfg) return this.cfg;
    this.cfg = (await this.state.storage.get("cfg")) || null;
    if (this.cfg && this.cfg.home && !this.cfg.hunters) { this.cfg.hunters = Object.entries(this.cfg.roleLock || {}).filter(([, v]) => v === "hunter").map(([id]) => +id); this.cfg.approved = []; } /* 0.17.19: Hunters an Admin had assigned stay Hunters */
    return this.cfg;
  }
  async save() { await this.state.storage.put("cfg", this.cfg); }
  audit(by, what) { this.cfg.audit.unshift({ at: Date.now(), by: by.id, byName: by.name, what: String(what).slice(0, 160) }); this.cfg.audit.length = Math.min(this.cfg.audit.length, 200); }
  out(data, status = 200) { return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } }); }
  limited(id) {
    const now = Date.now(), l = (this.rate.get(id) || []).filter((t) => now - t < 10000); l.push(now); this.rate.set(id, l);
    return l.length > 40;
  }
  /* ---------- 0.17.19: roles, the same in every room ---------- */
  roles() { const c = this.cfg && this.cfg.home ? this.cfg : this.site || {}; return { admins: c.admins || [], fcs: c.fcs || [], hunters: c.hunters || [], approved: c.approved || [], locators: c.locators || [] }; }
  async syncRoles(now) { /* a room other than N8RTH: ask N8RTH. false = no answer and nothing recent, so nobody is let in */
    if (this.site && now - this.siteAt < ROLES_MS) return true;
    try {
      const r = await this.env.ROOMS.get(this.env.ROOMS.idFromName(HOME_ROOM)).fetch(new Request("https://room/role-snap"));
      if (r.status !== 200) throw new Error("roles " + r.status);
      this.site = await r.json(); this.siteAt = now; return true;
    } catch (_) { return !!this.site && now - this.siteAt < ROLES_GRACE_MS; }
  }
  isOwner(who) { /* the page Admin; an old list with names is matched at that pilot's own request and then known by ID */
    if (listed(this.env.SHARED_ADMINS, who)) { (this.owners = this.owners || new Set()).add(who.id); return true; }
    return !!this.owners && this.owners.has(who.id);
  }
  isAdmin(who) { return this.isOwner(who) || this.roles().admins.includes(who.id); }
  isFc(who) { return this.isOwner(who) || this.roles().fcs.includes(who.id); }
  isLocator(who) { return this.isOwner(who) || this.roles().locators.includes(who.id); } /* 0.17.20 */
  isLead(who) { return this.isAdmin(who) || this.isFc(who); }
  roleOf(e) { return !e.eve && this.roles().hunters.includes(e.id) ? "hunter" : chosen(e.role); }
  sees(id, role, e) { /* may pilot id (showing as role) get this other pilot's entry? The one rule for hunters, trouble makers and fleet */
    if (this.isLead({ id })) return true;
    const ok = this.roles().approved, R = this.roleOf(e);
    if (R === "trouble") return role === "hunter" && ok.includes(e.id);
    if (R === "hunter") return ok.includes(id) && (role === "trouble" || (role === "hunter" && ok.includes(e.id)));
    return false;
  }
  roleOp(who, op, id, name) { /* N8RTH only. Returns an error word, or "" when done */
    const lead = LEAD_OPS.includes(op), adm = ADMIN_OPS.includes(op), own = OWNER_OPS.includes(op), c = this.cfg;
    if (!lead && !adm && !own) return "bad_op";
    if (!(lead ? this.isLead(who) : adm ? this.isAdmin(who) : this.isOwner(who))) return "not_allowed";
    if (op === "revokeAllFC") { this.audit(who, "revoked ALL FC (" + c.fcs.length + ")"); c.fcs = []; return ""; }
    if (!okInt(id, 1, 2147483647)) return "bad_id";
    if (this.isOwner({ id }) && !(who.id === id && (op === "grantHunter" || op === "revokeHunter"))) return "owner"; /* the owner alone may show as a hunter or not */
    if (op === "revokeAdmin" && c.admins.length <= 1 && c.admins.includes(id)) return "last_admin";
    const key = { grantHunter: "hunters", revokeHunter: "hunters", approve: "approved", unapprove: "approved", grantFC: "fcs", revokeFC: "fcs", grantAdmin: "admins", revokeAdmin: "admins", grantLocator: "locators", revokeLocator: "locators" }[op], give = op === "approve" || op.startsWith("grant");
    c[key] = c[key] || [];
    if (give && !c[key].includes(id) && c[key].length >= ROLE_MAX) return "too_many";
    if (c[key].includes(id) === give) return ""; /* already so */
    c[key] = c[key].filter((x) => x !== id); if (give) c[key].push(id);
    if (key === "hunters") c.approved = c.approved.filter((x) => x !== id); /* an approval is for the role it was given for */
    if (give && !c.names[id] && name) c.names[id] = plain(name, 40);
    this.audit(who, { grantHunter: "made hunter: ", revokeHunter: "no longer hunter: ", approve: "approved to see hunters: ", unapprove: "no longer approved to see hunters: ", grantFC: "granted FC to ", revokeFC: "revoked FC from ", grantAdmin: "made admin: ", revokeAdmin: "removed admin: ", grantLocator: "gave Locator to ", revokeLocator: "took Locator from " }[op] + (c.names[id] || "#" + id));
    return "";
  }
  opNow() { const o = this.cfg.op; return o && Date.now() - o.at < OP_MS ? o : null; }
  /* ---------- 0.17.3: fleet record ---------- */
  fleetEnd(f) { return f.t1 || (Date.now() - f.t0 >= FLEET_MAX_MS ? f.t0 + FLEET_MAX_MS : 0); } /* 0 = still up */
  fleetNow() { const f = this.cfg.fleet; if (!f) return null; const e = this.fleetEnd(f); return e && Date.now() - e > FLEET_KEEP_MS ? null : f; }
  fleetBrief() { const f = this.fleetNow(); return f ? { t0: f.t0, t1: this.fleetEnd(f), byName: f.byName, n: Object.keys(f.pilots).length, auto: !!f.auto, saved: f.auto && f.saved && f.saved !== "not_saved" ? f.saved : undefined } : null; }
  fleetFull() {
    const f = this.fleetNow(); if (!f) return null;
    return { t0: f.t0, t1: this.fleetEnd(f), byName: f.byName, endByName: f.endByName || "", peak: f.peak || 0, sys: f.sys.slice(),
      pilots: Object.entries(f.pilots).map(([id, p]) => ({ id: +id, name: p.n, ships: p.s.slice(), first: p.f, last: p.l, jumps: (p.j || []).map((x) => x.slice()) })).sort((a, b) => a.first - b.first) };
  }
  fleetPlace(f, members, now) { /* 0.17.8 (moved in 0.17.9): one EVE fleet member list -> ships, roster (as FLEET "eve"), record */
    const list = members.slice(0, FLEET_PILOTS), inFleet = new Set();
    let matched = 0, added = 0, placed = 0, ch = false;
    for (const m of list) {
      if (!m || !okInt(m.id, 1, 2147483647) || !okInt(m.ship, 1, 2147483647)) continue;
      const id = +m.id, ship = +m.ship, sys = okInt(m.sys, 30000000, 33000000) ? +m.sys : 0, own = this.roster.get(id);
      inFleet.add(id);
      if (own && !own.eve && own.hidden) continue; /* chose HIDDEN: never placed */
      if (own && !own.eve && now - own.at <= STALE_MS) { /* reports live: keep their own entry, only fill the ship */
        const p = f.pilots[id]; if (!p) continue;
        matched++;
        if (!p.s.includes(ship) && p.s.length < FLEET_SHIPS) { p.s.push(ship); added++; ch = true; }
        continue;
      }
      if (f.pilots[id]) matched++;
      const name = plain(m.name, 40) || this.cfg.names[id] || own && own.name || "";
      if (!name) continue;
      const e = { id, name, role: "fleet", locked: false, hidden: false, blue: null, sys, ship, note: "", at: now, eve: true };
      this.roster.set(id, e); placed++;
      const had = f.pilots[id] ? f.pilots[id].s.length : -1;
      if (this.fleetNote(e, now)) ch = true;
      if (f.pilots[id] && f.pilots[id].s.length > Math.max(had, 0)) added++;
    }
    for (const [id, e] of this.roster) if (e.eve && !inFleet.has(id)) this.roster.delete(id); /* left the fleet */
    return { matched, added, placed, ch };
  }
  /* ---------- 0.17.9: the server reads the EVE fleet itself ---------- */
  async fkAccess(id, k, scope = FK_SCOPE) { /* a fresh access token from the stored refresh token; keeps the new refresh token if EVE rotates it */
    const mem = (this.fkTok = this.fkTok || new Map()), hit = mem.get(id);
    if (hit && hit.exp > Date.now()) return hit.at;
    const rt = await fkOpen(this.env, id, k);
    const r = await fetch(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "User-Agent": UA }, body: "grant_type=refresh_token&refresh_token=" + encodeURIComponent(rt) + "&client_id=" + encodeURIComponent(k.cid) });
    let j = null; try { j = await r.json(); } catch (_) { j = null; }
    if (!r.ok || !j || !j.access_token) throw Object.assign(new Error(j && j.error === "invalid_grant" ? "revoked" : "login " + r.status), { kind: j && j.error === "invalid_grant" ? "revoked" : "net" });
    const who = await verifyToken(j.access_token, this.env, fetch);
    if (!who || who.id !== id) throw Object.assign(new Error("wrong_character"), { kind: "revoked" });
    if (!jwtScopes(j.access_token).includes(scope)) throw Object.assign(new Error(scope === FK_SCOPE ? "no_fleet_scope" : "no_permission"), { kind: "revoked" });
    if (j.refresh_token && j.refresh_token !== rt) { const box = await fkSeal(this.env, id, String(j.refresh_token)); k.c = box.c; k.iv = box.iv; k.rot = true; }
    mem.set(id, { at: j.access_token, exp: Date.now() + Math.max(60, (+j.expires_in || 1200) - 90) * 1000 });
    return j.access_token;
  }
  async dropKey(who, why) { /* 0.17.18 */
    const keys = (await this.state.storage.get("fk")) || {}; if (!keys[who.id]) return;
    delete keys[who.id]; await this.state.storage.put("fk", keys); (this.fkTok || new Map()).delete(who.id);
    this.audit(who, why); await this.save();
  }
  async fleetPull(f, now) { /* one read: the first key whose pilot is fleet boss places the fleet. 0.17.14: f = null means "watching":
       when a key holder is boss of an EVE fleet, the fleet record starts by itself. Returns { boss: { id, name, fid } | null, definite } */
    const keys = (await this.state.storage.get("fk")) || {}, st = (this.srvFleet = this.srvFleet || {});
    const ids = Object.keys(keys).sort((a, b) => (keys[b].ok || 0) - (keys[a].ok || 0)), why = [];
    let dirty = false, done = false, removed = false, definite = true, boss = null;
    for (const sid of ids) {
      const id = +sid, k = keys[sid];
      if (now - (k.used || k.set || 0) > FK_KEEP_MS) { delete keys[sid]; dirty = true; continue; }
      if (now - (k.corpAt || 0) > CORP_MS) { /* 0.17.18: is the key holder still in the corporation? (EVE down: asked again next time) */
        try {
          if (!isMember(await charInfo(id, fetch), this.env)) { delete keys[sid]; (this.fkTok || new Map()).delete(id); dirty = removed = true; this.audit({ id, name: k.name }, "fleet key removed (not in the corporation)"); why.push(k.name + ": not in the corporation, key removed"); continue; }
          k.corpAt = now; dirty = true;
        } catch (_) { /* next read */ }
      }
      if (done) continue;
      const h = { Accept: "application/json", "User-Agent": UA };
      try {
        h.Authorization = "Bearer " + await this.fkAccess(id, k);
        if (k.rot) { delete k.rot; dirty = true; }
        const r1 = await fetch(ESI + "/characters/" + id + "/fleet/", { headers: h });
        if (r1.status === 404) { why.push(k.name + ": not in a fleet"); continue; }
        if (!r1.ok) { definite = false; why.push(k.name + ": EVE " + r1.status); continue; }
        const j1 = await r1.json(), fid = +j1.fleet_id, bid = +j1.fleet_boss_id || 0;
        if (!okInt(fid, 1, Number.MAX_SAFE_INTEGER)) { why.push(k.name + ": no fleet"); continue; }
        if (bid && bid !== id) { why.push(k.name + ": not fleet boss"); continue; } /* 0.17.14: EVE names the boss; no member read needed */
        if (f && f.auto && f.fid && f.fid !== fid) { boss = { id, name: k.name, fid }; why.push(k.name + ": boss of a new fleet"); done = true; continue; } /* the old record ends first */
        const r2 = await fetch(ESI + "/fleets/" + fid + "/members/", { headers: h });
        if (r2.status === 403 || r2.status === 404) { why.push(k.name + ": not fleet boss"); continue; }
        if (!r2.ok) { definite = false; why.push(k.name + ": EVE " + r2.status); continue; }
        boss = { id, name: k.name, fid };
        if (!f) { f = await this.autoStart(boss, now); if (!f) { done = true; why.push(k.name + ": the last report is still being saved"); continue; } }
        const raw = await r2.json(), list = Array.isArray(raw) ? raw.slice(0, FLEET_PILOTS) : [];
        const names = (this.fkNames = this.fkNames || new Map()), need = list.map((x) => +x.character_id).filter((x) => x > 0 && !names.has(x) && !this.cfg.names[x]);
        for (let i = 0; i < need.length; i += 1000) {
          try { const rn = await fetch(ESI + "/universe/names/", { method: "POST", headers: { Accept: "application/json", "User-Agent": UA, "Content-Type": "application/json" }, body: JSON.stringify(need.slice(i, i + 1000)) }); if (rn.ok) for (const x of await rn.json()) if (x && x.category === "character") names.set(+x.id, plain(x.name, 40)); } catch (_) { /* names next minute */ }
        }
        if (names.size > 3000) names.clear();
        const members = list.map((x) => ({ id: +x.character_id, ship: +x.ship_type_id, sys: +x.solar_system_id || 0, name: names.get(+x.character_id) || "" }));
        const res = this.fleetPlace(f, members, now);
        if (res.ch && (res.added || now - (this.fleetSaved || 0) > FLEET_SAVE_MS)) { this.fleetSaved = now; await this.save(); }
        k.used = k.ok = now; dirty = true; done = true;
        this.srvFleet = { at: now, n: members.length, placed: res.placed, by: k.name, err: "" };
      } catch (e) {
        if (e && e.kind === "revoked") { delete keys[sid]; dirty = true; removed = true; this.audit({ id, name: k.name }, "fleet key removed (" + e.message + ")"); why.push(k.name + ": key no longer works, removed"); }
        else { definite = false; why.push(k.name + ": " + String(e && e.message || e).slice(0, 60)); }
      }
    }
    if (!done) this.srvFleet = { ...st, err: ids.length ? why.join("; ").slice(0, 300) : "no fleet key", errAt: now };
    else if (why.length && !this.srvFleet.at) this.srvFleet = { ...st, err: why.join("; ").slice(0, 300), errAt: now };
    if (dirty) await this.state.storage.put("fk", keys);
    if (removed) await this.save(); /* the audit line */
    return { boss, definite };
  }
  /* ---------- 0.17.14 (item 45): automatic fleet reports from the fleet boss's key ---------- */
  async autoStart(boss, now) { /* a key holder is boss of an EVE fleet and no fleet is up: the fleet record starts by itself */
    const old = this.cfg.fleet;
    if (old && old.auto && !old.saved) return null; /* still saving the last automatic report */
    this.cfg.fleet = { t0: now, t1: 0, by: boss.id, byName: boss.name, sys: [], pilots: {}, peak: 0, auto: true, fid: boss.fid, seen: now, miss: 0 };
    for (const e of this.roster.values()) if (now - e.at <= STALE_MS) this.fleetNote(e, now);
    this.audit({ id: boss.id, name: boss.name }, "fleet up (automatic: " + boss.name + " is boss of a fleet in EVE)");
    this.srvFleet = null; this.fleetSaved = now; await this.save();
    return this.cfg.fleet;
  }
  async autoSave(g, now) { /* an automatic fleet ended: save its report, or delete the record if nobody killed or died */
    g.tries = (g.tries || 0) + 1;
    const who = { id: g.by, name: g.byName }, t0 = Math.floor(g.t0 / 1000), t1 = Math.max(t0, Math.ceil(this.fleetEnd(g) / 1000));
    const from = t0 - 60, to = Math.min(t1 + 60, from + 12 * 3600);
    let kills = null;
    try { const r = await fetch(INTEL + "/api/v1/ours/full?from=" + from + "&to=" + to, { headers: { Accept: "application/json", "User-Agent": UA } }); if (r.ok) { const j = await r.json(); if (j && Array.isArray(j.kills)) kills = j.kills; } } catch (_) { /* next minute */ }
    if (!kills) {
      if (g.tries >= AUTO_TRIES) { g.saved = "not_saved"; this.audit(who, "automatic report not saved: the intel server could not be read (open Fleet report to save it by hand)"); }
      await this.save(); return;
    }
    const pil = new Set(Object.keys(g.pilots).map(Number)), sys = new Set(g.sys);
    const mine = kills.filter((k) => k && okInt(k.id, 1, 1e13) && +k.t >= from && +k.t <= to && (sys.has(+k.s) || (Array.isArray(k.v) && pil.has(+k.v[0])) || (Array.isArray(k.a) && k.a.some((x) => Array.isArray(x) && pil.has(+x[0])))));
    if (!mine.length) { this.audit(who, "stand down (automatic): no kills or losses, so no report was kept and the fleet record was deleted"); this.cfg.fleet = null; await this.save(); return; }
    const day = new Date(now).toISOString().slice(0, 10);
    if (!this.cfg.repDay || this.cfg.repDay.d !== day) this.cfg.repDay = { d: day, n: 0 };
    const rep = this.cfg.repDay.n < REP_DAY_MAX ? cleanReport({ t0, t1, kills: mine.map((k) => [+k.id, String(k.h || ""), Math.round(+k.isk || 0)]), sys: [...new Set(mine.map((k) => +k.s))], fleet: this.fleetFull() }, now) : null;
    if (!rep) { g.saved = "not_saved"; this.audit(who, "automatic report not saved (" + (this.cfg.repDay.n >= REP_DAY_MAX ? "daily limit" : "the numbers did not check out") + ")"); await this.save(); return; }
    rep.byName = g.byName;
    let j = null; try { const r = await this.env.ROOMS.get(this.env.ROOMS.idFromName("__reports")).fetch(new Request("https://room/rep-save", { method: "POST", body: JSON.stringify(rep) })); j = await r.json(); } catch (_) { j = null; }
    if (!j || !j.ok) { if (g.tries >= AUTO_TRIES) g.saved = "not_saved"; await this.save(); return; }
    g.saved = j.id; this.cfg.repDay.n++;
    this.cfg.autoReps = [{ id: j.id, t0: g.t0, t1: t1 * 1000, byName: g.byName, kills: rep.kills.length, pilots: rep.fleet ? rep.fleet.pilots.length : 0, at: now }].concat(this.cfg.autoReps || []).slice(0, 5);
    this.audit(who, "saved the battle report automatically (" + rep.kills.length + " kills and losses" + (rep.fleet ? ", fleet of " + rep.fleet.pilots.length : "") + ")");
    await this.save();
  }
  async alarm() { /* 0.17.9: every minute while a fleet is up. 0.17.14: every 2 minutes while the room holds a fleet key, to start fleets by themselves */
    if (await this.state.storage.get("loc")) return this.locAlarm(Date.now()); /* 0.17.20: the locator store */
    await this.load(); if (!this.cfg) return;
    const now = Date.now(), f0 = this.cfg.fleet, up = !!(f0 && !this.fleetEnd(f0));
    const haveKeys = Object.keys((await this.state.storage.get("fk")) || {}).length > 0;
    let res = { boss: null, definite: false };
    if (up || haveKeys) { try { res = await this.fleetPull(up ? f0 : null, now); } catch (e) { this.srvFleet = { ...(this.srvFleet || {}), err: String(e && e.message || e).slice(0, 120), errAt: now }; } }
    const g = this.cfg.fleet;
    if (g && g.auto && !this.fleetEnd(g)) { /* the EVE fleet is gone (or the key holder is no longer boss) for AUTO_MISS reads in a row: stand down */
      if (res.boss && res.boss.fid === g.fid) { g.seen = now; if (g.miss) { g.miss = 0; await this.save(); } }
      else if (res.definite) {
        g.miss = (g.miss || 0) + 1;
        if (g.miss >= AUTO_MISS) { g.t1 = Math.max(g.t0 + 1000, g.seen || g.t0); g.endByName = "automatic (the EVE fleet closed)"; this.audit({ id: g.by, name: g.byName }, "stand down (automatic: the EVE fleet closed; " + Object.keys(g.pilots).length + " pilots recorded)"); }
        await this.save();
      }
    }
    const h = this.cfg.fleet;
    if (h && h.auto && this.fleetEnd(h) && !h.saved) await this.autoSave(h, now);
    const k = this.cfg.fleet, stillUp = !!(k && !this.fleetEnd(k)), pending = !!(k && k.auto && this.fleetEnd(k) && !k.saved);
    const keysLeft = Object.keys((await this.state.storage.get("fk")) || {}).length > 0;
    if ((stillUp || pending || keysLeft) && this.state.storage.setAlarm) await this.state.storage.setAlarm(Date.now() + (stillUp || pending ? FK_EVERY_MS : FK_IDLE_MS));
  }
  fkWake() { if (this.state.storage.setAlarm) return this.state.storage.setAlarm(Date.now() + 2000); }
  fleetNote(e, now, jump) { /* a report while the fleet is up; returns true when something worth storing changed */
    const f = this.cfg.fleet; if (!f || this.fleetEnd(f)) return false;
    if (e.hidden) { if (!f.pilots[e.id]) return false; delete f.pilots[e.id]; return true; }
    let ch = false;
    if (e.sys && !f.sys.includes(e.sys) && f.sys.length < FLEET_SYS) { f.sys.push(e.sys); ch = true; }
    let p = f.pilots[e.id];
    if (!p) { if (Object.keys(f.pilots).length >= FLEET_PILOTS) return ch; p = f.pilots[e.id] = { n: e.name, s: [], f: now, l: now }; ch = true; }
    p.l = now;
    if (e.ship && !p.s.includes(e.ship) && p.s.length < FLEET_SHIPS) { p.s.push(e.ship); ch = true; }
    if (okInt(jump, f.t0, now + 120000) && e.sys) { /* 0.17.11: a jump after Fleet up, with the system the pilot reports now */
      p.j = p.j || [];
      if (!p.j.some((x) => x[0] === +jump) && p.j.length < FLEET_JUMPS) { p.j.push([+jump, e.sys]); ch = true; }
    }
    let live = 0; for (const x of this.roster.values()) if (!x.hidden && now - x.at <= STALE_MS) live++;
    if (live > (f.peak || 0)) { f.peak = live; ch = true; }
    return ch;
  }
  async discord(kind, text, who, room) { /* 0.17.0: returns { sent, why } */
    if (!this.cfg.hook) return { sent: false, why: "no_webhook" };
    const now = Date.now(); this.posts = this.posts.filter((t) => now - t < 3600000);
    if (this.posts.length >= ALERT_HOUR_MAX) return { sent: false, why: "hourly_limit" };
    const content = "**NØRTH-BLACK-OPS** · " + ALERT_KINDS[kind] + ": " + alertText(text) + " (" + alertText(who.name) + (room ? ", room " + room : "") + ")";
    let r; try { r = await fetch(this.cfg.hook, { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": UA }, body: JSON.stringify({ username: "NØRTH-BLACK-OPS", content: content.slice(0, 400), allowed_mentions: { parse: [] } }) }); } catch (_) { return { sent: false, why: "discord_unreachable" }; }
    this.posts.push(now);
    if (r.status === 404 || r.status === 401) { this.audit(who, "Discord refused the webhook (deleted?)"); await this.save(); return { sent: false, why: "webhook_refused" }; }
    if (!r.ok) return { sent: false, why: "discord_" + r.status };
    return { sent: true };
  }
  allowed(who) {
    if (this.isAdmin(who) || this.isFc(who)) return true;
    return this.cfg.rules.some((r) => r.on && ((r.kind === "char" && r.value === who.id) || (r.kind === "corp" && r.value === who.corp) || (r.kind === "alliance" && who.alliance && r.value === who.alliance)));
  }
  view(who, role) { /* the same rule in words, for the page's texts; what is sent is decided by sees() */
    const all = this.isLead(who);
    return { hunters: all || (role !== "fleet" && this.roles().approved.includes(who.id)), trouble: all || role === "hunter" ? "all" : "own", all };
  }
  async fetch(request) {
    const path = new URL(request.url).pathname.slice(1);
    if (path === "rep-get" || path === "rep-save") return this.reports(request, path); /* 0.17.4: only in the "__reports" object */
    if (path === "fb-add" || path === "fb-list" || path === "fb-del") return this.feedback(request, path); /* 0.17.7: only in "__feedback" */
    if (path === "card-put" || path === "card-get" || path === "card-img" || path === "card-list" || path === "card-del") return this.cards(request, path); /* 0.17.12: only in "__cards" */
    if (path === "link-put" || path === "link-get") return this.links(request, path); /* 0.17.17: only in "__links" */
    if (path === "loc" || path.startsWith("loc-")) return this.locatorStore(request, path); /* 0.17.20: only in "__locator" */
    if (path === "role-snap") { await this.load(); return this.out(this.roles()); } /* 0.17.19: only asked by other rooms (syncRoles), never from outside */
    this.keepAwake();
    let who; try { who = JSON.parse(request.headers.get("X-NBO-Who") || "null"); } catch (_) { who = null; }
    if (!who || !who.id) return this.out({ error: "not_found" }, 404);
    (this.lastWho = this.lastWho || new Map()).set(who.id, who);
    if (this.limited(who.id)) return this.out({ error: "slow_down" }, 429);
    if (path === "shared") { /* 0.17.2: the alliance-wide store lives in its own object ("__shared"; rooms cannot have that name) */
      const admin = request.headers.get("X-NBO-Shared-Admin") === "1", sq = new URL(request.url).searchParams;
      await this.noteSeen(who, sq.get("role"));
      if (sq.get("ping") === "1") return this.out({ ok: true });
      if (sq.get("seen") === "1") return admin ? this.out({ ok: true, ...(await this.seenList()) }) : this.out({ error: "not_found" }, 404);
      const cur = (await this.state.storage.get("shared")) || { ansi: "", harb: [], at: 0, byName: "" };
      if (request.method === "POST") {
        if (!admin) return this.out({ error: "not_found" }, 404);
        let b = {}; try { b = JSON.parse(await request.text() || "{}"); } catch (_) { return this.out({ error: "bad_body" }, 400); }
        const next = { ...cleanShared(b, cur), at: Date.now(), byName: who.name };
        await this.state.storage.put("shared", next);
        return this.out({ ok: true, admin, ...next });
      }
      return this.out({ ok: true, member: true, admin, ...cur }); /* 0.17.18: only a pilot of the corporation gets this far */
    }
    const keyHash = request.headers.get("X-NBO-KeyHash") || "";
    let body = {}; if (request.method === "POST") { try { body = JSON.parse(await request.text() || "{}"); } catch (_) { body = {}; } }
    await this.load();
    if (path === "gone") { /* 0.17.18: sent by the relay when a pilot is not (or no longer) in the corporation */
      this.roster.delete(who.id); this.viewers.delete(who.id);
      if (this.cfg) await this.dropKey(who, "fleet key removed (not in the corporation)");
      return this.out({ ok: true });
    }
    if (this.cfg && !this.watchChecked && this.state.storage.getAlarm) { this.watchChecked = true; try { if (!(await this.state.storage.getAlarm()) && Object.keys((await this.state.storage.get("fk")) || {}).length) await this.state.storage.setAlarm(Date.now() + 2000); } catch (_) { /* next request */ } } /* 0.17.14 */
    if (path === "create") {
      if (this.cfg || request.headers.get("X-NBO-Home") === "1") return this.out({ error: "not_found" }, 404); /* 0.17.10: N8RTH makes itself */
      const creators = String(request.headers.get("X-NBO-Creators") || "").split(",").map((s) => +s.trim()).filter(Boolean);
      if (!keyHash || !creators.length || !(creators.includes(who.corp) || creators.includes(who.alliance) || creators.includes(who.id))) return this.out({ error: "not_found" }, 404);
      this.cfg = { created: Date.now(), keyHash, names: { [who.id]: who.name },
        rules: [{ id: 1, kind: "corp", value: who.corp, name: "your corporation", on: true }], nextRule: 2,
        settings: {}, audit: [] };
      this.audit(who, "created the room; allow rule: corporation " + who.corp);
      await this.save();
      return this.out({ ok: true, created: true });
    }
    const home = request.headers.get("X-NBO-Home") === "1"; /* 0.17.10: the alliance room, no key */
    if (home) {
      const corps = list(request.headers.get("X-NBO-Corps")).map(Number).filter((x) => x > 0), adm = request.headers.get("X-NBO-Admins") || "";
      let ch = false;
      if (!this.cfg) { this.cfg = { created: Date.now(), home: true, keyHash: "", admins: [], fcs: [], hunters: [], approved: [], names: {}, rules: [], nextRule: 1, settings: {}, audit: [] }; this.audit(who, "the room N8RTH was created (first use)"); ch = true; }
      if (this.cfg.rules.some((r) => r.kind === "alliance")) { this.cfg.rules = this.cfg.rules.filter((r) => r.kind !== "alliance"); this.audit(who, "N8RTH is now for the corporation only (alliance rule removed)"); ch = true; } /* 0.17.18 */
      for (const a of corps) if (!this.cfg.rules.some((r) => r.kind === "corp" && r.value === a)) { this.cfg.rules.push({ id: this.cfg.nextRule++, kind: "corp", value: a, name: "the corporation", on: true }); ch = true; }
      if (listed(adm, who) && !this.cfg.admins.includes(who.id)) { this.cfg.admins.push(who.id); this.cfg.names[who.id] = who.name; this.audit(who, "is Admin of N8RTH (page Admin)"); ch = true; }
      if (ch) await this.save();
    }
    if (!this.cfg) return this.out({ error: "not_found" }, 404);
    const bad = (this.badKeys.get(who.id) || []).filter((t) => Date.now() - t < BAD_KEY_MS);
    if (bad.length >= BAD_KEY_MAX) return this.out({ error: "not_found" }, 404); /* locked: the right key does not help either */
    if (!home && (!keyHash || keyHash !== this.cfg.keyHash)) {
      bad.push(Date.now()); this.badKeys.set(who.id, bad); if (this.badKeys.size > 500) this.badKeys.delete(this.badKeys.keys().next().value);
      if (bad.length === BAD_KEY_MAX) { this.audit(who, "locked out for 15 minutes after " + BAD_KEY_MAX + " wrong room keys"); await this.save(); }
      return this.out({ error: "not_found" }, 404);
    }
    const now = Date.now();
    if (!home && !(await this.syncRoles(now))) return this.out({ error: "try_again" }, 503); /* 0.17.19 */
    if (path === "roles") { /* 0.17.19: N8RTH only; see roles() above for the list the page gets */
      if (!home || !this.isLead(who)) return this.out({ error: "not_found" }, 404);
      if (request.method === "POST") {
        const err = this.roleOp(who, String(body.op || ""), +body.id || 0, body.name);
        if (err) return this.out({ error: err }, err === "not_allowed" || err === "owner" ? 403 : 400);
        await this.save();
      }
      const R = this.roles(), owners = [...new Set([...list(this.env.SHARED_ADMINS).filter((x) => /^\d+$/.test(x)).map(Number), ...(this.owners || [])])], names = {};
      for (const id of [...owners, ...R.admins, ...R.fcs, ...R.hunters, ...R.approved, ...R.locators]) if (this.cfg.names[id]) names[id] = this.cfg.names[id];
      return this.out({ ok: true, me: { id: who.id, owner: this.isOwner(who), admin: this.isAdmin(who), fc: this.isFc(who) }, owners, ...R, names });
    }
    if (!this.allowed(who)) { /* 0.17.5: right key, not on the allow list: wait for an FC or Admin */
      this.cfg.waiting = this.cfg.waiting || {}; this.cfg.denied = this.cfg.denied || {};
      if ((this.cfg.denied[who.id] || 0) > now) return this.out({ error: "denied" }, 403);
      if (path === "leave") { if (this.cfg.waiting[who.id]) { delete this.cfg.waiting[who.id]; await this.save(); } return this.out({ ok: true }); }
      const w = this.cfg.waiting[who.id], wantRole = chosen(body.role || (body.report || {}).role || (w && w.role));
      if (!w || w.role !== wantRole || now - w.at > 3600000) {
        for (const [id, x] of Object.entries(this.cfg.waiting)) if (now - x.at > WAIT_MS) delete this.cfg.waiting[id];
        if (!w && Object.keys(this.cfg.waiting).length >= WAIT_MAX) return this.out({ error: "waiting_full" }, 403);
        this.cfg.waiting[who.id] = { name: who.name, corp: who.corp || 0, alliance: who.alliance || 0, role: wantRole, at: now };
        if (!w) this.audit(who, "asked to join (not on the allow list)");
        await this.save();
      }
      return this.out({ error: "waiting" }, 403);
    }
    if (this.cfg.names[who.id] !== who.name) { this.cfg.names[who.id] = who.name; await this.save(); }
    if (path === "leave") { this.roster.delete(who.id); return this.out({ ok: true }); }
    /* 0.13.1 "sync" = report (if body.report) + roster in ONE request: halves the Cloudflare free-plan request use */
    if (path === "report" || (path === "sync" && body.report && typeof body.report === "object")) {
      if (path === "sync") body = body.report;
      const sys = Number.isSafeInteger(+body.system) && +body.system > 0 ? +body.system : 0;
      const entry = { id: who.id, name: who.name, role: chosen(body.role), hidden: body.hidden === true, blue: Number.isSafeInteger(+body.blue) && body.blue !== null ? Math.min(Math.max(+body.blue, 0), now + 6 * 3600000) : null, sys, ship: Number.isSafeInteger(+body.ship) && +body.ship > 0 ? +body.ship : 0, note: String(body.note || "").slice(0, 80), at: now };
      this.roster.set(who.id, entry);
      if (this.cfg.fleet && !this.fleetEnd(this.cfg.fleet) && (this.fleetNote(entry, now, entry.hidden ? 0 : body.jump) || now - (this.fleetSaved || 0) > FLEET_SAVE_MS)) { this.fleetSaved = now; await this.save(); } /* 0.17.3 */
      if (path === "report") return this.out({ ok: true, role: this.roleOf(entry) }); /* 0.17.19: an extra character's page learns whether it is a hunter */
    }
    if (path === "roster" || path === "me" || path === "sync") {
      const mine = this.roster.get(who.id), myRole = this.roleOf({ id: who.id, role: mine && !mine.eve ? mine.role : new URL(request.url).searchParams.get("role") });
      const v = this.view(who, myRole), force = this.isAdmin(who) && new URL(request.url).searchParams.get("force") === "1";
      if (force && (!this.forceAt || now - (this.forceAt.get(who.id) || 0) > 600000)) { (this.forceAt = this.forceAt || new Map()).set(who.id, now); this.audit(who, "used \"see hidden pilots\""); await this.save(); }
      this.viewers.set(who.id, { at: now, role: myRole });
      const list = [];
      for (const e of this.roster.values()) {
        if (e.eve && now - e.at > EVE_DROP_MS) continue; /* 0.17.8: the fleet boss stopped reading the EVE fleet */
        const stl = now - e.at > (e.eve ? EVE_STALE_MS : STALE_MS);
        if (e.id === who.id) { list.push({ ...e, role: this.roleOf(e), stale: stl, me: true }); continue; }
        if (e.hidden && !force) continue;
        if (!this.sees(who.id, myRole, e)) continue; /* 0.17.19 */
        list.push({ ...e, role: this.roleOf(e), stale: stl });
      }
      /* who can see me: everyone polling now whose view includes my role */
      let canSee = 0; const kinds = new Set();
      if (mine && !mine.hidden) for (const [id, x] of this.viewers) {
        if (id === who.id || now - x.at > VIEWER_MS) continue;
        if (this.sees(id, this.roleOf({ id, role: x.role }), mine)) { canSee++; kinds.add(this.isAdmin({ id }) ? "Admin" : this.isFc({ id }) ? "FC" : x.role === "trouble" ? "Trouble maker" : "Hunter"); }
      }
      const lead = this.isFc(who) || this.isAdmin(who);
      let fk; if (lead) { const keys = (await this.state.storage.get("fk")) || {}; fk = { mine: !!keys[who.id], names: Object.values(keys).map((k) => k.name).slice(0, FK_MAX), srv: this.srvFleet || null, auto: (this.cfg.autoReps || []).slice(0, 3) }; } /* 0.17.9 */
      return this.out({ ok: true, now, fk, op: this.opNow(), fleet: this.fleetBrief(), waiting: lead ? this.waitList(now) : undefined, me: { id: who.id, name: who.name, admin: this.isAdmin(who), fc: this.isFc(who), sharing: !!mine, hidden: !!(mine && mine.hidden), role: myRole, roleLock: myRole === "hunter" ? "hunter" : null, approved: this.roles().approved.includes(who.id), locator: this.isLocator(who) || undefined, view: v, force },
        whoSees: { count: canSee, kinds: [...kinds], fcView: true, hidden: !!(mine && mine.hidden) }, roster: list });
    }
    if (path === "op") { /* 0.17.0: FC/Admin set or clear the shared op (target + planned jump route; system IDs only) */
      if (!this.isFc(who) && !this.isAdmin(who)) return this.out({ error: "not_found" }, 404);
      const okId = (x) => Number.isSafeInteger(+x) && +x >= 30000000 && +x < 33000000;
      if (body.clear === true) { this.cfg.op = null; this.audit(who, "cleared the shared op"); }
      else {
        if (!okId(body.target)) return this.out({ error: "bad_target" }, 400);
        const route = Array.isArray(body.route) ? body.route.filter(okId).map(Number).slice(0, 60) : [];
        this.cfg.op = { target: +body.target, route, ship: String(body.ship || "").slice(0, 30), by: who.id, byName: who.name, at: now };
        this.audit(who, "set the shared op (target and " + route.length + "-system route)");
      }
      await this.save();
      return this.out({ ok: true, op: this.opNow() });
    }
    if (path === "fleetkey") { /* 0.17.9: FC/Admin give (or stop) a fleet-only EVE key so the server reads their fleet */
      if (!this.isFc(who) && !this.isAdmin(who)) return this.out({ error: "not_found" }, 404);
      if (request.method !== "POST") return this.out({ error: "not_found" }, 404);
      const keys = (await this.state.storage.get("fk")) || {};
      if (body.stop === true) { if (keys[who.id]) { delete keys[who.id]; await this.state.storage.put("fk", keys); (this.fkTok || new Map()).delete(who.id); this.audit(who, "stopped the server reading their EVE fleet"); await this.save(); } return this.out({ ok: true, fk: false }); }
      const rt = String(body.rt || ""), cid = String(body.cid || "");
      if (rt.length < 8 || rt.length > 2000 || !list(this.env.CLIENT_IDS).map((x) => x.toLowerCase()).includes(cid.toLowerCase())) return this.out({ error: "bad_key" }, 400);
      if (!keys[who.id] && Object.keys(keys).length >= FK_MAX) return this.out({ error: "too_many_keys" }, 403);
      let box; try { box = await fkSeal(this.env, who.id, rt); } catch (_) { return this.out({ error: "not_set_up" }, 503); }
      const k = { name: who.name, cid, ...box, set: now, used: now };
      (this.fkTok || new Map()).delete(who.id);
      try { await this.fkAccess(who.id, k); } catch (e) { return this.out({ error: e && e.kind === "revoked" ? String(e.message) : "eve_unreachable" }, e && e.kind === "revoked" ? 400 : 503); }
      delete k.rot; keys[who.id] = k; await this.state.storage.put("fk", keys);
      this.audit(who, "let the server read their EVE fleet"); await this.save();
      await this.fkWake(); /* 0.17.14: watch for a fleet at once (and read it if one is up) */
      return this.out({ ok: true, fk: true });
    }
    if (path === "fleet") { /* 0.17.3: FC/Admin: "up" starts a fleet record, "down" ends it, "forget" deletes it; GET reads it */
      if (!this.isFc(who) && !this.isAdmin(who)) return this.out({ error: "not_found" }, 404);
      if (request.method === "POST") {
        const act = String(body.action || ""), f = this.fleetNow();
        if (act === "up") {
          this.cfg.fleet = { t0: now, t1: 0, by: who.id, byName: who.name, sys: [], pilots: {}, peak: 0 };
          for (const e of this.roster.values()) if (now - e.at <= STALE_MS) this.fleetNote(e, now); /* pilots already reporting count from the start */
          this.audit(who, "fleet up" + (f && !this.fleetEnd(f) ? " (the fleet before it was ended)" : ""));
          this.srvFleet = null; await this.fkWake(); /* 0.17.9 */
        } else if (act === "down") {
          if (!f || this.fleetEnd(f)) return this.out({ error: "no_fleet" }, 400);
          f.t1 = now; f.endByName = who.name; this.audit(who, "stand down (" + Object.keys(f.pilots).length + " pilots recorded)");
        } else if (act === "ships") { /* 0.17.6 + 0.17.8: the fleet boss's EVE fleet list: fill ships, and place members who do not report */
          if (!f || this.fleetEnd(f)) return this.out({ error: "no_fleet" }, 400);
          const res = this.fleetPlace(f, Array.isArray(body.members) ? body.members : [], now);
          if (res.ch && (res.added || now - (this.fleetSaved || 0) > FLEET_SAVE_MS)) { this.fleetSaved = now; await this.save(); }
          return this.out({ ok: true, matched: res.matched, added: res.added, placed: res.placed, fleet: this.fleetFull() });
        } else if (act === "forget") {
          if (!this.cfg.fleet) return this.out({ ok: true, fleet: null });
          this.cfg.fleet = null; this.audit(who, "forgot the fleet record");
        } else return this.out({ error: "bad_action" }, 400);
        this.fleetSaved = now; await this.save();
      } else if (this.cfg.fleet && !this.fleetNow()) { this.cfg.fleet = null; await this.save(); } /* expired: drop it from storage */
      return this.out({ ok: true, fleet: this.fleetFull() });
    }
    if (path === "rep") { /* 0.17.4: FC/Admin save a finished battle report (public link, 90 days) */
      if (!this.isFc(who) && !this.isAdmin(who)) return this.out({ error: "not_found" }, 404);
      const day = new Date(now).toISOString().slice(0, 10);
      if (!this.cfg.repDay || this.cfg.repDay.d !== day) this.cfg.repDay = { d: day, n: 0 };
      if (this.cfg.repDay.n >= REP_DAY_MAX) return this.out({ error: "daily_limit", max: REP_DAY_MAX }, 429);
      const rep = cleanReport(body, now); if (!rep) return this.out({ error: "bad_report" }, 400);
      rep.byName = who.name;
      const r = await this.env.ROOMS.get(this.env.ROOMS.idFromName("__reports")).fetch(new Request("https://room/rep-save", { method: "POST", body: JSON.stringify(rep) }));
      let j = null; try { j = await r.json(); } catch (_) { j = null; }
      if (!j || !j.ok) return this.out({ error: "store_failed" }, 500);
      this.cfg.repDay.n++; this.audit(who, "saved a battle report (" + rep.kills.length + " kills" + (rep.fleet ? ", fleet of " + rep.fleet.pilots.length : "") + ")"); await this.save();
      return this.out({ ok: true, id: j.id, until: j.until });
    }
    if (path === "wait") { /* 0.17.5: FC/Admin approve or deny pilots waiting to join */
      if (!this.isFc(who) && !this.isAdmin(who)) return this.out({ error: "not_found" }, 404);
      if (request.method === "POST") {
        const id = +body.id || 0, w = (this.cfg.waiting || {})[id];
        if (!w) return this.out({ error: "not_waiting" }, 400);
        delete this.cfg.waiting[id];
        if (body.op === "approve") {
          this.cfg.rules.push({ id: this.cfg.nextRule++, kind: "char", value: id, name: w.name, on: true });
          this.cfg.names[id] = w.name;
          this.audit(who, "let in " + w.name + " (allow rule for the character)");
        } else if (body.op === "deny") {
          this.cfg.denied = this.cfg.denied || {}; this.cfg.denied[id] = now + DENY_MS;
          for (const [x, t] of Object.entries(this.cfg.denied)) if (t < now) delete this.cfg.denied[x];
          this.audit(who, "turned away " + w.name + " (24 hours)");
        } else return this.out({ error: "bad_op" }, 400);
        await this.save();
      }
      return this.out({ ok: true, waiting: this.waitList(now) });
    }
    if (path === "alert") { /* 0.17.0: FC/Admin pages ask the room to post an alert to its Discord webhook */
      if (!this.isFc(who) && !this.isAdmin(who)) return this.out({ error: "not_found" }, 404);
      const kind = Object.prototype.hasOwnProperty.call(ALERT_KINDS, body.kind) && body.kind !== "test" ? body.kind : null;
      if (!kind) return this.out({ error: "bad_kind" }, 400);
      if (!((this.cfg.settings.discord || {})[kind] ?? true)) return this.out({ ok: true, sent: false, why: "switched_off" });
      const k = kind + ":" + String(body.key || "").slice(0, 60), last = this.sent.get(k) || 0;
      if (now - last < ALERT_SAME_MS) return this.out({ ok: true, sent: false, why: "already_sent" });
      const res = await this.discord(kind, body.text, who, request.headers.get("X-NBO-Room") || "");
      if (res.sent) { this.sent.set(k, now); if (this.sent.size > 300) this.sent.delete(this.sent.keys().next().value); }
      return this.out({ ok: true, ...res });
    }
    if (path === "admin") {
      if (!this.isAdmin(who)) return this.out({ error: "not_found" }, 404);
      if (request.method === "GET") return this.out({ ok: true, rules: this.cfg.rules, admins: [], fcs: [], members: [], settings: { ...this.cfg.settings, ...OLD_SETTINGS }, hook: !!this.cfg.hook, audit: this.cfg.audit.slice(0, 50) }); /* never locations; never the webhook address */
      const op = String(body.op || ""), id = +body.id || 0, nm = (x) => this.cfg.names[x] || "#" + x;
      if (op === "addRule") {
        const kind = ["char", "corp", "alliance"].includes(body.kind) ? body.kind : null, value = Number.isSafeInteger(+body.value) && +body.value > 0 ? +body.value : 0;
        if (!kind || !value) return this.out({ error: "bad_rule" }, 400);
        this.cfg.rules.push({ id: this.cfg.nextRule++, kind, value, name: String(body.name || "").slice(0, 60), on: true }); this.audit(who, "added allow rule " + kind + " " + value + (body.name ? " (" + String(body.name).slice(0, 60) + ")" : ""));
      } else if (op === "delRule" || op === "toggleRule") {
        const r = this.cfg.rules.find((x) => x.id === id); if (!r) return this.out({ error: "no_rule" }, 400);
        if (op === "delRule") this.cfg.rules = this.cfg.rules.filter((x) => x.id !== id); else r.on = !r.on;
        this.audit(who, (op === "delRule" ? "removed" : r.on ? "switched on" : "switched off") + " allow rule " + r.kind + " " + r.value);
      } else if (op === "setHook") { /* 0.17.0 */
        const u = String(body.url || "").trim(); if (!HOOK_RE.test(u)) return this.out({ error: "bad_webhook" }, 400);
        this.cfg.hook = u; this.audit(who, "set the Discord webhook");
      } else if (op === "clearHook") { this.cfg.hook = ""; this.audit(who, "removed the Discord webhook"); }
      else if (op === "testHook") {
        const res = await this.discord("test", "the room's Discord alerts work", who, request.headers.get("X-NBO-Room") || "");
        return this.out({ ok: true, ...res });
      } else if (op === "discord") {
        const d = this.cfg.settings.discord = this.cfg.settings.discord || {};
        for (const k of ["trouble", "camp", "ready"]) if (typeof body[k] === "boolean" && (d[k] ?? true) !== body[k]) { d[k] = body[k]; this.audit(who, "Discord alert \"" + ALERT_KINDS[k] + "\": " + (body[k] ? "ON" : "OFF")); }
      } else if (op === "rotateKey" && this.cfg.home) { return this.out({ error: "no_key_room" }, 400); /* 0.17.10: N8RTH has no key */
      } else if (op === "rotateKey") {
        const key = String(body.key || ""); if (key.length < 8 || key.length > 100) return this.out({ error: "bad_key" }, 400);
        this.cfg.keyHash = await sha256("nbo-room:" + (request.headers.get("X-NBO-Room") || "") + ":" + key); this.roster.clear(); this.viewers.clear(); this.audit(who, "rotated the room key (everyone must use the new key)");
      } else return this.out({ error: "bad_op" }, 400);
      /* anyone no longer allowed is removed from the roster at once */
      for (const [cid] of this.roster) if (!this.stillAllowed(cid)) this.roster.delete(cid);
      await this.save();
      return this.out({ ok: true });
    }
    return this.out({ error: "not_found" }, 404);
  }
  async reports(request, path) { /* 0.17.4: the saved-report store ("__reports"); rep-save is only called by a room, never from outside */
    const now = Date.now();
    if (path === "rep-get") {
      const id = new URL(request.url).searchParams.get("id") || "";
      const r = /^[A-Za-z0-9_-]{16}$/.test(id) ? await this.state.storage.get("rep:" + id) : null;
      if (!r || now - r.at > REP_KEEP_MS) return this.out({ error: "not_found" }, 404);
      return this.out({ ok: true, id, ...r, until: r.at + REP_KEEP_MS });
    }
    let rep; try { rep = JSON.parse(await request.text()); } catch (_) { return this.out({ error: "bad_body" }, 400); }
    const id = repId(), gone = [], idx = ((await this.state.storage.get("idx")) || []).filter(([x, at]) => { const keep = now - at <= REP_KEEP_MS; if (!keep) gone.push(x); return keep; });
    while (idx.length >= REP_TOTAL) gone.push(idx.shift()[0]);
    for (const x of gone) await this.state.storage.delete("rep:" + x);
    idx.push([id, now]);
    await this.state.storage.put("rep:" + id, { ...rep, at: now });
    await this.state.storage.put("idx", idx);
    return this.out({ ok: true, id, until: now + REP_KEEP_MS });
  }
  async links(request, path) { /* 0.17.17: the "__links" store; only reached through linkMake() and linkRead() above */
    const now = Date.now(), st = this.state.storage;
    if (path === "link-get") {
      const id = new URL(request.url).searchParams.get("id") || "", o = /^[A-Za-z0-9]{10}$/.test(id) ? await st.get("l:" + id) : null;
      return o && now - o.at <= LINK_KEEP_MS ? this.out({ src: o.src }) : this.out({ error: "not_found" }, 404);
    }
    let src = ""; try { src = String(JSON.parse(await request.text()).src || ""); } catch (_) { src = ""; }
    if (!src) return this.out({ error: "bad_body" }, 400);
    if (!this.linkSalt) {
      this.linkSalt = await st.get("salt");
      if (!this.linkSalt) { this.linkSalt = [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, "0")).join(""); await st.put("salt", this.linkSalt); }
    }
    const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", h = await sha256(this.linkSalt + ":" + src);
    let id = ""; for (let i = 0; i < 10; i++) id += A[parseInt(h.slice(i * 4, i * 4 + 4), 16) % 62];
    const old = await st.get("l:" + id);
    if (old && now - old.at <= LINK_KEEP_MS) {
      if (old.src !== src) return this.out({ error: "try_later" }, 503); /* two links, one code: practically impossible, never show the wrong fight */
      if (now - old.at > DAY_MS) await st.put("l:" + id, { src, at: now }); /* still in use: 90 days from now */
      return this.out({ ok: true, id });
    }
    const ip = request.headers.get("X-NBO-Link-Ip") || "none", rl = (this.linkRate = this.linkRate || new Map());
    const hits = (rl.get(ip) || []).filter((t) => now - t < DAY_MS), day = Math.floor(now / DAY_MS);
    let meta = (await st.get("meta")) || { day, n: 0, swept: 0 }; if (meta.day !== day) meta = { ...meta, day, n: 0 };
    if (hits.filter((t) => now - t < 600000).length >= LINK_IP_10 || hits.length >= LINK_IP_DAY || meta.n >= LINK_DAY_ALL) return this.out({ error: "slow_down" }, 429);
    hits.push(now); rl.set(ip, hits); if (rl.size > 2000) rl.delete(rl.keys().next().value);
    if (now - meta.swept > DAY_MS) { await this.sweepLinks(now); meta.swept = now; }
    meta.n++; await st.put("l:" + id, { src, at: now }); await st.put("meta", meta);
    return this.out({ ok: true, id });
  }
  async sweepLinks(now) { /* at most once a day: forget links older than 90 days, then the oldest above LINK_TOTAL */
    const st = this.state.storage, live = []; let after = "";
    for (;;) {
      const page = await st.list({ prefix: "l:", limit: 1000, ...(after ? { startAfter: after } : {}) });
      for (const [k, o] of page) { after = k; if (now - o.at > LINK_KEEP_MS) await st.delete(k); else live.push([k, o.at]); }
      if (page.size < 1000) break;
    }
    live.sort((a, b) => a[1] - b[1]); for (const [k] of live.slice(0, Math.max(0, live.length - LINK_TOTAL))) await st.delete(k);
  }
  async cards(request, path) { /* 0.17.12: the "__cards" store; only reached through card() and cardPage() above */
    const now = Date.now();
    if (path === "card-get") {
      const id = new URL(request.url).searchParams.get("id") || "";
      const c = /^[A-Za-z0-9_-]{16}$/.test(id) ? await this.state.storage.get("card:" + id) : null;
      if (!c || now - c.at > CARD_KEEP_MS) return this.out({ error: "not_found" }, 404);
      return this.out(c);
    }
    if (path === "card-img") {
      const id = new URL(request.url).searchParams.get("id") || "", c = /^[A-Za-z0-9_-]{16}$/.test(id) ? await this.state.storage.get("card:" + id) : null;
      const img = c && c.img && now - c.at <= CARD_KEEP_MS ? await this.state.storage.get("img:" + id) : null;
      return img ? this.out({ img }) : this.out({ error: "not_found" }, 404);
    }
    if (path === "card-list") { /* 0.17.16: newest 100 cards with a picture, for the page Admin */
      const ii = ((await this.state.storage.get("iidx")) || []).filter(([, at]) => now - at <= CARD_KEEP_MS).slice(-100).reverse(), cards = [];
      for (const [x, at] of ii) { const o = await this.state.storage.get("card:" + x); if (o && o.img) cards.push({ id: x, at, src: o.src, sysN: o.sysN, shipN: o.shipN, k: o.k, l: o.l, loss: !!o.loss }); }
      return this.out({ ok: true, cards });
    }
    if (path === "card-del") { /* the picture goes; the card stays and shows the ship picture */
      const id = new URL(request.url).searchParams.get("id") || "", o = /^[A-Za-z0-9_-]{16}$/.test(id) ? await this.state.storage.get("card:" + id) : null;
      if (!o || !o.img) return this.out({ error: "not_found" }, 404);
      o.img = false; await this.state.storage.put("card:" + id, o); await this.state.storage.delete("img:" + id);
      await this.state.storage.put("iidx", ((await this.state.storage.get("iidx")) || []).filter(([x]) => x !== id));
      return this.out({ ok: true });
    }
    let c, pic; try { const b = JSON.parse(await request.text()); c = b.card; pic = typeof b.img === "string" && b.img ? b.img : ""; } catch (_) { return this.out({ error: "bad_body" }, 400); }
    if (!c || typeof c !== "object") return this.out({ error: "bad_body" }, 400);
    delete c.at; delete c.img; const id = (await sha256("nbo-card:" + JSON.stringify(c))).slice(0, 16); /* the same numbers give the same card */
    const ip = request.headers.get("X-NBO-Card-Ip") || "none", pr = (this.picRate = this.picRate || new Map());
    const addImg = async (card) => { /* keep at most CARD_IMG_TOTAL pictures and CARD_IMG_DAY_ALL new ones a day; a card without one shows the ship */
      if (!pic) return card;
      const ph = (pr.get(ip) || []).filter((t) => now - t < 86400000); if (ph.length >= CARD_IMG_IP_DAY) return card; /* 0.17.16 (S1) */
      ph.push(now); pr.set(ip, ph); if (pr.size > 2000) pr.delete(pr.keys().next().value);
      const ii = (await this.state.storage.get("iidx")) || [], live = []; for (const [x, at] of ii) { if (now - at <= CARD_KEEP_MS && x !== id) live.push([x, at]); }
      if (live.filter(([, at]) => now - at < 86400000).length >= CARD_IMG_DAY_ALL) return card;
      while (live.length >= CARD_IMG_TOTAL) { const [x] = live.shift(); await this.state.storage.delete("img:" + x); const o = await this.state.storage.get("card:" + x); if (o) { o.img = false; await this.state.storage.put("card:" + x, o); } }
      live.push([id, now]); await this.state.storage.put("img:" + id, pic); await this.state.storage.put("iidx", live);
      return { ...card, img: true };
    };
    const old = await this.state.storage.get("card:" + id);
    if (old && now - old.at <= CARD_KEEP_MS) { if (!old.img && pic) await this.state.storage.put("card:" + id, await addImg(old)); return this.out({ ok: true, id }); }
    const rl = (this.cardRate = this.cardRate || new Map());
    const all = (await this.state.storage.get("cidx")) || [], idx = all.filter(([, at]) => now - at <= CARD_KEEP_MS);
    for (const [x, at] of all) if (now - at > CARD_KEEP_MS) { await this.state.storage.delete("card:" + x); await this.state.storage.delete("img:" + x); } /* forgotten after 90 days */
    const hits = (rl.get(ip) || []).filter((t) => now - t < 86400000), day = idx.filter(([, at]) => now - at < 86400000).length;
    if (hits.filter((t) => now - t < 600000).length >= CARD_IP_10 || hits.length >= CARD_IP_DAY || day >= CARD_DAY_ALL) return this.out({ error: "slow_down" }, 429);
    hits.push(now); rl.set(ip, hits); if (rl.size > 2000) rl.delete(rl.keys().next().value);
    while (idx.length >= CARD_TOTAL) { /* 0.17.16 (S5): cards of saved reports (rep=) go last */
      let j = idx.findIndex((e) => !e[2]); if (j < 0) j = 0; const [x] = idx.splice(j, 1)[0];
      await this.state.storage.delete("card:" + x); await this.state.storage.delete("img:" + x); }
    idx.push(/^rep=/.test(String(c.src)) ? [id, now, 1] : [id, now]);
    await this.state.storage.put("card:" + id, await addImg({ ...c, at: now })); await this.state.storage.put("cidx", idx);
    return this.out({ ok: true, id });
  }
  async feedback(request, path) { /* 0.17.7: the "__feedback" store; only reached through feedback() above */
    const now = Date.now(), url = new URL(request.url);
    const all = (await this.state.storage.get("fbidx")) || [], fresh = all.filter(([, at]) => now - at <= FB_KEEP_MS);
    if (path === "fb-add") for (const [x, at] of all) if (now - at > FB_KEEP_MS) await this.state.storage.delete("fb:" + x); /* forgotten after 90 days */
    if (path === "fb-list") {
      const notes = [];
      for (const [id] of fresh.slice().reverse()) { const n = await this.state.storage.get("fb:" + id); if (n) notes.push({ id, ...n }); }
      return this.out({ ok: true, notes });
    }
    if (path === "fb-del") {
      const id = url.searchParams.get("id") || "";
      if (!/^[A-Za-z0-9_-]{16}$/.test(id) || !fresh.some(([x]) => x === id)) return this.out({ error: "not_found" }, 404);
      await this.state.storage.delete("fb:" + id); await this.state.storage.put("fbidx", fresh.filter(([x]) => x !== id));
      return this.out({ ok: true });
    }
    let b; try { b = JSON.parse(await request.text() || "{}"); } catch (_) { return this.out({ error: "bad_body" }, 400); }
    const text = String((b && b.text) || "").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").trim().slice(0, FB_TEXT);
    if (text.length < 2) return this.out({ error: "empty" }, 400);
    const ip = request.headers.get("X-NBO-Fb-Ip") || "none", rl = (this.fbRate = this.fbRate || new Map());
    const hits = (rl.get(ip) || []).filter((t) => now - t < 86400000);
    let who = null; try { who = JSON.parse(request.headers.get("X-NBO-Fb-Who") || "null"); } catch (_) { who = null; }
    const anon = !who, day = fresh.filter((e) => e[2] && now - e[1] < 86400000).length; /* 0.17.16 (S12): the day limit counts notes without a name only */
    if (hits.filter((t) => now - t < 600000).length >= FB_IP_10 || hits.length >= FB_IP_DAY || (anon && day >= FB_DAY_ALL)) return this.out({ error: "slow_down" }, 429);
    hits.push(now); rl.set(ip, hits); if (rl.size > 2000) rl.delete(rl.keys().next().value);
    const note = { at: now, text, page: plain(b.page, 20), ver: /^\d+\.\d+\.\d+$/.test(String(b.ver || "")) ? String(b.ver) : "", name: who ? plain(who.name, 40) : "", cid: who && okInt(who.id, 1, 2147483647) ? +who.id : 0 };
    const id = repId(), idx = fresh;
    while (idx.length >= FB_TOTAL) { let j = idx.findIndex((e) => e[2]); if (j < 0) j = 0; const [old] = idx.splice(j, 1)[0]; await this.state.storage.delete("fb:" + old); } /* 0.17.16 (S12): notes without a name go first */
    idx.push(anon ? [id, now, 1] : [id, now]);
    await this.state.storage.put("fb:" + id, note); await this.state.storage.put("fbidx", idx);
    return this.out({ ok: true });
  }
  /* ---------- 0.17.20: the "__locator" store ---------- */
  async locLoad() { if (!this.loc) { this.loc = (await this.state.storage.get("loc")) || { t: {} }; this.lk = (await this.state.storage.get("lk")) || {}; } }
  async locSave() { await this.state.storage.put("loc", this.loc); }
  async lkSave() { await this.state.storage.put("lk", this.lk); }
  async locSeen(id, x, now) { /* one sighting { t (ms), sys, how: locate | kill | loss, ship, st, mates } of a listed target. true = something new */
    const T = this.loc.t[id]; if (!T || !okSys(x.sys) || !(x.t > now - LOC_KEEP_MS && x.t < now + 600000)) return false;
    const h = ((await this.state.storage.get("h:" + id)) || []).filter((e) => e[0] > now - LOC_KEEP_MS);
    if (h.some((e) => e[0] === x.t && e[1] === x.sys)) return false;
    const ship = okInt(x.ship, 1, 2147483647) && !PODS.includes(+x.ship) ? +x.ship : 0;
    h.push([x.t, +x.sys, x.how, ship, x.st ? 1 : 0]); h.sort((a, b) => b[0] - a[0]); h.length = Math.min(h.length, LOC_HIST);
    await this.state.storage.put("h:" + id, h);
    if (Array.isArray(x.mates) && x.mates.length) { /* 0.17.21: who was on that kill with them */
      const m = ((await this.state.storage.get("m:" + id)) || []).filter((e) => e[0] > now - LOC_KEEP_MS); m.push([x.t, [...new Set(x.mates.map(Number))].filter((c) => okInt(c, 1, 2147483647) && c !== +id).slice(0, LOC_GANG)]);
      m.sort((a, b) => b[0] - a[0]); m.length = Math.min(m.length, LOC_HIST); await this.state.storage.put("m:" + id, m);
    }
    if (x.t > (T.at || 0)) { T.at = x.t; T.sys = +x.sys; T.how = x.how; T.st = x.st ? 1 : 0; }
    if (ship && x.t > (T.shipAt || 0)) { T.ship = ship; T.shipAt = x.t; T.shipHow = x.how; }
    if (ship && ship === T.want) { if (x.how === "loss" && x.t > (T.dead || 0) && x.t >= T.shipAt - (T.shipHow === "hand" ? LOC_FRESH_MS : 0)) T.dead = x.t; else if (x.how !== "loss" && T.dead && x.t > T.dead) T.dead = 0; } /* seen in a new one: hunt on */
    return true;
  }
  async locFind(b) { /* { id } or { name } -> { id, name } at EVE; null = no such pilot */
    const post = async (p, d) => { const r = await fetch(ESI + p, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json", "User-Agent": UA }, body: JSON.stringify(d) }); if (r.status === 404) return null; if (!r.ok) throw new Error("esi " + r.status); return r.json(); };
    if (okInt(b.id, 1, 2147483647)) { const j = await post("/universe/names/", [+b.id]), x = (j || []).find((e) => +e.id === +b.id && e.category === "character"); return x ? { id: +x.id, name: plain(x.name, 40) } : null; }
    const name = plain(b.name, 40); if (name.length < 3) return null;
    const j = await post("/universe/ids/", [name]), x = ((j && j.characters) || [])[0]; return x ? { id: +x.id, name: plain(x.name, 40) } : null;
  }
  async locKill(id, kid, hash, now) { /* one public killmail, read at EVE. Returns its time, or 0 when it is not about them */
    const q = await fetch(ESI + "/killmails/" + kid + "/" + hash + "/", { headers: { Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(6000) }); if (!q.ok) throw new Error("esi " + q.status);
    const k = await q.json(), v = k.victim || {}, A = k.attackers || [], a = A.find((y) => +y.character_id === +id), lost = +v.character_id === +id, t = Date.parse(k.killmail_time);
    if (lost || a) await this.locSeen(id, { t, sys: +k.solar_system_id, how: lost ? "loss" : "kill", ship: +(lost ? v : a).ship_type_id || 0, mates: !lost && A.length <= LOC_GANG ? A.map((y) => y.character_id) : [] }, now);
    return t || 0;
  }
  async locPast(id, now) { /* a new target: the newest public killmails at once, so there is something to show; the older ones are read bit by bit (locBack). true = the list was read */
    let L; try { const r = await fetch("https://zkillboard.com/api/characterID/" + id + "/", { headers: { Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(6000) }); if (!r.ok) return false; L = await r.json(); } catch (_) { return false; }
    const q = (Array.isArray(L) ? L : []).slice(0, LOC_BACK).map((z) => [+z.killmail_id, String((z.zkb || {}).hash || "")]).filter(([k, h]) => okInt(k, 1, 1e13) && /^[0-9a-f]{40}$/i.test(h));
    for (const [k, h] of q.splice(0, 5)) { try { await this.locKill(id, k, h, now); } catch (_) { /* the live feed fills it in */ } }
    if (q.length) await this.state.storage.put("q:" + id, q); else await this.state.storage.delete("q:" + id);
    this.loc.t[id].back = q.length; return true;
  }
  async locBack(now, room) { /* 0.17.21: older killmails, a few per run, until 90 days back; then "back" is 0 */
    for (const T of Object.values(this.loc.t)) {
      if (room <= 0) return;
      if (T.back === undefined) { room -= 6; if (!(await this.locPast(T.id, now))) { T.back = -1; T.retry = now + LOC_FRESH_MS; } else delete T.retry; continue; }
      if (!T.back) continue;
      let q = (await this.state.storage.get("q:" + T.id)) || [], bad = 0;
      while (q.length && room > 0 && bad < 3) {
        room--; try { const t = await this.locKill(T.id, q[0][0], q[0][1], now); q.shift(); if (t && t < now - LOC_KEEP_MS) q = []; } catch (_) { bad++; q.push(q.shift()); }
      }
      if (bad >= 3) { T.miss = (T.miss || 0) + 1; if (T.miss >= 5) q = []; } else delete T.miss; /* EVE keeps failing: enough, the live feed goes on */
      T.back = q.length; if (q.length) await this.state.storage.put("q:" + T.id, q); else await this.state.storage.delete("q:" + T.id);
    }
  }
  async locHabits(id, h, now) { /* usual hours (distinct hours with a kill or loss), home systems (distinct days seen there), company */
    const hours = new Array(24).fill(0), slots = new Set(), days = new Map(), n = new Map(); let kills = 0;
    for (const [t, sys, how] of h) {
      const day = Math.floor(t / DAY_MS); if (!days.has(sys)) days.set(sys, new Set()); days.get(sys).add(day);
      if (how === "locate") continue; kills++; const s = Math.floor(t / 3600000); if (!slots.has(s)) { slots.add(s); hours[s % 24]++; }
    }
    const M = ((await this.state.storage.get("m:" + id)) || []).filter((e) => e[0] > now - LOC_KEEP_MS); for (const [, ids] of M) for (const c of ids) n.set(c, (n.get(c) || 0) + 1);
    const top = [...n].filter((e) => e[1] > 1).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 6), nm = await this.locNames(top.map((e) => e[0]));
    return { hours, homes: [...days].map(([s, d]) => [s, d.size]).sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4), mates: top.map(([c, k]) => [c, nm(c), k]), gangs: M.length, kills, from: h.length ? h[h.length - 1][0] : 0 };
  }
  async locNames(ids) { let f = null; if (ids.length) { try { f = await esiNames(ids, fetch); } catch (_) { f = null; } } return (id) => ((f && f(id)) || {}).name || "#" + id; }
  /* ---------- 0.17.21: alerts ---------- */
  locAlert(T, x, now) { /* a fresh killmail with the target in the ship we want */
    const L = this.loc.al = this.loc.al || [];
    if (x.t < now - LOC_FRESH_MS || L.some((a) => a.id === T.id && a.sys === x.sys && a.ship === x.ship && Math.abs(x.t - a.at) < LOC_SAME_MS)) return null;
    const a = { n: this.loc.aln = (this.loc.aln || 0) + 1, id: T.id, name: T.name, sys: x.sys, ship: x.ship, at: x.t, kid: x.kid || 0 };
    L.unshift(a); L.length = Math.min(L.length, LOC_ALERTS); return a;
  }
  async locPost(list, now) { /* Discord: one message per alert. Never holds up the list: a failure is only noted for the owner */
    const H = this.loc.hook; if (!H) return { sent: false, why: "no_webhook" };
    let out = { sent: false, why: "nothing" };
    for (const a of list) {
      this.posts = this.posts.filter((t) => now - t < 3600000);
      if (this.posts.length >= LOC_POSTS) { out = { sent: false, why: "hourly_limit" }; break; }
      let text = "Test: alerts for the wanted ship arrive here.";
      if (!a.test) {
        const nm = await this.locNames([a.sys, a.ship]), m = Math.max(0, Math.round((now - a.at) / 60000));
        text = "**" + alertText(a.name).replace(/[*_`~|>\\]/g, "") + "** is on a kill in a **" + alertText(nm(a.ship)) + "**, " + alertText(nm(a.sys)) + ", " + m + " min ago." + (a.kid ? " <https://zkillboard.com/kill/" + a.kid + "/>" : "");
      }
      this.posts.push(now);
      try {
        const r = await fetch(await fkOpen(this.env, "locator-hook", H), { method: "POST", signal: AbortSignal.timeout(6000), headers: { "Content-Type": "application/json", "User-Agent": UA }, body: JSON.stringify({ username: "NØRTH-BLACK-OPS", content: (H.role ? "<@&" + H.role + "> " : "") + text, allowed_mentions: { parse: [], roles: H.role ? [H.role] : [] } }) });
        out = r.ok ? { sent: true, why: "" } : { sent: false, why: r.status === 404 || r.status === 401 ? "webhook_refused" : "discord_" + r.status };
      } catch (_) { out = { sent: false, why: "discord_unreachable" }; }
    }
    H.at = now; H.why = out.why; return out;
  }
  async locKeysCheck(now) { /* keys whose main lost the role or left the corporation go. Roles unreadable or EVE down: nothing is deleted, asked again next time */
    const ok = await this.syncRoles(now); let ch = false;
    for (const [sid, k] of Object.entries(this.lk)) {
      let out = ok && !this.isLocator({ id: k.main });
      if (!out && now - (k.corpAt || 0) > CORP_MS) { try { out = !isMember(await charInfo(k.main, fetch), this.env); k.corpAt = now; ch = true; } catch (_) { /* next time */ } }
      if (out) { delete this.lk[sid]; (this.fkTok || new Map()).delete(+sid); ch = true; }
    }
    if (ch) await this.lkSave();
  }
  async locAlarm(now) { /* every 10 minutes while there is a key (EVE renews this list no faster) */
    await this.locLoad(); for (const T of Object.values(this.loc.t)) if (T.back < 0 && now >= (T.retry || 0)) delete T.back; /* zKillboard did not answer last time: once more */
    const busy = Object.values(this.loc.t).some((T) => T.back > 0 || T.back === undefined);
    if (busy && now < (this.loc.keysAt || 0) - 5000) { await this.locBack(now, LOC_BACK_RUN); await this.locSave(); return this.locWake(now); } /* 0.17.21: a run in between, for old killmails only */
    this.loc.keysAt = now + LOC_EVERY_MS; await this.locKeysCheck(now);
    for (const sid of Object.keys(this.lk).sort((a, b) => (this.lk[a].ok || 0) - (this.lk[b].ok || 0))) { /* longest unread first */
      const id = +sid, k = this.lk[sid]; if (!k || k.gone) continue;
      try {
        const tok = await this.fkAccess(id, k, LOC_SCOPE); delete k.rot;
        const r = await fetch(ESI + "/characters/" + id + "/notifications/", { headers: { Accept: "application/json", "User-Agent": UA, Authorization: "Bearer " + tok } });
        if (!r.ok) throw new Error("EVE answered " + r.status);
        const L = await r.json(); let last = k.last || 0, odd = 0;
        for (const n of Array.isArray(L) ? L : []) {
          const nid = +n.notification_id || 0; if (nid > last) last = nid;
          if (n.type !== "LocateCharMsg") continue;
          const x = readLocate(n.text); if (!x) { odd++; continue; } /* counted, so the pilot hears that EVE's layout is not what we expect */
          if (nid > (k.last || 0) && this.loc.t[x.id]) await this.locSeen(x.id, { t: Date.parse(n.timestamp), sys: x.sys, how: "locate", ship: 0, st: x.st }, now);
        }
        k.last = last; k.odd = odd; k.ok = now; k.err = "";
      } catch (e) {
        if (e && e.kind === "revoked") this.lk[sid] = { name: k.name, main: k.main, corpAt: k.corpAt, gone: true }; /* the key itself is deleted; the pilot is told to add the character again */
        else k.err = String(e && e.message || e).slice(0, 60);
      }
    }
    if (busy && !Object.keys(this.lk).length) await this.locBack(now, LOC_BACK_RUN); /* with keys to read, the old killmails wait for the next run */
    await this.locSave(); await this.lkSave(); await this.locWake(now);
  }
  async locWake(now, soon) { /* soon = a key was just added: read it at once. A minute while old killmails wait, else when the keys are due */
    if (!this.state.storage.setAlarm) return; if (soon) { this.loc.keysAt = 0; await this.locSave(); return this.state.storage.setAlarm(now + 3000); }
    const back = Object.values(this.loc.t).some((T) => T.back > 0 || T.back === undefined), keys = Object.values(this.lk).some((k) => !k.gone), due = Math.max(now + 60000, this.loc.keysAt || 0);
    if (back || keys || Object.values(this.loc.t).some((T) => T.back < 0)) await this.state.storage.setAlarm(back ? Math.min(now + 60000, due) : due);
  }
  async locatorStore(request, path) {
    const now = Date.now(); await this.locLoad(); const T = this.loc.t;
    if (path === "loc-ids") { /* our intel server, once a minute */
      if (Object.values(T).some((x) => x.back === undefined) && this.state.storage.getAlarm && !(await this.state.storage.getAlarm())) await this.locWake(now); /* 0.17.21: targets from before habits: start reading */
      return this.out({ ids: Object.keys(T).map(Number) });
    }
    if (path === "loc-hits") { /* our intel server: killmails with a listed pilot on them */
      let b = null; try { b = await request.json(); } catch (_) { b = null; } let n = 0; const al = [];
      for (const x of Array.isArray(b && b.hits) ? b.hits.slice(0, 500) : []) {
        const e = x && { t: +x.t * 1000, sys: +x.s, how: x.lost ? "loss" : "kill", ship: +x.ship || 0, kid: okInt(x.k, 1, 1e13) ? +x.k : 0, mates: x.lost || !Array.isArray(x.m) ? [] : x.m.slice(0, LOC_GANG) }; if (!e || !(await this.locSeen(+x.c, e, now))) continue;
        n++; const W = T[+x.c]; if (e.how === "kill" && W.want && e.ship === W.want) { const a = this.locAlert(W, e, now); if (a) al.push(a); }
      }
      if (n) await this.locSave(); if (al.length && this.loc.hook) { await this.locPost(al, now); await this.locSave(); }
      return this.out({ ok: true, n });
    }
    if (path === "loc-keys") { const alts = {}; for (const k of Object.values(this.lk)) (alts[k.main] = alts[k.main] || []).push(k.name); return this.out({ alts }); } /* for the owner's Users and roles */
    if (path === "loc-check") { this.siteAt = 0; await this.locKeysCheck(now); return this.out({ ok: true }); }
    let who; try { who = JSON.parse(request.headers.get("X-NBO-Who") || "null"); } catch (_) { who = null; }
    if (path !== "loc" || !who || !who.id) return this.out({ error: "not_found" }, 404);
    if (this.limited(who.id)) return this.out({ error: "slow_down" }, 429);
    if (!(await this.syncRoles(now))) return this.out({ error: "try_again" }, 503);
    if (!this.isLocator(who)) { this.siteAt = 0; if (!(await this.syncRoles(now)) || !this.isLocator(who)) return this.out({ error: "not_found" }, 404); } /* given a moment ago: ask N8RTH once more before saying no */
    if (request.method === "GET") {
      const h = new URL(request.url).searchParams.get("h");
      if (h !== null) {
        if (!Object.prototype.hasOwnProperty.call(T, h)) return this.out({ error: "not_found" }, 404);
        const H = ((await this.state.storage.get("h:" + +h)) || []).filter((e) => e[0] > now - LOC_KEEP_MS);
        return this.out({ ok: true, id: +h, h: H.slice(0, 50), hab: await this.locHabits(+h, H, now) });
      }
      return this.out(this.locList(who, now));
    }
    let b = {}; try { b = JSON.parse(await request.text() || "{}"); } catch (_) { b = {}; }
    const op = String(b.op || ""), id = okInt(b.id, 1, 2147483647) ? +b.id : 0, t = Object.prototype.hasOwnProperty.call(T, id) ? T[id] : null;
    if (op === "add") {
      if (Object.keys(T).length >= LOC_TARGETS) return this.out({ error: "too_many" }, 400);
      let p; try { p = await this.locFind(b); } catch (_) { return this.out({ error: "eve_unreachable" }, 503); }
      if (!p) return this.out({ error: "no_pilot" }, 400);
      if (T[p.id]) return this.out({ error: "listed" }, 400);
      T[p.id] = { id: p.id, name: p.name, by: who.name, added: now, want: 0 };
      for (const k of Object.values(this.lk)) k.last = 0; /* locates already in the characters' notifications count for the new target too */
      if (!(await this.locPast(p.id, now))) { T[p.id].back = -1; T[p.id].retry = now + 600000; } await this.locSave(); await this.lkSave(); await this.locWake(now);
    } else if (op === "key") {
      let alt = null; try { alt = JSON.parse(request.headers.get("X-NBO-Alt") || "null"); } catch (_) { alt = null; }
      const rt = String(b.rt || ""), cid = String(b.cid || "");
      if (!alt || !alt.id || rt.length < 8 || rt.length > 3000 || !list(this.env.CLIENT_IDS).includes(cid.toLowerCase())) return this.out({ error: "bad_key" }, 400);
      const K = Object.entries(this.lk).filter(([sid]) => +sid !== alt.id);
      if (K.length >= LOC_KEYS || K.filter(([, k]) => k.main === who.id).length >= LOC_KEYS_EACH) return this.out({ error: "too_many_keys" }, 400);
      let k; try { k = { name: alt.name, main: who.id, cid, ...(await fkSeal(this.env, alt.id, rt)), set: now, corpAt: now, last: 0 }; } catch (_) { return this.out({ error: "not_set_up" }, 503); }
      (this.fkTok || new Map()).delete(alt.id);
      try { await this.fkAccess(alt.id, k, LOC_SCOPE); } catch (e) { return this.out({ error: e && e.kind === "revoked" ? "bad_key" : "eve_unreachable" }, e && e.kind === "revoked" ? 400 : 503); }
      delete k.rot; this.lk[alt.id] = k; await this.lkSave(); await this.locWake(now, true);
    } else if (op === "keydel") {
      const k = this.lk[id]; if (!k || (k.main !== who.id && !this.isOwner(who))) return this.out({ error: "not_found" }, 404);
      delete this.lk[id]; (this.fkTok || new Map()).delete(id); await this.lkSave();
    } else if (op === "seen" && this.isLead(who)) { /* alerts up to this number were closed by this pilot */
      const n = okInt(b.n, 1, this.loc.aln || 0) ? +b.n : 0; this.loc.seen = this.loc.seen || {}; if (n > (this.loc.seen[who.id] || 0)) { this.loc.seen[who.id] = n; await this.locSave(); }
    } else if (["hook", "hooktest", "hookdel"].includes(op)) { /* the owner's Discord webhook */
      if (!this.isOwner(who)) return this.out({ error: "bad_op" }, 400);
      if (op === "hookdel") this.loc.hook = null;
      else if (op === "hook") {
        const u = String(b.url || "").trim(), role = String(b.role || "").trim(), H = this.loc.hook; if ((u || !H) && !HOOK_RE.test(u)) return this.out({ error: "bad_webhook" }, 400); if (role && !/^\d{15,21}$/.test(role)) return this.out({ error: "bad_role" }, 400);
        let box = H; if (u) { try { box = await fkSeal(this.env, "locator-hook", u); } catch (_) { return this.out({ error: "not_set_up" }, 503); } }
        this.loc.hook = { c: box.c, iv: box.iv, role, at: 0, why: "" };
      } else if (!this.loc.hook) return this.out({ error: "no_webhook" }, 400);
      else await this.locPost([{ test: true }], now);
      await this.locSave();
    } else if (!t) return this.out({ error: ["remove", "want", "ship"].includes(op) ? "not_listed" : "bad_op" }, 400);
    else if (op === "remove") { delete T[id]; for (const k of ["h:", "m:", "q:"]) await this.state.storage.delete(k + id); this.loc.al = (this.loc.al || []).filter((a) => a.id !== id); await this.locSave(); }
    else if (op === "want" || op === "ship") {
      const ship = +b.ship === 0 && op === "want" ? 0 : okInt(b.ship, 1, 2147483647) ? +b.ship : -1; if (ship < 0) return this.out({ error: "bad_ship" }, 400);
      if (op === "want") { if (t.want !== ship) { t.want = ship; t.dead = 0; } } else { t.ship = ship; t.shipAt = now; t.shipHow = "hand"; t.shipBy = who.name; if (ship === t.want) t.dead = 0; }
      await this.locSave();
    } else return this.out({ error: "bad_op" }, 400);
    return this.out(this.locList(who, now));
  }
  locList(who, now) {
    const lead = this.isLead(who), seen = (this.loc.seen || {})[who.id] || 0, H = this.loc.hook;
    return { ok: true, now, alerts: lead ? (this.loc.al || []).filter((a) => a.n > seen && a.at > now - LOC_FRESH_MS) : undefined, hook: this.isOwner(who) ? (H ? { on: true, role: H.role || "", at: H.at || 0, why: H.why || "" } : { on: false }) : undefined, targets: Object.values(this.loc.t).map(({ retry, miss, ...T }) => T), mine: Object.entries(this.lk).filter(([, k]) => k.main === who.id).map(([sid, k]) => ({ id: +sid, name: k.name, ok: k.ok || 0, err: k.err || "", gone: !!k.gone, odd: k.odd || 0 })) }; /* never a key */
  }
  waitList(now) { return Object.entries(this.cfg.waiting || {}).filter(([id, w]) => now - w.at <= WAIT_MS && !this.allowed({ id: +id, corp: w.corp, alliance: w.alliance })).map(([id, w]) => ({ id: +id, name: w.name, corp: w.corp, alliance: w.alliance, role: w.role, at: w.at })).sort((a, b) => a.at - b.at); }
  async noteSeen(who, role) { /* 0.17.5: "__shared" only; one storage key per pilot, written at most every 5 minutes */
    const now = Date.now(), m = (this.seenMem = this.seenMem || new Map()), had = m.get(who.id);
    if (had && now - had.wrote < SEEN_WRITE_MS && had.corp === (who.corp || 0) && (!role || had.role === chosen(role))) { had.last = now; return; }
    const old = had || (await this.state.storage.get("seen:" + who.id)) || { first: now };
    const v = { name: who.name, corp: who.corp || 0, alliance: who.alliance || 0, first: old.first || now, last: now, role: role ? chosen(role) : chosen(old.role) }; /* 0.17.19: trouble or fleet, for "Users and roles" */
    await this.state.storage.put("seen:" + who.id, v);
    m.set(who.id, { ...v, wrote: now }); if (m.size > SEEN_MAX) m.delete(m.keys().next().value);
  }
  async seenList() {
    const now = Date.now(), all = await this.state.storage.list({ prefix: "seen:" }), pilots = [], gone = [];
    for (const [k, v] of all) {
      const id = +k.slice(5), mem = this.seenMem && this.seenMem.get(id), last = Math.max(v.last, mem ? mem.last : 0);
      if (now - last > SEEN_KEEP_MS) { gone.push(k); continue; }
      pilots.push({ id, name: v.name, corp: v.corp, alliance: v.alliance, first: v.first, last, role: chosen(v.role) });
    }
    for (const k of gone) await this.state.storage.delete(k);
    pilots.sort((a, b) => b.last - a.last);
    const day = new Date(now).toISOString().slice(0, 10);
    return { now: pilots.filter((p) => now - p.last <= 15 * 60000).length, today: pilots.filter((p) => new Date(p.last).toISOString().slice(0, 10) === day).length, week: pilots.length, pilots: pilots.slice(0, 500) };
  }
  stillAllowed(cid) { const w = this.lastWho && this.lastWho.get(cid); if (!w) return true; return this.allowed(w); }
}

export default {
  async fetch(request, env) { try { return await handle(request, env); } catch (e) { return json(request, { error: "internal_error" }, 500); } },
};
