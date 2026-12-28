#!/usr/bin/env python3
"""Upload a server to Cloudflare from an exact commit on GitHub, through the Cloudflare connector (its tool `execute`).

  python3 -I tools/pack_server.py relay            list the files with their SHA-256
  python3 -I tools/pack_server.py relay fetch      script 1: the courier fetches the files of this commit into the test database
  python3 -I tools/pack_server.py relay upload     script 2, a minute or two later: checks every file, uploads them, checks again
        --to <script>      where to (default: the test copy, north-black-ops-relay-test / north-black-ops-intel-test)
        --service NAME=script   add a private link to another worker (relay 0.17.30 needs INTEL=north-black-ops-intel, or ...-intel-test)
        --expect <ref>     the commit that is on Cloudflare now (default origin/main). Anything else there stops the upload

The commit must be pushed. The courier (worker north-black-ops-courier) has no public address and runs only while script 1 asks for it.
Bindings, variables and secrets stay as they are.
"""
import hashlib, json, os, re, subprocess, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
TEST = {"relay": "north-black-ops-relay-test", "worker": "north-black-ops-intel-test"}
TEST_DB = "f176130f-d21f-4358-854c-ad256da2a6ac"  # nbo-intelligence-test


def git(*a):
    return subprocess.run(["git", "-C", ROOT, *a], check=True, capture_output=True).stdout.decode("utf-8")


def files(ref, server):
    names = [n for n in git("ls-tree", "-r", "--name-only", ref, server + "/", "server/").split("\n") if re.fullmatch(r"(%s|server)/\w+\.js" % server, n)]
    out = {n: hashlib.sha256(git("show", ref + ":" + n).encode("utf-8")).hexdigest() for n in names}
    return {"index.js": out[server + "/index.js"]} if len(out) == 1 else out  # before 0.17.23 a server was one file, uploaded as index.js


FETCH = r"""async () => {
  const P = %s, base = `/accounts/${accountId}/workers/scripts/north-black-ops-courier`;
  const code = `export default { async scheduled(c, env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS deploy_file (ref TEXT, path TEXT, text TEXT, PRIMARY KEY(ref, path))").run();
  const ref = env.REF, had = new Set((await env.DB.prepare("SELECT path FROM deploy_file WHERE ref=?").bind(ref).all()).results.map((x) => x.path));
  for (const p of JSON.parse(env.FILES).filter((x) => !had.has(x)).slice(0, 18)) { const r = await fetch("https://raw.githubusercontent.com/pritch1/N8rth-Black-Ops/" + ref + "/" + p); if (r.ok) await env.DB.prepare("INSERT OR REPLACE INTO deploy_file VALUES(?,?,?)").bind(ref, p, await r.text()).run(); } // free plan: 50 questions a run, so both servers take two minutes
} };`;
  const f = new FormData(); f.append("metadata", new Blob([JSON.stringify({ main_module: "courier.js", compatibility_date: "2026-12-14", bindings: [{ type: "d1", name: "DB", id: P.db }, { type: "plain_text", name: "REF", text: P.ref }, { type: "plain_text", name: "FILES", text: JSON.stringify(P.files) }] })], { type: "application/json" }));
  f.append("courier.js", new Blob([code], { type: "application/javascript+module" }), "courier.js");
  await cloudflare.request({ method: "PUT", path: base, body: f });
  await cloudflare.request({ method: "POST", path: base + "/subdomain", body: { enabled: false, previews_enabled: false } });
  return (await cloudflare.request({ method: "PUT", path: base + "/schedules", body: [{ cron: "* * * * *" }] })).success;
}"""
UPLOAD = r"""async () => {
  const P = %s, base = `/accounts/${accountId}/workers/scripts/`;
  const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((x) => x.toString(16).padStart(2, "0")).join("");
  const read = async () => { const raw = await cloudflare.request({ method: "GET", path: base + P.to + "/content/v2" }), cut = raw.slice(0, raw.indexOf("\r\n")), F = {};
    for (const part of raw.split(cut).slice(1, -1)) { const i = part.indexOf("\r\n\r\n"), n = /name="([^"]+)"/.exec(part.slice(0, i)); if (n) F[n[1]] = await sha(part.slice(i + 4, -2)); } return F; };
  const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
  const tag = (b) => b.name + (b.service ? "=" + b.service : "");
  const got = (await cloudflare.request({ method: "POST", path: `/accounts/${accountId}/d1/database/${P.db}/query`, body: { sql: "SELECT path, text FROM deploy_file WHERE ref=?", params: [P.ref] } })).result[0].results.filter((x) => P.files[x.path]);
  const have = {}; for (const x of got) have[x.path] = await sha(x.text); if (!same(have, P.files)) return { stop: "the courier has not brought every file yet, or one is different", have: Object.keys(have).length, want: Object.keys(P.files).length };
  const was = await read(); if (!same(was, P.expect)) return { stop: "the code on Cloudflare now is not the expected one: someone else deployed?", was };
  const S = (await cloudflare.request({ method: "GET", path: base + P.to + "/settings" })).result, f = new FormData();
  f.append("metadata", new Blob([JSON.stringify({ main_module: P.main, compatibility_date: S.compatibility_date, bindings: [...S.bindings.filter((b) => b.type !== "secret_text" && b.name !== P.service.name), ...(P.service.name ? [P.service] : [])], keep_bindings: ["secret_text"] })], { type: "application/json" }));
  for (const x of got) f.append(x.path, new Blob([x.text], { type: "application/javascript+module" }), x.path);
  await cloudflare.request({ method: "PUT", path: base + P.to, body: f });
  await cloudflare.request({ method: "PUT", path: base + "north-black-ops-courier/schedules", body: [] });
  const now = (await cloudflare.request({ method: "GET", path: base + P.to + "/settings" })).result.bindings.map(tag).sort(), before = [...S.bindings.filter((b) => b.name !== P.service.name).map(tag), ...(P.service.name ? [tag(P.service)] : [])].sort();
  return { to: P.to, ref: P.ref, filesOk: same(await read(), P.files), bindingsOk: same(now, before), bindings: now };
}"""


def main():
    a = sys.argv[1:]
    if not a or a[0] not in TEST:
        sys.exit(__doc__)
    svc = a[a.index("--service") + 1].split("=") if "--service" in a else None
    opt = lambda k, d: a[a.index(k) + 1] if k in a else d
    server, ref, what = a[0], git("rev-parse", "HEAD").strip(), a[1] if len(a) > 1 and not a[1].startswith("-") else ""
    if not what:
        for n, h in files("HEAD", server).items():
            print(h, n)
        return
    if git("status", "--porcelain", "--", server, "server").strip():
        sys.exit("Commit and push first: there are changes that are not in a commit.")
    if what == "fetch":
        both = sorted({**files(ref, "relay"), **files(ref, "worker")})
        print(FETCH % json.dumps({"db": TEST_DB, "ref": ref, "files": both}))
    elif what == "upload":
        print(UPLOAD % json.dumps({"db": TEST_DB, "ref": ref, "to": opt("--to", TEST[server]), "main": server + "/index.js", "service": {"type": "service", "name": svc[0], "service": svc[1]} if svc else {}, "files": files(ref, server), "expect": files(opt("--expect", "origin/main"), server)}))
    else:
        sys.exit(__doc__)


main()
