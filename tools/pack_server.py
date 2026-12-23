#!/usr/bin/env python3
"""The files of a server, ready to upload to Cloudflare.

  python3 -I tools/pack_server.py relay                       list the files with their SHA-256
  python3 -I tools/pack_server.py relay --from <git ref>      print the upload script for the Cloudflare connector (`execute`)
         --script <name>   the Cloudflare script to upload to (default: the test copy)
         --live <name>     the script whose code is at <git ref> now (default: the same)

The upload script reads what is on Cloudflare now, stops unless it is exactly <git ref>, builds the new files from it (lines that did not change
are copied, so the script stays short), stops unless every file has the right SHA-256, and uploads with the bindings and secrets kept.
"""
import hashlib, json, os, re, subprocess, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
NAMES = {"relay": "north-black-ops-relay-test", "worker": "north-black-ops-intel-test"}
sha = lambda t: hashlib.sha256(t.encode("utf-8")).hexdigest()


def now(server):
    out = {}
    for d in (server, "server"):
        for f in sorted(os.listdir(os.path.join(ROOT, d))):
            if f.endswith(".js"):
                out[d + "/" + f] = open(os.path.join(ROOT, d, f), encoding="utf-8").read()
    return out


def at(ref, server):
    git = lambda *a: subprocess.run(["git", "-C", ROOT, *a], check=True, capture_output=True).stdout.decode("utf-8")
    names = [n for n in git("ls-tree", "-r", "--name-only", ref, server + "/", "server/").split("\n") if re.fullmatch(r"(%s|server)/\w+\.js" % server, n)]
    files = {n: git("show", ref + ":" + n) for n in names}
    return {"index.js": files[server + "/index.js"]} if len(files) == 1 else files  # before 0.17.23 a server was one file


def patch(old, new):
    """new text as pieces of old: [a, b] = lines a to b, [a, b, 1] = the same without two leading spaces, "..." = new text"""
    where, ops = {}, []
    for i, l in enumerate(old):
        where.setdefault(l, []).append(i)
        if l.startswith("  "):
            where.setdefault(("d", l[2:]), []).append(i)
    lines, k = new.splitlines(True), 0
    while k < len(lines):
        best = None
        for d in (0, 1):
            for i in where.get(("d", lines[k]) if d else lines[k], [])[:40]:
                n = 0
                while k + n < len(lines) and i + n < len(old) and (old[i + n] == lines[k + n] if not d else old[i + n].startswith("  ") and old[i + n][2:] == lines[k + n] or (old[i + n] == "\n" == lines[k + n])):
                    n += 1
                if best is None or n > best[0]:
                    best = (n, i, d)
        if best and sum(map(len, lines[k:k + best[0]])) > 12:
            ops.append([best[1], best[1] + best[0]] + ([1] if best[2] else []))
            k += best[0]
        else:
            if ops and isinstance(ops[-1], str):
                ops[-1] += lines[k]
            else:
                ops.append(lines[k])
            k += 1
    return ops


JS = r"""async () => {
  const P = %s;
  const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((x) => x.toString(16).padStart(2, "0")).join("");
  const base = `/accounts/${accountId}/workers/scripts/`, raw = await cloudflare.request({ method: "GET", path: base + P.live + "/content/v2" }), cut = raw.slice(0, raw.indexOf("\r\n")), F = {};
  for (const part of raw.split(cut).slice(1, -1)) { const i = part.indexOf("\r\n\r\n"), n = /name="([^"]+)"/.exec(part.slice(0, i)); if (n) F[n[1]] = part.slice(i + 4, -2); }
  const names = Object.keys(F).sort(); for (const n of names) if (await sha(F[n]) !== P.old[n]) return { stop: "on Cloudflare now is not the expected code", n, names }; if (names.length !== Object.keys(P.old).length) return { stop: "other files", names };
  const O = names.map((n) => F[n]).join("").match(/[^\n]*\n|[^\n]+$/g), form = new FormData(), S = (await cloudflare.request({ method: "GET", path: base + P.script + "/settings" })).result, out = {};
  for (const [n, [h, ops]] of Object.entries(P.files)) { const t = ops.map((x) => typeof x === "string" ? x : O.slice(x[0], x[1]).map((l) => x[2] && l.startsWith("  ") ? l.slice(2) : l).join("")).join(""); if (await sha(t) !== h) return { stop: "built wrong", n }; out[n] = h.slice(0, 8); form.append(n, new Blob([t], { type: "application/javascript+module" }), n); }
  form.append("metadata", new Blob([JSON.stringify({ main_module: P.main, compatibility_date: S.compatibility_date, bindings: S.bindings.filter((b) => b.type !== "secret_text"), keep_bindings: ["secret_text"] })], { type: "application/json" }));
  await cloudflare.request({ method: "PUT", path: base + P.script, body: form });
  const S2 = (await cloudflare.request({ method: "GET", path: base + P.script + "/settings" })).result; return { uploaded: P.script, out, bindings: S2.bindings.map((b) => b.name) };
}
"""


def main():
    a = sys.argv[1:]
    server = a[0] if a else ""
    if server not in NAMES:
        sys.exit(__doc__)
    opt = lambda k, d: a[a.index(k) + 1] if k in a else d
    new = now(server)
    if "--from" not in a:
        for n, t in new.items():
            print(sha(t), n)
        return
    old = at(opt("--from", ""), server)
    lines = "".join(old[n] for n in sorted(old)).splitlines(True)
    script = opt("--script", NAMES[server])
    print(JS % json.dumps({"script": script, "live": opt("--live", script), "main": server + "/index.js", "old": {n: sha(t) for n, t in old.items()}, "files": {n: [sha(t), patch(lines, t)] for n, t in new.items()}}, ensure_ascii=False))


main()
