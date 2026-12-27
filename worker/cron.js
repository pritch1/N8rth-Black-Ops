/* The runs Cloudflare starts by itself: every minute (live kill feed, camps) and every hour (EVE's numbers, clean-up). */
import { campaign } from "./api.js";
import { collect, refreshTrack, trackAlliance } from "./feed.js";
import { collectEsi } from "./hourly.js";
import { refreshIntel } from "./intel.js";
import { metered, migrate, prune, saveUsage, stateGet, stateSet } from "./store.js";

export async function cron(env, cronText) {
  const u = { r: 0, w: 0 }, db = metered(env.DB, u), minute = Math.floor(Date.now() / 60000);
  try { await cron0(db, cronText, minute, env); }
  finally { try { await saveUsage(env.DB, u); } catch (_) { /* D1 unavailable */ } }
}
async function cron0(db, cronText, minute, env) {
  try {
    await migrate(db);
    if (cronText === "0 * * * *") { await collectEsi(db); if (new Date().getUTCHours() === 4) { try { await campaign({ DB: db, TRACK_CORP: env && env.TRACK_CORP }); } catch (_) { /* tomorrow again */ } } /* 0.17.17: once a day at least, before the oldest kills go */ await prune(db, minute); try { await refreshTrack(db, env); } catch (_) { /* EVE down: keep the last one */ } return; }
    if (!(await trackAlliance(db)) && minute % 10 === 0) { try { await refreshTrack(db, env); } catch (_) { /* later */ } } /* 0.17.1: first start */
    const slow = Number(await stateGet(db, "r2z2_pause_until") || 0);
    if (Date.now() >= slow) {
      try { await collect(db, minute, env); }
      catch (e) { if (e.slow) await stateSet(db, "r2z2_pause_until", Date.now() + 10 * 60000); throw e; }
    }
    if (minute % 5 === 0) await refreshIntel(db, minute);
  } catch (e) {
    try { await stateSet(db, "last_error", new Date().toISOString() + " " + String(e && e.message || e).slice(0, 300)); } catch (_) { /* D1 unavailable (e.g. daily limit): nothing else to do */ }
  }
}
