/* Where a question comes from, for the limits per address of both servers. One home or phone has a whole IPv6 block (the first four groups, a /64) with
   more addresses than can be counted, so the block counts as one; an IPv4 address counts by itself. */
export function askerOf(request) {
  const ip = String(request.headers.get("CF-Connecting-IP") || "none").toLowerCase(); if (!ip.includes(":")) return ip;
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip); if (v4) return v4[1];
  const [a, b] = ip.split("::"), left = a ? a.split(":") : [], right = b ? b.split(":") : [];
  const all = b === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
