/* The named campaign (0.17.31): one at a time, kept in room N8RTH. Every pilot of the corporation reads it; FC and Admin set it. The kills themselves are counted by the intel server. */
import { plain } from "./site.js";

const DAY = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, dayOf = (s) => (DAY.test(String(s || "")) && new Date(s + "T00:00:00Z").toISOString().slice(0, 10) === s ? Date.parse(s + "T00:00:00Z") / 86400000 : NaN);
export const CAMP_BACK = 89, CAMP_LONG = 400; /* days: it starts at most 89 days back (kills are kept 90 days) and lasts at most 400 */
export const CAMP_WHAT = ["isk", "blops", "bomber", "recon", "dread", "carrier", "fax", "super", "titan", "rorqual", "freighter", "jf", "hauler"]; /* the ship classes of the page, or billions of ISK */
/* cfg.camp = { name, from, to, goal, what, by, at }: days as YYYY-MM-DD in EVE time. It ends on a date (to) or at a target (goal of what), never both */
export function cleanCamp(b, old, now) { /* a new campaign, or a word that says what is wrong with it */
  const name = plain(b.name, 40).trim(), from = dayOf(b.from), today = Math.floor(now / 86400000);
  if (name.length < 2) return "bad_name";
  if (!(from <= today + 90) || (from < today - CAMP_BACK && !(old && old.from === b.from))) return "bad_start"; /* one that runs for long keeps its old start when it is edited */
  if (b.to) { const to = dayOf(b.to); return to >= from && to - from <= CAMP_LONG ? { name, from: b.from, to: b.to, goal: 0, what: "" } : "bad_end"; }
  const goal = Number(b.goal); if (!Number.isInteger(goal) || goal < 1 || goal > 1000000 || !CAMP_WHAT.includes(b.what)) return "bad_goal";
  return { name, from: b.from, to: "", goal, what: b.what };
}
export const Campaign = (Base) => class extends Base {
  async onCamp({ request, who, body, now }) {
    const edit = this.may(who, "fleet.run"), say = () => this.out({ ok: true, now, edit, camp: this.cfg.camp || null });
    if (request.method === "GET") return say();
    if (!edit) return this.out({ error: "not_found" }, 404);
    if (body.clear === true) { if (this.cfg.camp) this.audit(who, "ended the campaign " + this.cfg.camp.name); this.cfg.camp = null; }
    else {
      const c = cleanCamp(body, this.cfg.camp, now); if (typeof c === "string") return this.out({ error: c }, 400);
      this.cfg.camp = { ...c, by: who.name, at: now }; this.audit(who, "set the campaign " + c.name);
    }
    await this.save(); return say();
  }
};
