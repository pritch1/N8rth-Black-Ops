#!/usr/bin/env python3
"""Merge src/ parts + data into one self-contained dist/index.html.

  python3 -I tools/build.py          build dist/index.html
  python3 -I tools/build.py --zip    also write dist/NORTH-BLACK-OPS-site-v<version>.zip (G5 only)
"""
import base64, hashlib, json, os, re, sys, zipfile
from urllib.parse import urlparse

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
CSS = ["core.css"]
JS = ["core.js", "map.js", "range.js", "fuel.js","target.js", "login.js", "land.js", "me.js", "shell.js", "sysbox.js", "fleet.js", "timers.js", "intel.js", "chat.js", "plan.js", "gates.js", "kills.js", "hunters.js", "send.js", "ops.js", "attend.js", "br.js", "status.js", "pulse.js", "foe.js", "shared.js", "roles.js", "locator.js", "wh.js", "holes.js", "whwin.js", "roam.js", "roamdraw.js", "roamcap.js", "roamwar.js", "roambomb.js", "pilots.js", "roampan.js", "roamwin.js", "feedback.js", "ui.js", "main.js"]
BUILD_JS = ["base.js", "fights.js", "campaign.js", "kills.js", "roam.js", "check.js", "start.js"]  # the hunts page (build.html), in this order
REPORT_CSS = ["top-cards.css", "sections.css", "roam-sides.css", "phone.css", "hunt.css", "voice.css", "load-screen.css", "debrief.css", "context.css"]  # src/report/
REPORT_JS = ["banter.js", "ship-marks.js", "basics.js", "load-screen.js", "demo.js", "links.js", "pass.js", "kill-data.js", "zkill.js", "load.js", "build-fight.js", "numbers-hero.js", "kill-card.js", "trophies.js", "timeline.js", "bridge-ships-route.js", "share.js", "sides.js", "roam-map.js", "move-commentary.js", "sides-saved.js", "story.js", "minute-timeline.js", "views.js", "hunt.js", "debrief.js", "hunt-play.js", "voice-lines.js", "voice.js", "context.js", "page.js"]


def read(*p):
    with open(os.path.join(ROOT, *p), encoding="utf-8") as f:
        return f.read()


def safe_json(obj):
    s = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    return s.replace("<", "\\u003c").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")


def changelog():
    rows = []
    for line in read("CHANGELOG.md").splitlines():
        if not line.strip() or line.startswith("#"):
            continue
        v, d, t = [x.strip() for x in line.split("|", 2)]
        rows.append({"v": v, "d": d, "t": t})
    return rows


def servers(cfg):
    """The addresses of our two servers, for the security policy: both, the relay alone, the intel server alone."""
    at = lambda k: ["%s://%s" % (urlparse(cfg[k]).scheme, urlparse(cfg[k]).netloc)] if cfg.get(k) else []
    return sorted({*at("relayUrl"), *at("intelUrl")}), at("relayUrl"), at("intelUrl")


def csp(html):
    """M16: Content-Security-Policy. Only this page's own script runs (pinned by its SHA-256); it may talk only to EVE,
    zKillboard and our two servers. JSON <script type> blocks are data."""
    runs = [m.group(1) for m in re.finditer(r"<script>(.*?)</script>", html, re.S)]
    assert len(runs) == 1, "expected exactly one executable <script>"
    digest = base64.b64encode(hashlib.sha256(runs[0].encode("utf-8")).digest()).decode()
    cfg = json.load(open(os.path.join(ROOT, "data", "config.json"), encoding="utf-8"))
    own, relay, intel = servers(cfg)
    connect = ["'self'", "https://esi.evetech.net", "https://login.eveonline.com", "https://zkillboard.com", "https://r2z2.zkillboard.com"] + own  # 0.17.74 (S10): no other server
    return "; ".join([
        "default-src 'none'",
        "script-src 'sha256-%s'" % digest,
        "style-src 'unsafe-inline'",
        "img-src 'self' data: blob: https://images.evetech.net" + "".join(" " + o for o in relay),  # 0.17.51: card pictures in Settings (page Admin)
        "font-src data:",
        "connect-src " + " ".join(dict.fromkeys(connect)),
        "base-uri 'none'",
        "form-action 'none'",
        "object-src 'none'",
        "worker-src 'self'",
        "manifest-src 'self'",
    ])


