/* offers: $, VERSION, DATA, CHANGELOG, CONFIG, clamp, lerp, ease, SEC_COLORS, secText, secClass, N, REGIONS, R, sName, sReg, sSec, sBand, P2x, P2y, P3x, P3y, tX, tY, tZ, sHigh, nameIdx, G, gA, gB, gCross, bandLists, labelOrder, regCount, regionOrder, findSystem, sysMatches, SHIPS, GROUPS, JDC_ROMAN, rangeOf, RG */
/* core: embedded data, colours, helpers (M1) */
const $ = (id) => document.getElementById(id);
const VERSION = document.querySelector('meta[name="nbo-version"]').content;
const DATA = JSON.parse($('nbo-data').textContent);
const CHANGELOG = JSON.parse($('nbo-changelog').textContent);
const CONFIG = JSON.parse($('nbo-config').textContent); /* clientId (public, not a secret) + ESI compatibility date; see data/config.json */

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);

/* security: displayed value = true value rounded half-up to one decimal */
const SEC_COLORS = ['#f00000', '#d73000', '#f04800', '#f06000', '#d77700', '#efef00', '#8fef2f', '#00f000', '#00ef47', '#48f0c0', '#2fefef'];
const secTenth = (s) => Math.floor(s * 10 + 0.5);
const secBand = (s) => clamp(secTenth(s), 0, 10);
const secText = (s) => { const t = secTenth(s); return (t < 0 ? '-' : '') + (Math.abs(t) / 10).toFixed(1); };
const secClass = (s) => { const t = secTenth(s); return t >= 5 ? 'High-sec' : t >= 1 ? 'Low-sec' : 'Null-sec'; };

/* universe: columns = id, name, regionIdx, security, x, y, z, u, v (x/z true space ly, u/v 2D schematic ly-equivalent) */
const N = DATA.systems.length;
const REGIONS = DATA.regions;
const R = REGIONS.length;
const sName = new Array(N);
const sReg = new Uint8Array(N);
const sSec = new Float32Array(N);
const sBand = new Uint8Array(N);
const P2x = new Float32Array(N), P2y = new Float32Array(N); /* 2D schematic, north = +y */
const P3x = new Float32Array(N), P3y = new Float32Array(N); /* true space top-down: x east, z north */
const tX = new Float64Array(N), tY = new Float64Array(N), tZ = new Float64Array(N); /* true 3D position in ly, used for all range maths */
const sHigh = new Uint8Array(N); /* 1 = high-sec (displayed 0.5 or more): cannot be jumped into */
const nameIdx = new Map();
for (let i = 0; i < N; i++) {
  const s = DATA.systems[i];
  sName[i] = s[1]; sReg[i] = s[2]; sSec[i] = s[3]; sBand[i] = secBand(s[3]);
  P3x[i] = s[4]; P3y[i] = s[6]; P2x[i] = s[7]; P2y[i] = s[8];
  tX[i] = s[4]; tY[i] = s[5]; tZ[i] = s[6]; sHigh[i] = secTenth(s[3]) >= 5 ? 1 : 0;
  nameIdx.set(s[1].toLowerCase(), i);
}
const G = DATA.gates.length;
const gA = new Int32Array(G), gB = new Int32Array(G), gCross = new Uint8Array(G);
const sDeg = new Uint8Array(N);
for (let k = 0; k < G; k++) {
  const a = DATA.gates[k][0], b = DATA.gates[k][1];
  gA[k] = a; gB[k] = b; gCross[k] = sReg[a] !== sReg[b] ? 1 : 0; sDeg[a]++; sDeg[b]++;
}
const sortedNames = sName.slice().sort((a, b) => a.localeCompare(b, 'en'));
const bandLists = Array.from({ length: 11 }, () => []);
for (let i = 0; i < N; i++) bandLists[sBand[i]].push(i);
const labelOrder = Array.from({ length: N }, (_, i) => i).sort((a, b) => sDeg[b] - sDeg[a] || a - b);
const regCount = new Uint16Array(R);
for (let i = 0; i < N; i++) regCount[sReg[i]]++;
const regionOrder = Array.from({ length: R }, (_, i) => i).sort((a, b) => regCount[b] - regCount[a]);

/* systems for typed text, best first: the exact name, names that begin with it, names that hold it; dashes and blanks may be left out ("1dq1a") */
const sysBare = (t) => t.toLowerCase().replace(/[\s-]+/g, '');
const sysNames = sortedNames.map((n) => [n.toLowerCase(), sysBare(n)]);
function sysMatches(text, max) {
  const q = text.trim().toLowerCase(), b = sysBare(q), out = [];
  if (!b) return out;
  if (nameIdx.has(q)) out.push(nameIdx.get(q));
  for (const fits of [(n) => n[0].startsWith(q), (n) => n[1].startsWith(b), (n) => n[0].includes(q), (n) => n[1].includes(b)])
    for (let k = 0; k < sysNames.length && out.length < max; k++) if (fits(sysNames[k])) { const i = nameIdx.get(sysNames[k][0]); if (!out.includes(i)) out.push(i); }
  return out;
}
function findSystem(text) { const l = sysMatches(text, 1); return l.length ? l[0] : -1; }

/* ---------- M2: ship classes and range state ---------- */
const SHIPS = [
  { id: 'blops', name: 'Black Ops', base: 4.0 }, { id: 'carrier', name: 'Carrier', base: 3.5 }, { id: 'dread', name: 'Dreadnought', base: 3.5 },
  { id: 'super', name: 'Supercarrier', base: 3.0 }, { id: 'titan', name: 'Titan', base: 3.0 },
  { id: 'fax', name: 'Force Auxiliary (FAX)', base: 3.5, optional: true }, { id: 'jf', name: 'Jump Freighter', base: 5.0, optional: true },
];
const GROUPS = [
  { base: 3.0, name: 'Supercarrier · Titan', col: '#4aa8ff' }, { base: 3.5, name: 'Carrier · Dreadnought · FAX', col: '#ffb454' },
  { base: 4.0, name: 'Black Ops', col: '#3ddc84' }, { base: 5.0, name: 'Jump Freighter', col: '#b48cff' },
];
const JDC_ROMAN = ['0', 'I', 'II', 'III', 'IV', 'V'];
const rangeOf = (base, jdc) => base * (1 + 0.2 * jdc); /* +20% per Jump Drive Calibration level */
const RG = {
  origin: -1, ship: 0, jdc: 5, range: 8, hideOut: false, all: false, pick: false, glowCount: 0,
  inR: new Uint8Array(N),      /* 1 = can jump here with the chosen class */
  hollow: new Uint8Array(N),   /* 1 = high-sec within range (cannot jump) */
  tier: new Int8Array(N).fill(-1), /* overlay: index of the shortest-range class group that reaches it */
  vis: new Uint8Array(N).fill(1),
  dist: new Float64Array(N),
  list: [], count: 0, highCount: 0,
};
