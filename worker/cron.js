/* The runs Cloudflare starts by itself: every minute (live kill feed, camps) and every hour (EVE's numbers, clean-up). */
import { campaign } from "./api.js";
import { TRACK_CORP, collect, isNight, refreshTrack, trackAlliance } from "./feed.js";
import { collectEsi } from "./hourly.js";
import { refreshIntel } from "./intel.js";
import { oldKills } from "./oldkills.js";
import { metered, migrate, prune, saveUsage, stateGet, stateSet } from "./store.js";

export async function cron(env, cronText) {
  const u = { r: 0, w: 0 }, db = metered(env.DB, u), minute = Math.floor(Date.now() / 60000);
  try { await cron0(db, cronText, minute, env); }
  finally { try { await saveUsage(env.DB, u); } catch (_) { /* D1 unavailable */ } }
}
export const slowWait = (n) => Math.min(15, 3 * 2 ** n) * 60000; /* 0.17.22: 3 minutes, then 6, 12, 15: soon back after an hour's ban */
async function cron0(db, cronText, minute, env) {
  let fault = null, idle = false; /* idle: it is night and the live kills are all in */
  try {
    await migrate(db);
    if (cronText === "0 * * * *") { await collectEsi(db); if (new Date().getUTCHours() === 4) { try { await campaign({ DB: db, TRACK_CORP: env && env.TRACK_CORP }); } catch (_) { /* tomorrow again */ } } /* 0.17.17: once a day at least, before the oldest kills go */ await prune(db, minute, (env && env.TRACK_CORP) || TRACK_CORP); try { await refreshTrack(db, env); } catch (_) { /* EVE down: keep the last one */ } return; }
    if (!(await trackAlliance(db)) && minute % 10 === 0) { try { await refreshTrack(db, env); } catch (_) { /* later */ } } /* 0.17.1: first start */
    const slow = Number(await stateGet(db, "r2z2_pause_until") || 0);
    if (Date.now() >= slow) {
      let e = null, got = 0; const begun = Date.now();
      try { const c = await collect(db, minute, env); e = c.slow; got = c.read + c.back; idle = c.edge && !c.aside.length && !c.slow && isNight(begun) && Date.now() - begun < 15000; } catch (x) { e = x; }
      const was = Number(await stateGet(db, "r2z2_slow") || 0), n = got ? 0 : was; /* how many times in a row we were told to slow down */
      if (e && e.slow) { await stateSet(db, "r2z2_slow", n + 1); await stateSet(db, "r2z2_pause_until", Date.now() + Math.max(slowWait(n), (e.wait || 0) * 1000)); }
      else if (was && !e) await stateSet(db, "r2z2_slow", 0);
      if (e) fault = e;
    }
    if (minute % 5 === 0) await refreshIntel(db, minute); /* 0.17.22: also when the feed had a fault */
    else if (idle) await oldKills(db, env); /* 0.17.23: never in the same run as the camps: a page takes 7 to 9 ms of the 10 a run may compute */
    if (fault) throw fault;
  } catch (e) {
    try { await stateSet(db, "last_error", new Date().toISOString() + " " + String(e && e.message || e).slice(0, 300)); } catch (_) { /* D1 unavailable (e.g. daily limit): nothing else to do */ }
  }
}
