#!/usr/bin/env python3
"""Cloudflare's rules in front of our two servers and the page, as one script for the Cloudflare connector (its tool `execute`).

  python3 -I tools/edge.py test     the test servers only: go-test. and intel-test.northblackops.com
  python3 -I tools/edge.py live     the test and the live servers, the headers of the page, HSTS, TLS 1.2 or newer (owner's yes first)

What it sets, always whole: the lists in Cloudflare become exactly these.
  1  only our own page may ask the servers. Open without it: Discord cards (/b/), /health, recordings (/api/v1/voice/)
  2  only the methods we use; PUT only for a recording
  3  one address asks at most RATE times in 10 seconds, else it waits 10 seconds. (Free plan: one such rule, by path and address, nothing longer)
  4  no other site may show our page inside its own; no guessing what a file is
A script can pretend to be our page, so 1 stops only simple floods. The logins and roles are checked by the servers themselves, never here.
"""
import json, sys

ZONE = "b2fce2ec1d74612ffcf19cb449378735"
RATE = 60  # opening the map with five extra characters takes about 30 with the browser's own questions (OPTIONS)
PAGE, TEST_PAGE = "https://northblackops.com", "https://north-black-ops-dev.northblackops.workers.dev"
TEST, LIVE = ["go-test.northblackops.com", "intel-test.northblackops.com"], ["go.northblackops.com", "intel.northblackops.com"]
PATHS = ["/r/", "/api/", "/link", "/card", "/loc", "/roles", "/shared", "/sides", "/feedback", "/rep/", "/b/"]
SAFE = {"Content-Security-Policy": "frame-ancestors 'none'", "X-Frame-Options": "DENY", "X-Content-Type-Options": "nosniff"}


def few(hosts):
    return "{" + " ".join('"%s"' % h for h in hosts) + "}"


def only_page(hosts, origin):
    path = "http.request.uri.path"
    free = 'starts_with(%s, "/b/") or starts_with(%s, "/api/v1/voice/") or %s in {"/health" "/api/v1/health"}' % (path, path, path)
    return '(http.host in %s and not (%s) and not any(http.request.headers["origin"][*] eq "%s"))' % (few(hosts), free, origin)


def rules(live):
    hosts = TEST + (LIVE if live else [])
    gate = only_page(TEST, TEST_PAGE) + (" or " + only_page(LIVE, PAGE) if live else "")
    ways = '(http.host in %s and not http.request.method in {"GET" "HEAD" "POST" "OPTIONS"} and not (http.request.method eq "PUT" and starts_with(http.request.uri.path, "/api/v1/voice/")))' % few(hosts)
    return {
        "http_request_firewall_custom": [
            {"ref": "nbo_only_page", "description": "Our servers: only our own page may ask", "expression": gate, "action": "block"},
            {"ref": "nbo_methods", "description": "Our servers: only the methods we use", "expression": ways, "action": "block"}],
        "http_ratelimit": [
            {"ref": "nbo_rate", "description": "Our servers: %d questions in 10 seconds from one address" % RATE, "action": "block",
             "expression": " or ".join('(starts_with(http.request.uri.path, "%s"))' % p for p in PATHS),
             "ratelimit": {"characteristics": ["ip.src", "cf.colo.id"], "period": 10, "requests_per_period": RATE, "mitigation_timeout": 10}}],
        "http_response_headers_transform": [
            {"ref": "nbo_safe", "description": "No other site may show our page inside its own", "action": "rewrite",
             "expression": "(http.host in %s)" % few(hosts + (["northblackops.com", "www.northblackops.com"] if live else [])),
             "action_parameters": {"headers": {k: {"operation": "set", "value": v} for k, v in SAFE.items()}}}],
    }


SCRIPT = r"""async () => {
  const P = %s, Z = "/zones/" + P.zone, o = {};
  for (const [phase, rules] of Object.entries(P.rules)) { const r = await cloudflare.request({ method: "PUT", path: Z + "/rulesets/phases/" + phase + "/entrypoint", body: { rules } }); o[phase] = r.result.rules.map((x) => [x.ref, x.enabled, x.expression]); }
  for (const [id, value] of Object.entries(P.settings)) o[id] = (await cloudflare.request({ method: "PATCH", path: Z + "/settings/" + id, body: { value } })).result.value;
  return o;
}"""


def main():
    if len(sys.argv) != 2 or sys.argv[1] not in ("test", "live"):
        sys.exit(__doc__)
    live = sys.argv[1] == "live"
    settings = {"min_tls_version": "1.2", "security_header": {"strict_transport_security": {"enabled": True, "max_age": 15552000, "include_subdomains": False, "preload": False, "nosniff": True}}} if live else {}
    print(SCRIPT % json.dumps({"zone": ZONE, "rules": rules(live), "settings": settings}))


main()
