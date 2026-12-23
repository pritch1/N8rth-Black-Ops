/* NØRTH-BLACK-OPS relay: a Cloudflare Worker and one Durable Object class. This file only says what Cloudflare may call.
   Unofficial fan tool. Not affiliated with CCP hf. What it does and why, version by version: HISTORY.md. Who may do what: ../server/access.js. */
import { Room } from "./room.js";
import { handle } from "./router.js";
import { fault, json } from "./site.js";
export { Room };

export default {
  async fetch(request, env) { try { return await handle(request, env); } catch (e) { fault("request", e); return json(request, { error: "internal_error" }, 500); } },
};
