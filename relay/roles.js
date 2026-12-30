/* Roles, the same in every room: room N8RTH holds them. What a role may do is in ../server/access.js. */
import { ROLE_LISTS, ROLE_OPS, allows, csv, givenRoles, groupsOf, isOwner } from "../server/access.js";
import { LOC_ROOM } from "./locator.js";
import { signedIn } from "./login.js";
import { HOME_ROOM, bodyOf, chosen, json, nothing, okInt, plain, tooBig } from "./site.js";

export const ROLES_MS = 5000, ROLES_GRACE_MS = 300000, ROLE_MAX = 1000; /* 0.17.19: how often a room asks N8RTH for the roles; longest use of an old answer if that fails; longest role list */
/* ---------- 0.17.19: Users and roles (FC and above) ---------- */
export async function roles(request, env, fetcher) { /* GET: every pilot seen in 7 days and every role holder. POST { op, id, name }: change one role, answers with the new list */
  if (request.method !== "GET" && request.method !== "POST") return nothing(request);
  const { who, stop } = await signedIn(request, env, fetcher); if (stop) return stop;
  const body = await bodyOf(request, 1000); if (body === null) return tooBig(request);
  const h = { "Content-Type": "application/json", "X-NBO-Who": JSON.stringify(who) }, at = (name) => env.ROOMS.get(env.ROOMS.idFromName(name));
  const r = await at(HOME_ROOM).fetch(new Request("https://room/roles", { method: request.method, headers: { ...h, "X-NBO-Room": HOME_ROOM }, body: request.method === "POST" ? body : undefined }));
  const R = await r.json(); if (r.status !== 200) return json(request, R, r.status);
  const s = await (await at("__shared").fetch(new Request("https://room/seen-list"))).json(); /* only reached by an FC or Admin: the room above said yes */
  const loc = (path) => at(LOC_ROOM).fetch(new Request("https://room/" + path)).then((x) => x.json()).catch(() => ({})); /* 0.17.20 */
  if (request.method === "POST" && /revokeLocator/.test(body)) await loc("loc-check"); /* that pilot's locator keys go at once */
  const alts = R.me.owner ? (await loc("loc-keys")).alts || {} : {};
  const P = new Map(s.pilots.map((p) => [p.id, { id: p.id, name: p.name, corp: p.corp, last: p.last, role: chosen(p.role) }]));
  for (const id of [...R.owners, ...R.admins, ...R.fcs, ...R.hunters, ...R.approved, ...R.locators]) if (!P.has(id)) P.set(id, { id, name: R.names[id] || "#" + id, corp: 0, last: 0, role: "fleet" });
  for (const [id, p] of P) { p.owner = R.owners.includes(id); p.admin = p.owner || R.admins.includes(id); p.fc = p.owner || R.fcs.includes(id); p.hunter = R.hunters.includes(id); p.approved = R.approved.includes(id); p.locator = p.owner || R.locators.includes(id); if (alts[id]) p.alts = alts[id]; }
  return json(request, { ok: true, me: R.me, now: s.now, today: s.today, week: s.week, pilots: [...P.values()] });
}