def report_csp(html, audio=False):
    """0.17.5: the separate report page. Its one script is pinned by SHA-256; it may read our two servers, EVE (names, killmails) and EVE's image server."""
    runs = [m.group(1) for m in re.finditer(r"<script>(.*?)</script>", html, re.S)]
    assert len(runs) == 1, "report.html: expected exactly one executable <script>"
    digest = base64.b64encode(hashlib.sha256(runs[0].encode("utf-8")).digest()).decode()
    cfg = json.load(open(os.path.join(ROOT, "data", "config.json"), encoding="utf-8"))
    own, relay, intel = servers(cfg)
    connect = ["'self'", "https://esi.evetech.net", "https://zkillboard.com"] + ["https://login.eveonline.com"] + own  # 0.17.67: they renew the map's login
    return "; ".join(["default-src 'none'", "script-src 'sha256-%s'" % digest, "style-src 'unsafe-inline'", "img-src 'self' data: https://images.evetech.net", "font-src 'self' data:",
                      "connect-src " + " ".join(dict.fromkeys(connect)), *([] if not audio else ["media-src " + " ".join(intel)]),  # the report read aloud: recordings from our own server only
                      "base-uri 'none'", "form-action 'none'", "object-src 'none'"])


def map_part(name):
    """A script of the map page, closed off from the others: only the names on its first line, /* offers: a, b */, can be used in other files.
    tools/test_names.js finds a name that is used elsewhere but not offered, and one that is offered for nobody."""
    first, _, body = read("src", name).partition("\n")
    m = re.fullmatch(r"/\* offers: (.+) \*/", first)
    assert m, "src/%s: the first line must be /* offers: ... */ (or: nothing)" % name
    names = "" if m.group(1) == "nothing" else m.group(1)
    return "/* ===== %s ===== */\n%s(() => {\n%s\n%s})();" % (name, "const { %s } = " % names if names else "", body, "return { %s };\n" % names if names else "")


def report_part(name):
    """A .css or .js file of the report page, without its first line: the comment that says what the file is for."""
    first, _, rest = read("src", "report", name).partition("\n")
    assert re.fullmatch(r"/\*(?:(?!\*/).)*\*/", first), "src/report/%s: the first line must be a /* comment */ on its own" % name
    return rest


def report_page():
    """src/report/page.html with the styles and scripts put in, in the order of REPORT_CSS and REPORT_JS."""
    for ext, names in ((".css", REPORT_CSS), (".js", REPORT_JS)):
        found = sorted(f for f in os.listdir(os.path.join(ROOT, "src", "report")) if f.endswith(ext))
        assert found == sorted(names), "src/report/*%s and the list in build.py differ: %s" % (ext, ", ".join(sorted(set(found) ^ set(names))) or "a name is listed twice")
    html = read("src", "report", "page.html")
    for mark, names in (("__REPORT_CSS__", REPORT_CSS), ("__REPORT_JS__", REPORT_JS)):
        assert html.count(mark) == 1, "src/report/page.html: expected %s once" % mark
        html = html.replace(mark, "".join(report_part(n) for n in names))
    return html


def build_page():
    """src/build.html (Our hunts: the campaign, the fights, the way to a report): the looks of "The hunt", then its own, and the scripts of src/build/."""
    found = sorted(f for f in os.listdir(os.path.join(ROOT, "src", "build")) if f.endswith(".js"))
    assert found == sorted(BUILD_JS), "src/build/*.js and the list in build.py differ"
    part = lambda n: read("src", *n.split("/")).partition("\n")[2]
    fact = re.search(r"^const FACT = (\{.*?\});", read("src", "report", "hunt.js"), re.M | re.S)
    assert fact, "src/report/hunt.js: the factions (const FACT) are not where the hunts page looks for them"
    css = "".join(part(n) for n in ("report/hunt.css", "report/debrief.css", "build/style.css"))
    return (read("src", "build.html").replace("__BUILD_CSS__", css).replace("__BUILD_JS__", part("report/pass.js") + "".join(part("build/" + n) for n in BUILD_JS)).replace("__FACT__", fact.group(1))
            .replace("__PHOENIX__", "art/phoenix.webp"))


