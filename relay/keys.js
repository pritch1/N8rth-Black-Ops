/* EVE keys kept by the server (fleet keys, locator characters): encrypted at rest, never sent back to a page. */
import { b64uJson } from "../server/eve.js";
import { verifyToken } from "./login.js";
import { UA, b64d, b64e } from "./site.js";

export const FK_SCOPE = "esi-fleets.read_fleet.v1", TOKEN_URL = "https://login.eveonline.com/v2/oauth/token"; /* 0.17.9 */
export async function fkCryptoKey(env) {
  const sec = String(env.FLEETKEY_SECRET || ""); if (sec.length < 32) return null;
  return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", new TextEncoder().encode("nbo-fleetkey:" + sec)), "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function fkSeal(env, id, rt) {
  const k = await fkCryptoKey(env); if (!k) throw Object.assign(new Error("no_secret"), { kind: "setup" });
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(String(id)) }, k, new TextEncoder().encode(rt)));
  return { c: b64e(c), iv: b64e(iv) };
}
export async function fkOpen(env, id, box) {
  const k = await fkCryptoKey(env); if (!k) throw Object.assign(new Error("no_secret"), { kind: "setup" });
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64d(box.iv), additionalData: new TextEncoder().encode(String(id)) }, k, b64d(box.c)));
}
export const jwtScopes = (t) => { try { return [].concat(b64uJson(String(t).split(".")[1]).scp || []).map(String); } catch (_) { return []; } };

export const Keys = (Base) => class extends Base {
  /* ---------- 0.17.9: the server reads the EVE fleet itself ---------- */
  async fkAccess(id, k, scope = FK_SCOPE) { /* a fresh access token from the stored refresh token; keeps the new refresh token if EVE rotates it */
    const mem = (this.fkTok = this.fkTok || new Map()), mk = scope === "esi-ui.write_waypoint.v1" ? "w" + id : id, hit = mem.get(mk); /* 0.17.29: a pilot can have two keys here: fleet, and destinations */
    if (hit && hit.exp > Date.now()) return hit.at;
    const RUN = (this.fkRun = this.fkRun || new Map()), run = RUN.get(mk); if (run && run.k === k) return run.p; /* 0.17.29: two askers at once share one renewal: EVE may refuse the old key the moment it gave a new one */
    const p = this.fkRenew(id, k, scope, mem, mk); RUN.set(mk, { k, p }); try { return await p; } finally { if ((RUN.get(mk) || {}).p === p) RUN.delete(mk); }
  }
  async fkRenew(id, k, scope, mem, mk) {
    const rt = await fkOpen(this.env, id, k);
    const r = await fetch(TOKEN_URL, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "User-Agent": UA }, signal: AbortSignal.timeout(12000), body: "grant_type=refresh_token&refresh_token=" + encodeURIComponent(rt) + "&client_id=" + encodeURIComponent(k.cid) });
    let j = null; try { j = await r.json(); } catch (_) { j = null; }
    if (!r.ok || !j || !j.access_token) throw Object.assign(new Error(j && j.error === "invalid_grant" ? "revoked" : "login " + r.status), { kind: j && j.error === "invalid_grant" ? "revoked" : "net" });
    const who = await verifyToken(j.access_token, this.env, fetch);
    if (!who) throw Object.assign(new Error("login not readable"), { kind: "net" }); /* our side could not check it: no reason to throw the key away */
    if (who.id !== id) throw Object.assign(new Error("wrong_character"), { kind: "revoked" });
    if (!jwtScopes(j.access_token).includes(scope)) throw Object.assign(new Error(scope === FK_SCOPE ? "no_fleet_scope" : "no_permission"), { kind: "revoked" });
    if (j.refresh_token && j.refresh_token !== rt) { const box = await fkSeal(this.env, id, String(j.refresh_token)); k.c = box.c; k.iv = box.iv; k.rot = true; }
    mem.set(mk, { at: j.access_token, exp: Date.now() + Math.max(60, (+j.expires_in || 1200) - 90) * 1000 });
    return j.access_token;
  }
};
