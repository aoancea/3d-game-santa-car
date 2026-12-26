// Sculpts the car body, its snow and the driver as signed distance fields and meshes them (surface nets).
// Run: node tools/build-car.mjs  ->  assets/car.bin
import fs from 'fs';
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
const smax = (a, b, k) => -smin(-a, -b, k);
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t, P = (x, n) => Math.pow(Math.abs(x), n);
const norm = f => (x, y, z) => { const e = .004, v = f(x, y, z); const gx = (f(x + e, y, z) - v) / e, gy = (f(x, y + e, z) - v) / e, gz = (f(x, y, z + e) - v) / e; return v / Math.max(Math.hypot(gx, gy, gz), .35); };
const WZF = 1.00, WZR = -.98, WY = .29;
const lower = norm((x, y, z) => {
  const top = .885 - .175 * Math.pow(ss(.35, 1.75, z), 1.0) - .115 * ss(-.75, -1.65, z), bot = .20 + .05 * ss(1.1, 1.6, Math.abs(z)); const yc = (top + bot) / 2, h = (top - bot) / 2;
  const v = (y - bot) / (top - bot), w = .672 + .028 * Math.sin(Math.min(1, Math.max(0, v)) * 3.14) - .06 * ss(.9, 1.6, Math.abs(z));
  return Math.pow(P(x / w, 3.6) + P((y - yc) / h, 3.4) + P((z - .0) / (1.60), 4.6), 1 / 3.6) - 1;
});
const cabin = norm((x, y, z) => {
  const v = Math.min(1.1, Math.max(-.4, (y - .80) / .56)), hw = lerp(.628, .492, Math.max(0, v) ** 1.15), zf = lerp(.70, .20, v), zr = lerp(-1.10, -.66, Math.sign(v) * Math.abs(v) ** 1.35), zc = (zf + zr) / 2, hl = (zf - zr) / 2;
  return Math.pow(P(x / hw, 4.6) + P((z - zc) / hl, 5.4) + P(Math.max(y - .62, 0) / .745, 9), 1 / 4.6) - 1;
});
const ell = (x, y, z, cx, cy, cz, a, b, c) => { const q = Math.hypot((x - cx) / a, (y - cy) / b, (z - cz) / c), g = Math.hypot((x - cx) / a / a, (y - cy) / b / b, (z - cz) / c / c); return q * (q - 1) / Math.max(g, 1e-4); };
const cap = (x, y, z, a, b, r0, r1) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], q = [x - a[0], y - a[1], z - a[2]], l = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, t = Math.min(1, Math.max(0, (q[0] * d[0] + q[1] * d[1] + q[2] * d[2]) / l)); return Math.hypot(q[0] - d[0] * t, q[1] - d[1] * t, q[2] - d[2] * t) - lerp(r0, r1, t); };
function body(x, y, z) {
  const ax = Math.abs(x); let d = smin(lower(ax, y, z), cabin(ax, y, z), .085);
  d = smin(d, ell(ax, y, z, .585, .37, WZF, .150, .37, .47), .10); d = smin(d, ell(ax, y, z, .585, .38, WZR, .155, .39, .48), .10);
  d = smin(d, cap(ax, y, z, [.468, .625, 1.22], [.468, .640, 1.475], .125, .122), .075); // headlamp pods
  // rolled lip then wheel wells
  for (const wz of [WZF, WZR]) { const r = Math.hypot(y - WY, z - wz); const lip = smax(Math.abs(r - .366) - .016, d - .013, .012); d = smin(d, lip, .012); const well = Math.max(r - .352, .34 - ax); d = smax(d, -well, .012); }
  return smax(d, .205 - y, .03);
}
let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const NG = Array.from({ length: 4096 }, rnd); const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const g = (a, b) => NG[((a * 57 + b * 131) % 4096 + 4096) % 4096]; return lerp(lerp(g(i, j), g(i + 1, j), u), lerp(g(i, j + 1), g(i + 1, j + 1), u), v); };
// snow thickness over the body, seen from above
function snowT(x, z) {
  const n = vn(x * 7 + 40, z * 7 + 40) * .6 + vn(x * 19, z * 19) * .27 + vn(x * 46, z * 46) * .13, ax = Math.abs(x);
  let t = -.03; const add = (m, h) => { t = Math.max(t, m * h * (.45 + 1.0 * n) - .022 * (1 - m) - .008); };
  add(ss(.50, .38, ax) * ss(-.72, -.58, z) * ss(.20, .06, z), .052);                       // roof
  add(ss(.54, .34, ax + .34 * (n - .4)) * ss(.64, .74, z) * ss(1.20, .84, z + .75 * (n - .4)), .034);     // cowl and bonnet
  add(ss(.56, .34, ax + .42 * (n - .4)) * ss(-1.02, -1.12, z) * ss(-1.52, -1.24, z - .50 * (n - .4)), .036);  // engine lid
  return t;
}
const snow = (x, y, z) => { const t = snowT(x, z); return body(x, y - t, z); };
// ---- driver
const SX = .265, SZ = -.16; const parts = [
  [1, (x, y, z) => { let d = ell(x, y, z, SX, .74, SZ, .225, .27, .18); d = smin(d, cap(x, y, z, [SX - .17, .87, SZ + .02], [SX - .19, .70, SZ + .24], .068, .058), .05); d = smin(d, cap(x, y, z, [SX + .17, .87, SZ + .02], [SX + .16, .70, SZ + .24], .068, .058), .05); d = smin(d, cap(x, y, z, [SX - .19, .70, SZ + .24], [SX - .11, .84, SZ + .47], .056, .045), .03); return smin(d, cap(x, y, z, [SX + .16, .70, SZ + .24], [SX + .11, .84, SZ + .47], .056, .045), .03); }],
  [2, (x, y, z) => { let d = ell(x, y, z, SX, 1.035, SZ + .03, .098, .115, .108); d = smin(d, ell(x, y, z, SX, 1.025, SZ + .142, .024, .022, .026), .02); return d; }],
  [3, (x, y, z) => { let d = smin(ell(x, y, z, SX, .955, SZ + .095, .098, .115, .070), ell(x, y, z, SX, .90, SZ + .10, .075, .10, .055), .05); d += .0050 * Math.sin((x - SX) * 150 + Math.sin(y * 42) * 1.3) * Math.sin(y * 36 + x * 30 + 1) + .0035 * Math.sin(y * 95 + (x - SX) * 60); d = smin(d, ell(x, y, z, SX, 1.045, SZ - .045, .108, .085, .075), .03); d = Math.min(d, cap(x, y, z, [SX - .045, 1.0, SZ + .148], [SX + .045, 1.0, SZ + .148], .017, .017)); const q = Math.hypot(Math.hypot(x - SX, (z - SZ - .02)) - .098, (y - 1.098) * .9) - .030; d = Math.min(d, q); d = Math.min(d, Math.hypot(x - SX + .15, y - 1.105, z - SZ + .17) - .036); return Math.min(d, Math.min(cap(x, y, z, [SX - .12, .82, SZ + .43], [SX - .115, .83, SZ + .45], .055, .055), cap(x, y, z, [SX + .12, .82, SZ + .43], [SX + .115, .83, SZ + .45], .055, .055))); }],
  [4, (x, y, z) => { let d = ell(x, y, z, SX, 1.11, SZ + .012, .100, .105, .105); d = smin(d, cap(x, y, z, [SX - .01, 1.19, SZ - .02], [SX - .09, 1.21, SZ - .10], .055, .035), .05); return smin(d, cap(x, y, z, [SX - .09, 1.21, SZ - .10], [SX - .15, 1.12, SZ - .165], .035, .020), .03); }],
  [5, (x, y, z) => Math.min(ell(x, y, z, SX - .105, .855, SZ + .485, .038, .042, .036), ell(x, y, z, SX + .105, .855, SZ + .485, .038, .042, .036))],
];
function mesh(f, lo, hi, h, keep = null) {
  const n = lo.map((l, i) => Math.ceil((hi[i] - l) / h) + 1), [nx, ny, nz] = n, V = new Float32Array(nx * ny * nz), id = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) V[id(i, j, k)] = f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h);
  const vi = new Int32Array(V.length).fill(-1), p = [], I = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let c = 0, s = [0, 0, 0], m = 0; const q = [0, 1, 2, 3, 4, 5, 6, 7].map(b => V[id(i + (b & 1), j + (b >> 1 & 1), k + (b >> 2))]); for (const v of q) if (v < 0) c++; if (!c || c === 8) continue;
    for (let a = 0; a < 8; a++) for (const e of [1, 2, 4]) { if (a & e) continue; const b = a | e; if ((q[a] < 0) === (q[b] < 0)) continue; const t = q[a] / (q[a] - q[b]); s[0] += (a & 1) + (e === 1 ? t : 0); s[1] += (a >> 1 & 1) + (e === 2 ? t : 0); s[2] += (a >> 2) + (e === 4 ? t : 0); m++; }
    vi[id(i, j, k)] = p.length / 3; p.push(lo[0] + (i + s[0] / m) * h, lo[1] + (j + s[1] / m) * h, lo[2] + (k + s[2] / m) * h);
  }
  const E = .0012, G = (x, y, z) => [f(x + E, y, z) - f(x - E, y, z), f(x, y + E, z) - f(x, y - E, z), f(x, y, z + E) - f(x, y, z - E)]; const N = [];
  for (let a = 0; a < p.length; a += 3) { for (let it = 0; it < 3; it++) { const d = f(p[a], p[a + 1], p[a + 2]), g = G(p[a], p[a + 1], p[a + 2]).map(v => v / (2 * E)), l = g[0] ** 2 + g[1] ** 2 + g[2] ** 2 + 1e-6; const st = Math.max(-h * .5, Math.min(h * .5, d / Math.sqrt(l))) / Math.sqrt(l); for (let c = 0; c < 3; c++) p[a + c] -= g[c] * st; } const g = G(p[a], p[a + 1], p[a + 2]), l = Math.hypot(...g) || 1; N.push(g[0] / l, g[1] / l, g[2] / l); }
  const quad = (a, b, c, d, fl) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (fl) I.push(a, c, b, a, d, c); else I.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const s = V[id(i, j, k)] < 0; if (s !== V[id(i + 1, j, k)] < 0) quad(vi[id(i, j - 1, k - 1)], vi[id(i, j, k - 1)], vi[id(i, j, k)], vi[id(i, j - 1, k)], !s); if (s !== V[id(i, j + 1, k)] < 0) quad(vi[id(i - 1, j, k - 1)], vi[id(i - 1, j, k)], vi[id(i, j, k)], vi[id(i, j, k - 1)], !s); if (s !== V[id(i, j, k + 1)] < 0) quad(vi[id(i - 1, j - 1, k)], vi[id(i, j - 1, k)], vi[id(i, j, k)], vi[id(i - 1, j, k)], !s); }
  let J = I; if (keep) { J = []; for (let a = 0; a < I.length; a += 3) if ([0, 1, 2].every(q => { const v = I[a + q] * 3; return keep(p[v], p[v + 1], p[v + 2], N[v + 1]); })) J.push(I[a], I[a + 1], I[a + 2]); const mp = new Map(), p2 = [], n2 = []; J = J.map(v => { if (!mp.has(v)) { mp.set(v, p2.length / 3); p2.push(p[v * 3], p[v * 3 + 1], p[v * 3 + 2]); n2.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); } return mp.get(v); }); return { p: p2, n: n2, i: J }; }
  return { p, n: N, i: J };
}
const only = process.argv[2]; const t0 = Date.now();
const M = { body: mesh(body, [-.80, .14, -1.68], [.80, 1.44, 1.68], .0165), snow: mesh(snow, [-.62, .55, -1.66], [.62, 1.48, 1.45], .0165, (x, y, z, ny) => snowT(x, z) > -.016 && ny > .05) };
const san = { p: [], n: [], i: [], m: [] }; for (const [id, f] of parts) { const m = mesh(f, [-.05, .42, -.48], [.58, 1.34, .42], .0125), b = san.p.length / 3; for (const v of m.p) san.p.push(v); for (const v of m.n) san.n.push(v); for (const v of m.i) san.i.push(v + b); for (let i = 0; i < m.p.length / 3; i++) san.m.push(id); } M.santa = san;
const head = {}, chunks = []; let off = 0; const push = b => { const o = off; chunks.push(b); off += b.length; const pad = (4 - off % 4) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); off += pad; } return o; };
for (const [k, m] of Object.entries(M)) { const nv = m.p.length / 3; head[k] = { nv, ni: m.i.length, p: push(Buffer.from(new Int16Array(m.p.map(v => Math.round(v / 1.8 * 32767))).buffer)), n: push(Buffer.from(new Int8Array(m.n.map(v => Math.round(v * 127))).buffer)), i: push(Buffer.from(new Uint32Array(m.i).buffer)) }; if (m.m) head[k].m = push(Buffer.from(new Uint8Array(m.m))); console.log(k, nv, m.i.length / 3); }
const h = Buffer.from(JSON.stringify(head).padEnd(1024, ' ')); fs.writeFileSync('assets/car.bin', Buffer.concat([h, ...chunks])); console.log((off / 1e6).toFixed(2) + 'MB', Date.now() - t0, 'ms');
