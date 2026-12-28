/* Room alerts to a Discord webhook. The address is kept encrypted and never leaves the server. */
import { fkOpen } from "./keys.js";
import { UA } from "./site.js";

export const HOOK_RE = /^https:\/\/(discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\/\d{5,25}\/[\w-]{20,100}$/;
export const ALERT_KINDS = { trouble: "Trouble maker in range", camp: "Camp on the op route", ready: "Fleet ready", test: "Test" };
export const ALERT_SAME_MS = 15 * 60000, ALERT_HOUR_MAX = 12; /* the same alert once per 15 min; at most 12 posts per room per hour */
export function alertText(t) { /* no control characters, no links, no mentions, short */
  return String(t || "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\b(https?:\/\/|www\.)\S*/gi, "").replace(/@/g, "@\u200b").replace(/\s+/g, " ").trim().slice(0, 280);
}

export const Discord = (Base) => class extends Base {
  async discord(kind, text, who, room) { /* 0.17.0: returns { sent, why } */
    if (!this.cfg.hook) return { sent: false, why: "no_webhook" };
    const now = Date.now(); this.posts = this.posts.filter((t) => now - t < 3600000);
    if (this.posts.length >= ALERT_HOUR_MAX) return { sent: false, why: "hourly_limit" };
    const content = "**NØRTH-BLACK-OPS** · " + ALERT_KINDS[kind] + ": " + alertText(text) + " (" + alertText(who.name) + (room ? ", room " + room : "") + ")";
    let to; try { to = typeof this.cfg.hook === "string" ? this.cfg.hook : await fkOpen(this.env, "room-hook", this.cfg.hook); } catch (_) { return { sent: false, why: "webhook_unreadable" }; } /* 0.17.34: encrypted at rest; the secret was changed: an Admin sets it again */
    let r; try { r = await fetch(to, { method: "POST", headers: { "Content-Type": "application/json", "User-Agent": UA }, body: JSON.stringify({ username: "NØRTH-BLACK-OPS", content: content.slice(0, 400), allowed_mentions: { parse: [] } }) }); } catch (_) { return { sent: false, why: "discord_unreachable" }; }
    this.posts.push(now);
    if (r.status === 404 || r.status === 401) { this.audit(who, "Discord refused the webhook (deleted?)"); await this.save(); return { sent: false, why: "webhook_refused" }; }
    if (!r.ok) return { sent: false, why: "discord_" + r.status };
    return { sent: true };
  }
  async onAlert({ request, who, body, now }) { /* 0.17.0: FC/Admin pages ask the room to post an alert to its Discord webhook */
    if (!this.may(who, "alert.send")) return this.out({ error: "not_found" }, 404);
    const kind = Object.prototype.hasOwnProperty.call(ALERT_KINDS, body.kind) && body.kind !== "test" ? body.kind : null;
    if (!kind) return this.out({ error: "bad_kind" }, 400);
    if (!((this.cfg.settings.discord || {})[kind] ?? true)) return this.out({ ok: true, sent: false, why: "switched_off" });
    const k = kind + ":" + String(body.key || "").slice(0, 60), last = this.sent.get(k) || 0;
    if (now - last < ALERT_SAME_MS) return this.out({ ok: true, sent: false, why: "already_sent" });
    const res = await this.discord(kind, body.text, who, request.headers.get("X-NBO-Room") || "");
    if (res.sent) { this.sent.set(k, now); if (this.sent.size > 300) this.sent.delete(this.sent.keys().next().value); }
    return this.out({ ok: true, ...res });

  }
};
