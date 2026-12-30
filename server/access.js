/* WHO MAY DO WHAT: the one table, used by both servers (relay/ and worker/). To change what a role may do, or to add a role, edit ROLES here.
   test_access.mjs beside this file holds the expected table and tries every role against both servers: change both, on purpose.

   A pilot holds every row that fits, and may do everything those rows allow together. A row fits by
     corp / alliance   where the pilot flies, asked at EVE: the settings MEMBER_CORPS and MEMBER_ALLIANCES (lists of IDs)
     owner             the setting SHARED_ADMINS
     given             the list of that name in room N8RTH, changed on "Users and roles"
   A pilot who fits no corp or alliance row is refused before anything else is looked at, whatever else they hold.

   Abilities
     home            be in the room (N8RTH)                        bridges        read the shared bridges and structures
     intel           kills, camps, gangs, activity                 fights         list our recent fights
     see.all         see every pilot who shares                    see.hidden     see HIDDEN pilots too (written to the audit trail)
     op.set          share a target and route                      fleet.run      Fleet up, Stand down, the fleet record
     fleet.key       let the server read their EVE fleet           report.save    save a battle report
     alert.send      send room alerts to Discord                   room.admin     audit trail, Discord address and alerts
     users.read      the list "Users and roles"                    roles.hunter   give Hunter and "approved"
     capitals        pilots who kill with capital ships, on the intel server
     roles.staff     give FC and Admin                             roles.locator  give Locator
     send.out        give hunters and trouble makers a destination
     locator         the Locator section                           locator.alerts its alerts (with "locator")
     owner           the page's own upkeep: write bridges, feedback, card pictures, Locator Discord
   What hunters and trouble makers see of each other is not here: see sees() in the relay. */
const FC = ["see.all", "op.set", "fleet.run", "fleet.key", "report.save", "alert.send", "send.out", "users.read", "roles.hunter", "locator.alerts", "capitals"];
const ADMIN = [...FC, "see.hidden", "room.admin", "roles.staff"];
export const ROLES = {
  member: { fits: "corp", can: ["home", "bridges", "intel", "fights"] },
  ally: { fits: "alliance", can: ["home"] }, /* nobody today: MEMBER_ALLIANCES is not set. Agree this row with the owner before setting it */
  hunter: { fits: "given", list: "hunters", can: ["capitals"] }, /* 0.17.25 of the intel server. Whom a hunter sees on the map is not here: sees() */
  fc: { fits: "given", list: "fcs", can: FC },
  admin: { fits: "given", list: "admins", can: ADMIN },
  locator: { fits: "given", list: "locators", can: ["locator"] },
  owner: { fits: "owner", can: [...ADMIN, "roles.locator", "locator", "owner"] },
};
/* changing roles: what it takes, which list it changes, what the audit trail says */
export const ROLE_OPS = {
  grantHunter: { needs: "roles.hunter", list: "hunters", give: true, say: "made hunter: " }, revokeHunter: { needs: "roles.hunter", list: "hunters", say: "no longer hunter: " },
  approve: { needs: "roles.hunter", list: "approved", give: true, say: "approved to see hunters: " }, unapprove: { needs: "roles.hunter", list: "approved", say: "no longer approved to see hunters: " },
  grantFC: { needs: "roles.staff", list: "fcs", give: true, say: "granted FC to " }, revokeFC: { needs: "roles.staff", list: "fcs", say: "revoked FC from " }, revokeAllFC: { needs: "roles.staff", list: "fcs", all: true, say: "revoked ALL FC" },
  grantAdmin: { needs: "roles.staff", list: "admins", give: true, say: "made admin: " }, revokeAdmin: { needs: "roles.staff", list: "admins", say: "removed admin: " },
  grantLocator: { needs: "roles.locator", list: "locators", give: true, say: "gave Locator to " }, revokeLocator: { needs: "roles.locator", list: "locators", say: "took Locator from " },
};
export const ROLE_LISTS = ["admins", "fcs", "hunters", "approved", "locators"]; /* what room N8RTH keeps */

export const csv = (v) => String(v || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const ids = (v) => csv(v).map(Number).filter((x) => x > 0);
export const memberCorps = (env) => ids(env.MEMBER_CORPS || env.TRACK_CORP || env.CREATORS), memberAlliances = (env) => ids(env.MEMBER_ALLIANCES);
/* the owner. Once the setting holds a character ID, only IDs count (names can change hands); names only for an old setting */
export function isOwner(who, env) { if (!who) return false; const a = csv(env.SHARED_ADMINS), n = a.filter((x) => /^\d+$/.test(x)); return n.length ? n.includes(String(who.id)) : a.includes(String(who.name).toLowerCase()); }
/* where they fly -> the rows that fit. info = { corp, alliance } from EVE */
export function groupsOf(info, env) {
  const on = { corp: info.corp > 0 && memberCorps(env).includes(info.corp), alliance: info.alliance > 0 && memberAlliances(env).includes(info.alliance) };
  return Object.keys(ROLES).filter((r) => on[ROLES[r].fits]);
}
export const mayEnter = (info, env) => groupsOf(info, env).length > 0;
export const givenRoles = (id, lists) => Object.keys(ROLES).filter((r) => ROLES[r].fits === "given" && (lists[ROLES[r].list] || []).includes(id));
export const allows = (roles, what) => roles.some((r) => ROLES[r].can.includes(what));