export const Roles = (Base) => class extends Base {
  /* ---------- 0.17.19: roles, the same in every room ---------- */
  roles() { const c = this.cfg && this.cfg.home ? this.cfg : this.site || {}; return Object.fromEntries(ROLE_LISTS.map((k) => [k, c[k] || []])); }
  async syncRoles(now) { /* the locator store asks N8RTH. false = no answer and nothing recent, so nobody is let in */
    if (this.site && now - this.siteAt < ROLES_MS) return true;
    try {
      const r = await this.env.ROOMS.get(this.env.ROOMS.idFromName(HOME_ROOM)).fetch(new Request("https://room/role-snap"));
      if (r.status !== 200) throw new Error("roles " + r.status);
      this.site = await r.json(); this.siteAt = now; return true;
    } catch (_) { return !!this.site && now - this.siteAt < ROLES_GRACE_MS; }
  }
  ownerIds() { return [...new Set([...csv(this.env.SHARED_ADMINS).filter((x) => /^\d+$/.test(x)).map(Number), ...(this.owners || [])])]; }
  isOwner(who) { /* an old setting with names is matched at that pilot's own request and then known by ID */
    if (isOwner(who, this.env)) { (this.owners = this.owners || new Set()).add(who.id); return true; }
    return !!this.owners && this.owners.has(who.id);
  }
  held(who) { /* the rows of the table that fit. A pilot known by ID only: with what EVE said about them at their last request here */
    const w = who.corp ? who : (this.lastWho && this.lastWho.get(who.id)) || who;
    return [...groupsOf(w, this.env), ...(this.isOwner(who) ? ["owner"] : []), ...givenRoles(who.id, this.roles())];
  }
  may(who, what) { return allows(this.held(who), what); } /* THE question; the answers are in server/access.js */
  isAdmin(who) { return this.held(who).some((r) => r === "owner" || r === "admin"); } /* these two only for what a page SHOWS as a title */
  isFc(who) { return this.held(who).some((r) => r === "owner" || r === "fc"); }
  roleOf(e) { return !e.eve && this.roles().hunters.includes(e.id) ? "hunter" : chosen(e.role); }
  approved(id) { return this.roles().approved.includes(id) || this.isAdmin({ id }); } /* 0.17.27: an Admin has every role, so needs no approval */
  sees(id, role, e) { /* may pilot id (showing as role) get this other pilot's entry? The one rule for hunters, trouble makers and fleet */
    if (this.may({ id }, "see.all")) return true;
    const R = this.roleOf(e);
    if (R === "trouble") return role === "hunter" && this.approved(e.id);
    if (R === "hunter") return this.approved(id) && (role === "trouble" || (role === "hunter" && this.approved(e.id)));
    return false;
  }
  roleOp(who, op, id, name) { /* N8RTH only. Returns an error word, or "" when done */
    const O = Object.prototype.hasOwnProperty.call(ROLE_OPS, op) ? ROLE_OPS[op] : null, c = this.cfg;
    if (!O) return "bad_op";
    if (!this.may(who, O.needs)) return "not_allowed";
    const had = c[O.list] = c[O.list] || [];
    if (O.all) { this.audit(who, O.say + " (" + had.length + ")"); c[O.list] = []; return ""; }
    if (!okInt(id, 1, 2147483647)) return "bad_id";
    if (this.isOwner({ id }) && !(who.id === id && O.list === "hunters")) return "owner"; /* the owner alone may show as a hunter or not */
    if (op === "revokeAdmin" && had.length <= 1 && had.includes(id)) return "last_admin";
    if (had.includes(id) === !!O.give) return ""; /* already so */
    if (O.give && had.length >= ROLE_MAX) return "too_many";
    c[O.list] = had.filter((x) => x !== id); if (O.give) c[O.list].push(id);
    if (O.list === "hunters") c.approved = (c.approved || []).filter((x) => x !== id); /* an approval is for the role it was given for */
    if (O.give && !c.names[id] && name) c.names[id] = plain(name, 40);
    this.audit(who, O.say + (c.names[id] || "#" + id));
    return "";
  }
  async onRoles({ request, who, body }) { /* 0.17.19: N8RTH only; see roles() above for the list the page gets */
    if (!this.may(who, "users.read")) return this.out({ error: "not_found" }, 404);
    if (request.method === "POST") {
      const err = this.roleOp(who, String(body.op || ""), +body.id || 0, body.name);
      if (err) return this.out({ error: err }, err === "not_allowed" || err === "owner" ? 403 : 400);
      await this.save(); await this.sendRoleChanged(String(body.op || ""), +body.id || 0); /* 0.17.29 */
    }
    const R = this.roles(), owners = this.ownerIds(), names = {};
    for (const id of [...owners, ...R.admins, ...R.fcs, ...R.hunters, ...R.approved, ...R.locators]) if (this.cfg.names[id]) names[id] = this.cfg.names[id];
    return this.out({ ok: true, me: { id: who.id, owner: this.isOwner(who), admin: this.isAdmin(who), fc: this.isFc(who) }, owners, ...R, names });

  }
};