def build_report(version):
    font = base64.b64encode(open(os.path.join(ROOT, "src", "fonts", "GermaniaOne-subset.woff2"), "rb").read()).decode()
    for page in ("report.html", "build.html"):  # 0.17.42: build.html, the page that builds a report, is made the same way
        html = (report_page() if page == "report.html" else build_page()).replace("__FONT__", font).replace("__VERSION__", version)
        html = html.replace("__CSP__", report_csp(html, page == "report.html"), 1)
        for d in (os.path.join(ROOT, "dist"), ROOT):
            os.makedirs(d, exist_ok=True)
            with open(os.path.join(d, page), "w", encoding="utf-8") as f:
                f.write(html)
        print("built %s  %.0f KB" % (page, os.path.getsize(os.path.join(ROOT, "dist", page)) / 1024))
    for name in ("config.json", "ships.json", "universe.json", "hulls.json"):  # the report and build pages read these; dist/ gets a copy for the tests (the site root already has data/)
        os.makedirs(os.path.join(ROOT, "dist", "data"), exist_ok=True)
        open(os.path.join(ROOT, "dist", "data", name), "wb").write(open(os.path.join(ROOT, "data", name), "rb").read())

    os.makedirs(os.path.join(ROOT, "dist", "art"), exist_ok=True)
    for name in sorted(os.listdir(os.path.join(ROOT, "art"))):  # EVE's emblems and marks for "The hunt", and its two typefaces
        open(os.path.join(ROOT, "dist", "art", name), "wb").write(open(os.path.join(ROOT, "art", name), "rb").read())


def main():
    version = read("VERSION").strip()
    log = changelog()
    assert re.fullmatch(r"0\.\d+\.\d+|1\.\d+\.\d+", version), version
    assert log and log[0]["v"] == version, "top CHANGELOG line must be the current version"
    parts = {
        "VERSION": version,
        "FONT_NORD": base64.b64encode(open(os.path.join(ROOT, "src", "fonts", "GermaniaOne-subset.woff2"), "rb").read()).decode(),
        "FONT_RUNIC": base64.b64encode(open(os.path.join(ROOT, "src", "fonts", "NotoSansRunic-subset.woff2"), "rb").read()).decode(),
        "PHOENIX": base64.b64encode(open(os.path.join(ROOT, "src", "phoenix.webp"), "rb").read()).decode(),
        "CSS": "\n".join(read("src", f) for f in CSS),
        "JS": "(function(){'use strict';\n" + "\n".join(map_part(f) for f in JS) + "\n})();",
        "DATA": json.dumps(json.load(open(os.path.join(ROOT, "data", "universe.json"), encoding="utf-8")),
                           ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c"),
        "CHANGELOG": safe_json(log),
        "SHIPS": json.dumps(json.load(open(os.path.join(ROOT, "data", "ships.json"), encoding="utf-8")), ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c"),
        "JSPACE": json.dumps(json.load(open(os.path.join(ROOT, "data", "jspace.json"), encoding="utf-8")), ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c"),
        "CONFIG": safe_json(json.load(open(os.path.join(ROOT, "data", "config.json"), encoding="utf-8"))),
    }
    parts["CSS"] = parts["CSS"].replace("{{FONT_NORD}}", parts["FONT_NORD"]).replace("{{FONT_RUNIC}}", parts["FONT_RUNIC"]).replace("{{PHOENIX}}", parts["PHOENIX"])
    html = re.sub(r"\{\{(\w+)\}\}", lambda m: parts[m.group(1)], read("src", "template.html"))
    html = html.replace("__CSP__", csp(html), 1)
    os.makedirs(os.path.join(ROOT, "dist"), exist_ok=True)
    out = os.path.join(ROOT, "dist", "index.html")
    with open(out, "w", encoding="utf-8") as f:
        f.write(html)
    print("built dist/index.html  v%s  %.0f KB" % (version, os.path.getsize(out) / 1024))
    # M17: phone app files (manifest, service worker, icons) go next to index.html, in dist/ and in the site root (GitHub Pages)
    for name in sorted(os.listdir(os.path.join(ROOT, "pwa"))):
        data = open(os.path.join(ROOT, "pwa", name), "rb").read()
        if name == "sw.js":
            data = data.replace(b"__VERSION__", version.encode())
        for d in (os.path.join(ROOT, "dist"), ROOT):
            open(os.path.join(d, name), "wb").write(data)
    build_report(version)
    if "--zip" in sys.argv:
        z = os.path.join(ROOT, "dist", "NORTH-BLACK-OPS-site-v%s.zip" % version)
        with zipfile.ZipFile(z, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.write(out, "index.html")
            zf.write(os.path.join(ROOT, "src", "fonts", "OFL-GermaniaOne.txt"), "OFL-GermaniaOne.txt")
            for extra in ("CHANGELOG.md", "README.md"):
                if os.path.exists(os.path.join(ROOT, extra)):
                    zf.write(os.path.join(ROOT, extra), extra)
        print("wrote", os.path.relpath(z, ROOT))


if __name__ == "__main__":
    main()
