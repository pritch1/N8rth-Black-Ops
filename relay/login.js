/* Who is asking, for every address of the relay. The checks themselves are in ../server/eve.js, shared with the intel server. */
import { csv, mayEnter } from "../server/access.js";
import { checkLogin, whereIs } from "../server/eve.js";
import { UA, fault, json, nothing } from "./site.js";

export const verifyToken = (token, env, fetcher) => checkLogin(token, csv(env.CLIENT_IDS), { fetcher, agent: UA }); /* { id, name, iat }, or null = no valid login. Throws when CCP's keys cannot be read: that is not the pilot's fault, so never treat it as "not logged in" */
export const charInfo = (id, fetcher, since = 0) => whereIs(id, since, { fetcher, agent: UA }); /* { corp, alliance } */

/* ---------- what every address does first ---------- */
export async function pilotOf(request, env, fetcher) { /* the pilot behind the EVE login sent along, or null */
  const auth = request.headers.get("Authorization") || "", tok = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  return tok ? verifyToken(tok, env, fetcher) : null;
}
export async function signedIn(request, env, fetcher) { /* { who } with corp and alliance, or { stop } = the refusal to send. left = a real pilot who may not come in */
  let who; try { who = await pilotOf(request, env, fetcher); } catch (e) { fault("login", e); return { stop: json(request, { error: "eve_unreachable" }, 503) }; }
  if (!who) return { stop: nothing(request) };
  let info; try { info = await charInfo(who.id, fetcher, who.iat); } catch (e) { fault("corporation", e); return { stop: json(request, { error: "eve_unreachable" }, 503) }; }
  return mayEnter(info, env) ? { who: { ...who, ...info } } : { left: { id: who.id, name: who.name }, stop: json(request, { error: "not_corp" }, 403) };
}
