/* NØRTH-BLACK-OPS intel server: a Cloudflare Worker with a D1 database. This file only says what Cloudflare may call: every minute the live
   kill feed, every hour EVE's numbers, and the page's questions (api.js). Unofficial fan tool. Not affiliated with CCP hf.
   Made for the FREE plan: 5M rows read and 100k written a day, 10 ms of work per run. Version by version: HISTORY.md. Who may read: ../server/access.js. */
import { route } from "./api.js";
import { cron } from "./cron.js";
import { fault, reply } from "./site.js";

export default {
  async fetch(request, env) { try { return await route(request, env); } catch (e) { fault("request", e); return reply(request, { error: "internal_error" }, 500); } },
  async scheduled(controller, env, ctx) { ctx.waitUntil(cron(env, controller.cron)); },
};
