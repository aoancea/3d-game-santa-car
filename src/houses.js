import * as THREE from 'three';
import { Geo, T as MT, TR, rng, lerp, clamp, smooth, vnoise } from './core.js';
import { CHURCH, SQUARE } from './layout.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

// Collects geometry per material and per ~128 m cell so the whole village draws in a few dozen calls.
export class Builder {
  constructor(lf) { this.cells = new Map(); this.lf = lf; this.bulbs = []; this.glows = []; this.smoke = []; this.occ = []; this.cellKey = '0'; this.M = new THREE.Matrix4(); }
  at(M) { this.M.copy(M); const e = M.elements; this.cellKey = `${Math.floor((e[12] + 256) / 128)},${Math.floor((e[14] + 316) / 128)}`; return this; }
  g(mat, m = null) { const k = mat + '|' + this.cellKey; let g = this.cells.get(k); if (!g) this.cells.set(k, g = new Geo()); g.setMatrix(m ? this.M.clone().multiply(m) : this.M); g.col = [1, 1, 1]; return g; }
  world(x, y, z, m = null) { const v = V3(x, y, z); if (m) v.applyMatrix4(m); return v.applyMatrix4(this.M); }
  bulb(v, col, house, s = .05) { this.bulbs.push(v.x, v.y, v.z, ...col, house, s); }
  glow(v, col, size) { this.glows.push(v.x, v.y, v.z, ...col, size); }
}

// snow drifted against the foot of a building; c = its collider box {x,z,hw,hd,rot}, Y = ground height
export function drift(B, c, Y, { h = .42, w = .8, doors = [], inset = .12, seed = 0 } = {}) {
  B.at(MT(c.x, 0, c.z)); const g = B.g('snow'), cr = Math.cos(c.rot), sr = Math.sin(c.rot), pts = []; const W = c.hw - inset, D = c.hd - inset;
  const side = (ax, az, bx, bz, nx, nz) => { const L = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.round(L / .4)); for (let i = 0; i <= n; i++) pts.push([lerp(ax, bx, i / n), lerp(az, bz, i / n), nx, nz]); };
  const corner = (x, z, a0) => { for (let i = 1; i < 4; i++) { const a = a0 + i / 4 * Math.PI / 2; pts.push([x, z, Math.cos(a), Math.sin(a)]); } };
  side(W, -D, W, D, 1, 0); corner(W, D, 0); side(W, D, -W, D, 0, 1); corner(-W, D, Math.PI / 2); side(-W, D, -W, -D, -1, 0); corner(-W, -D, Math.PI); side(-W, -D, W, -D, 0, -1); corner(W, -D, Math.PI * 1.5); pts.push(pts[0]);
  const K = 6, P = pts.map(([lx, lz, nx, nz]) => { const row = []; const X = lx * cr + lz * sr, Z = -lx * sr + lz * cr, NX = nx * cr + nz * sr, NZ = -nx * sr + nz * cr; const wx = c.x + X, wz = c.z + Z; let k = .35 + 1.1 * vnoise(wx * .55 + seed, wz * .55) * (.6 + .8 * vnoise(wx * 1.7, wz * 1.7 + seed)); for (const d of doors) k *= smooth(.8, 1.9, Math.hypot(d.x - wx, d.z - wz)); const H = h * k, Wd = w * (.45 + .75 * k); for (let j = 0; j <= K; j++) { const u = j / K, o = u * Wd, x = X + NX * o, z = Z + NZ * o; row.push([x, Y(c.x + x, c.z + z) + H * Math.pow(1 - u, 1.7) - .05 * u * u - .015, z]); } return row; });
  const b = g.p.length / 3, n = P.length, at = (i, j) => P[clamp(i, 0, n - 1)][clamp(j, 0, K)]; for (let i = 0; i < n; i++) for (let j = 0; j <= K; j++) { const a = at(i - 1, j), e = at(i + 1, j), d = at(i, j - 1), f = at(i, j + 1); const u = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], v = [f[0] - d[0], f[1] - d[1], f[2] - d[2]]; let N = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (N[1] < 0) N = N.map(q => -q); const nl = Math.hypot(...N); if (nl < 1e-5) { const [, , nx, nz] = pts[i]; N = [nx * cr + nz * sr, .7, -nx * sr + nz * cr]; } g.vert(...P[i][j], ...N, 0, 0); }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < K; j++) { const a = b + i * (K + 1) + j, e = a + K + 1; g.i.push(a, e, a + 1, a + 1, e, e + 1); }
}

// rounded snow pillow, bottom at y
export function pillow(g, cx, y, cz, sx, sz, h, { nx = 6, nz = 4, seed = 0, e = 3 } = {}) {
  const b = g.p.length / 3, P = (i, j) => { const u = i / nx * 2 - 1, v = j / nz * 2 - 1; const su = Math.sign(u) * Math.pow(Math.abs(u), .7), sv = Math.sign(v) * Math.pow(Math.abs(v), .7); const k = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(su), e)), .42) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(sv), e)), .42); return [cx + su * sx / 2, y + h * k * (.82 + .36 * vnoise(seed + cx * 2 + su * sx * 1.3, cz * 2 + sv * sz * 1.3 + seed)), cz + sv * sz / 2]; };
  const pts = []; for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) pts.push(P(i, j));
  const at = (i, j) => pts[clamp(j, 0, nz) * (nx + 1) + clamp(i, 0, nx)];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const a = at(i - 1, j), c = at(i + 1, j), d = at(i, j - 1), f = at(i, j + 1); const ux = c[0] - a[0], uy = c[1] - a[1], vz = f[2] - d[2], vy = f[1] - d[1]; const q = at(i, j); g.vert(...q, -uy * vz, ux * vz, -vy * ux, 0, 0); }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = b + j * (nx + 1) + i; g.i.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2); }
}

// Thick wind-packed snow over a gable roof. Ridge along z. Returns nothing, appends to g.
function roofSnow(g, hw, eaveY, ridgeY, z0, z1, th, seed) {
  const L = Math.hypot(hw, ridgeY - eaveY), sx = hw / L, sy = (ridgeY - eaveY) / L, nu = Math.max(14, Math.round((z1 - z0) / .38)), prof = [];
  // cross-section q: signed distance from ridge along the slope, with a rounded, slightly sagging lip at each eave
  const nq = 11; for (let i = -nq; i <= nq; i++) { const s = i / nq, a = Math.sign(s) * Math.pow(Math.abs(s), .8); prof.push(a); }
  const rows = []; for (let k = 0; k <= nu; k++) {
    const u = k / nu, uu = u < .5 ? .5 * Math.pow(u * 2, 1.35) : 1 - .5 * Math.pow((1 - u) * 2, 1.35), z = lerp(z0, z1, uu), ed = Math.min(z - z0, z1 - z), r = clamp(ed / .34); const er = Math.sqrt(1 - (1 - r) * (1 - r)); const row = [];
    const lip = (side) => { const over = .10 + .16 * vnoise(z * .7 + seed, side * 7 + seed), t = th * er * (.85 + .4 * vnoise(z * .5 + seed, 3 + side * 5)); const ex = L + over * er; const f = (s, n) => [side * (s * sx - 0) * 1 + side * n * sy, ridgeY - s * sy + n * sx, z]; return [f(L - .12, -.02), f(ex - .02, .02 * er), f(ex + .05 * er, t * .30), f(ex, t * .68), f(ex - .14, t * .93)]; };
    row.push(...lip(-1));
    for (const a of prof) { const s = Math.abs(a) * (L - .30), sd = a < 0 ? -1 : 1; const n = th * er * (.82 + .38 * vnoise(z * .42 + seed, a * 2.4 + seed * 1.7) + .10 * vnoise(z * 1.7, a * 9 + seed)); const rr = Math.exp(-s * s * 6) * .08; row.push([sd * s * sx + sd * n * sy * smooth(0, .5, s), ridgeY - s * sy + n * sx - rr + (1 - smooth(0, .5, s)) * n * .12, z]); }
    row.push(...lip(1).reverse()); rows.push(row);
  }
  const m = rows[0].length, b = g.p.length / 3; for (let k = 0; k <= nu; k++) for (let i = 0; i < m; i++) { const q = rows[k][i], a = rows[k][Math.max(0, i - 1)], c = rows[k][Math.min(m - 1, i + 1)], d = rows[Math.max(0, k - 1)][i], f = rows[Math.min(nu, k + 1)][i]; const u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [f[0] - d[0], f[1] - d[1], f[2] - d[2]]; g.vert(...q, v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0], q[0], q[2]); }
  for (let k = 0; k < nu; k++) for (let i = 0; i < m - 1; i++) { const a = b + k * m + i; g.i.push(a, a + m, a + 1, a + 1, a + m, a + m + 1); }
}

function icicles(g, R, x0, z0, x1, z1, y, dens = 5) { const L = Math.hypot(x1 - x0, z1 - z0), n = L * dens | 0; for (let i = 0; i < n; i++) { const t = R(); const cl = vnoise(t * L * .9 + x0 * 3, z0 + y); if (cl < .47) continue; const l = (.08 + .62 * Math.pow(R(), 2.6)) * smooth(.45, .75, cl) + .05, r = .010 + l * .028, x = lerp(x0, x1, t), z = lerp(z0, z1, t); for (let k = 0; k < 4; k++) { const a = k * 1.5708, b = a + 1.5708; const p = [x + Math.cos(a) * r, y, z + Math.sin(a) * r], q = [x + Math.cos(b) * r, y, z + Math.sin(b) * r], tip = [x, y - l, z]; const i0 = g.vert(...p, Math.cos(a), .1, Math.sin(a), 0, 0), i1 = g.vert(...q, Math.cos(b), .1, Math.sin(b), 1, 0), i2 = g.vert(...tip, Math.cos((a + b) / 2), -.2, Math.sin((a + b) / 2), .5, 1); g.i.push(i1, i0, i2); } } }

const SHUT = [[.055, .12, .075], [.30, .035, .03], [.05, .085, .16], [.22, .12, .06], [.08, .14, .11]];
const WARM = [1, .60, .26];
const RED = [3.0, .16, .07], GREEN = [.12, 1.10, .22], BLUE = [.24, .72, 3.4], GOLD = [1.35, .70, .15], PINK = [2.4, .30, .95], ICE = [.75, 1.0, 1.4];
const PALETTES = [[WARM], [WARM], [WARM], [GOLD, RED, GREEN, BLUE], [RED, GREEN, GOLD, BLUE, PINK], [WARM, RED], [RED, GREEN, WARM], [ICE], [GOLD, BLUE, RED, GREEN]];

export function lightString(B, a, b, sag, house, { step = .34, cols = null, s = .055 } = {}) {
  const L = a.distanceTo(b), n = Math.max(2, Math.round(L / step)); const P = t => { const v = a.clone().lerp(b, t); v.y -= sag * 4 * t * (1 - t); return v; };
  for (let i = 0; i <= n; i++) B.bulb(P(i / n).add(V3(0, -.05, 0)), cols ? cols[i % cols.length] : WARM, house, s);
  const g = B.gWire || (B.gWire = []); for (let i = 0; i < Math.min(n, 14); i++) g.push(P(i / Math.min(n, 14)), P((i + 1) / Math.min(n, 14)));
}

export function buildHouse(B, h, idx) {
  const R = rng(h.seed * 31 + 7), inn = h.type === 'inn', barn = h.type === 'barn', hut = h.type === 'hut';
  // gable runs along local z; "side" houses turn the ridge parallel to the street
  const W = h.side ? h.d : h.w, D = h.side ? h.w : h.d, M = MT(h.x, h.y, h.z, h.rot + (h.side ? -Math.PI / 2 : 0)); B.at(M);
  const fh = inn ? 3.0 : 2.65, base = h.floors === 1 ? (barn ? .9 : 1.1) : fh, H = h.floors * fh + (barn ? 1.9 : h.floors === 1 ? .5 : .35), pitch = inn ? .62 : R.range(.44, .56), over = inn ? 1.0 : R.range(1.15, 1.5), overE = inn ? .8 : R.range(.95, 1.25);
  const ridge = H + Math.tan(pitch) * W / 2, sideWood = h.wall !== 'plaster' || h.floors < 3, wood = R() < .5 ? 'planksH' : 'planksD', shut = SHUT[(h.seed * 3) % SHUT.length], tint = h.tint || [1, .95, .88];
  const lower = barn || hut ? 'stone' : h.wall === 'wood' ? 'stone' : h.wall, plTop = inn ? H : h.floors === 3 && h.wall === 'plaster' ? fh * 2 : base;
  h.H = H; h.ridge = ridge; B.occ.push({ x: h.x, z: h.z, w: W, d: D, rot: h.rot + (h.side ? -Math.PI / 2 : 0), top: h.y + H + .3, ridge: h.y + ridge, tan: Math.tan(pitch) }); const occ = B.occ[B.occ.length - 1];

  // --- masonry
  let g = B.g(lower); if (lower === 'plaster') g.col = tint; g.box(0, (plTop - 2.6) / 2, 0, W + .12, plTop + 2.6, D + .12, { grain: 'x', skip: 'td' });
  if (lower === 'plaster') { g = B.g('stone'); g.box(0, -1, 0, W + .26, 3.1, D + .26, { grain: 'x', skip: 'd' }); }
  // --- timber storeys and gables
  const gableTri = (gg, y0, z, s) => { const wAt = (y) => clamp((ridge - y) / Math.tan(pitch), 0, W / 2); const n = 1; const a = wAt(y0); if (a <= 0) return; gg.quad(...(s > 0 ? [[-a, y0, z], [a, y0, z], [a, Math.min(H, ridge), z], [-a, Math.min(H, ridge), z]] : [[a, y0, z], [-a, y0, z], [-a, H, z], [a, H, z]])); };
  if (plTop < H) { g = B.g(wood); g.col = barn ? [.75, .7, .66] : [1, .92, .84]; const y0 = plTop, hh = H - y0; g.quad([-W / 2, y0, D / 2], [W / 2, y0, D / 2], [W / 2, H, D / 2], [-W / 2, H, D / 2]); g.quad([W / 2, y0, -D / 2], [-W / 2, y0, -D / 2], [-W / 2, H, -D / 2], [W / 2, H, -D / 2]); g.quad([W / 2, y0, D / 2], [W / 2, y0, -D / 2], [W / 2, H, -D / 2], [W / 2, H, D / 2]); g.quad([-W / 2, y0, -D / 2], [-W / 2, y0, D / 2], [-W / 2, H, D / 2], [-W / 2, H, -D / 2]); }
  const gm = inn ? 'plaster' : R() < .5 ? 'planksV' : wood; g = B.g(gm); g.col = inn ? tint : gm === 'planksV' ? [.62, .5, .42] : [1, .92, .84];
  g.tri([-W / 2, H, D / 2], [W / 2, H, D / 2], [0, ridge, D / 2], [[0, 0], [W, 0], [W / 2, ridge - H]]); g.tri([W / 2, H, -D / 2], [-W / 2, H, -D / 2], [0, ridge, -D / 2], [[0, 0], [W, 0], [W / 2, ridge - H]]);
  // --- posts, belts
  g = B.g('planksD'); g.col = [.8, .72, .66];
  if (plTop < H) for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(sx * (W / 2 - .02), (plTop + H) / 2, sz * (D / 2 - .02), .24, H - plTop, .24);
  for (let f = 1; f <= h.floors; f++) { const y = f * fh; if (y < plTop - .1 || y > H - .2) continue; g.box(0, y, D / 2 + .04, W + .3, .22, .16); g.box(0, y, -D / 2 - .04, W + .3, .22, .16); g.box(W / 2 + .04, y, 0, .16, .22, D + .3); g.box(-W / 2 - .04, y, 0, .16, .22, D + .3); }
  g.box(0, H + .02, D / 2 + .05, W + .1, .22, .16); if (!inn) { g.box(0, (H + ridge) / 2 - .1, D / 2 + .06, .2, ridge - H - .2, .14); }
  // --- roof slabs, purlins, bargeboards
  const eaveX = W / 2 + overE, eaveY = H - Math.tan(pitch) * overE, z0 = -D / 2 - over * .8, z1 = D / 2 + over, rt = .16; const n = [Math.sin(pitch), Math.cos(pitch)];
  for (const s of [-1, 1]) {
    g = B.g('planksD'); g.col = [.72, .64, .58]; const a = [0, ridge], b = [s * eaveX, eaveY], a2 = [0, ridge + rt / n[1]], b2 = [s * (eaveX), eaveY + rt / n[1]]; const q = (p1, p2, p3, p4) => s > 0 ? g.quad(p1, p2, p3, p4) : g.quad(p2, p1, p4, p3); const L = Math.hypot(eaveX, ridge - eaveY);
    s > 0 ? g.quad([b[0], b[1], z1], [a[0], a[1], z1], [a[0], a[1], z0], [b[0], b[1], z0], [[0, 0], [0, L], [z1 - z0, L], [z1 - z0, 0]]) : g.quad([a[0], a[1], z1], [b[0], b[1], z1], [b[0], b[1], z0], [a[0], a[1], z0], [[0, L], [0, 0], [z1 - z0, 0], [z1 - z0, L]]);
    q([b[0], b[1], z1], [b[0], b[1], z0], [b2[0], b2[1], z0], [b2[0], b2[1], z1]);
    for (const [zz, dir] of [[z1, 1], [z0, -1]]) { const m = new THREE.Matrix4().makeRotationZ(-s * pitch); const Lb = L + .06, cx = s * eaveX / 2, cy = (ridge + eaveY) / 2 + rt * .45; const gg = B.g('planksD', MT(cx, cy, zz + dir * .03).multiply(m)); gg.col = [.95, .84, .74]; gg.box(0, 0, 0, Lb, .30, .07); }
    // rafter tails
    for (let z = z0 + .35; z < z1; z += .82) { const m = new THREE.Matrix4().makeRotationZ(-s * pitch); const gg = B.g('planksD', MT(s * (W / 2 + overE * .45), H - Math.tan(pitch) * overE * .45 - .09, z).multiply(m)); gg.col = [.6, .52, .46]; gg.box(0, 0, 0, overE * 1.25, .15, .12); }
  }
  g = B.g('planksD'); g.col = [.7, .6, .52]; for (const [px, py] of [[0, ridge - .16], [-W / 2, H - .10], [W / 2, H - .10], [-W / 4, (H + ridge) / 2 - .13], [W / 4, (H + ridge) / 2 - .13]]) g.box(px, py, (z0 + z1) / 2, .19, .22, z1 - z0 - .15);
  const th = R.range(.34, .50); roofSnow(B.g('snow'), eaveX, eaveY + rt / n[1], ridge + rt / n[1], z0 - .05, z1 + .06, th, h.seed); h.snowTop = ridge + th;
  for (const s of [-1, 1]) icicles(B.g('ice'), R, s * (eaveX + .04), z0 + .2, s * (eaveX + .04), z1 - .2, eaveY + .03, 5);

  // --- openings
  const wallM = { front: MT(0, 0, D / 2, 0), back: MT(0, 0, -D / 2, Math.PI), right: MT(W / 2, 0, 0, Math.PI / 2), left: MT(-W / 2, 0, 0, -Math.PI / 2) }, wLen = { front: W, back: W, right: D, left: D };
  const main = h.side ? 'right' : 'front'; h.windows = []; h.frames = [];
  const win = (wall, s, y, w, hh, { shutters = true, lit = null, pw = .1 } = {}) => {
    const m = wallM[wall], litv = lit ?? (R() < .74 ? R.range(.55, 1.15) : R() < .5 ? .10 : 0);
    let q = B.g('glass', m); q.col = [R(), litv, idx]; const o = pw - .035; const i0 = q.vert(s - w / 2, y, o, 0, 0, 1, -.5, 0), i1 = q.vert(s + w / 2, y, o, 0, 0, 1, .5, 0), i2 = q.vert(s + w / 2, y + hh, o, 0, 0, 1, .5, 1), i3 = q.vert(s - w / 2, y + hh, o, 0, 0, 1, -.5, 1); q.i.push(i0, i1, i2, i0, i2, i3);
    q = B.g('paint', m); q.col = inn ? [.80, .74, .64] : [.52, .42, .32]; const t = .075, zf = pw * .5 + .02, dp = pw + .05;
    q.box(s, y - t / 2, zf, w + t * 2, t, dp); q.box(s, y + hh + t / 2, zf, w + t * 2, t, dp); q.box(s - w / 2 - t / 2, y + hh / 2, zf, t, hh, dp); q.box(s + w / 2 + t / 2, y + hh / 2, zf, t, hh, dp); q.box(s, y + hh / 2, pw - .015, .045, hh, .035); q.box(s, y + hh * .62, pw - .015, w, .04, .035);
    q = B.g('planksD', m); q.col = [.9, .82, .72]; q.box(s, y - t - .035, .14, w + .34, .07, .24); pillow(B.g('snow', m), s, y - t, .165, w + .30, .19, .085, { nx: 5, nz: 3, seed: s * 9 + y });
    if (shutters) { q = B.g('paint', m); for (const sd of [-1, 1]) { const cx = s + sd * (w / 2 + t + w * .27); q.col = shut; q.box(cx, y + hh / 2, .035 + .02, w * .5, hh + .08, .045); q.col = shut.map(v => v * .62); q.box(cx, y + hh * .26, .085, w * .40, .07, .02); q.box(cx, y + hh * .76, .085, w * .40, .07, .02); } }
    h.frames.push([wall, s, y, w, hh]);
    if (litv > .3) { const c = B.world(s, y + hh * .5, .35, m), dir = V3(0, 0, 1).transformDirection(m).transformDirection(B.M); const lo = c.y - h.y < 7; if (lo) h.windows.push([c, dir, litv * w * hh]); }
  };
  const dms = 1.02; const dress = (wall, f, y, door) => { const L = wLen[wall]; const sp = inn ? 2.15 : 2.35, n = Math.floor((L - 1.3) / sp); for (let i = 0; i < n; i++) { const s = (i - (n - 1) / 2) * ((L - 1.2) / n); if (door !== null && Math.abs(s - door) < 1.35) continue; if (R() < .06) continue; win(wall, s, y, inn ? 1.0 : .92, inn ? 1.42 : 1.12, { shutters: (L - 1.2) / n > 1.95 && !hut }); } };
  const doorS = h.side ? (inn ? 0 : R.range(-.8, .8)) : R.pick([-1, 1]) * W * .16;
  if (!barn) for (let f = 0; f < h.floors; f++) { const y = f * fh + (f === 0 ? .95 : .85); for (const w of ['front', 'right', 'left', 'back']) dress(w, f, y, f === 0 && w === main ? doorS : null); }
  if (!barn && ridge - H > 2.3) { win('front', 0, H + .35, .85, .95, { shutters: !inn }); win('back', 0, H + .35, .85, .95, { shutters: false }); }
  if (barn) { const m = wallM[main]; g = B.g('planksV', m); g.col = [.5, .38, .3]; for (const s of [-1, 1]) g.box(s * .95, 1.35, .10, 1.82, 2.9, .09, { grain: 'y' }); g = B.g('planksD', m); g.col = [.55, .48, .42]; for (const s of [-1, 1]) { g.box(s * .95, .5, .17, 1.7, .16, .06); g.box(s * .95, 2.3, .17, 1.7, .16, .06); } win('front', 0, H + .2, .8, .8, { shutters: false, lit: .5 }); }

  // --- door
  const mD = wallM[main]; h.door = B.world(doorS, .1, 1.2, mD);
  if (!barn) {
    const dw = inn ? 1.7 : 1.05, dh = 2.1; g = B.g('planksV', mD); g.col = inn ? [.42, .22, .12] : shut.map(v => Math.min(1, v * 3.4 + .06)); g.box(doorS, dh / 2 + .05, .09, dw, dh, .08, { grain: 'y' });
    g = B.g('planksD', mD); g.col = [.85, .75, .65]; g.box(doorS - dw / 2 - .08, dh / 2, .10, .16, dh + .1, .2); g.box(doorS + dw / 2 + .08, dh / 2, .10, .16, dh + .1, .2); g.box(doorS, dh + .12, .10, dw + .34, .18, .22);
    g = B.g('stone', mD); g.box(doorS, -.55, .75, dw + 1.1, 1.3, 1.4, { grain: 'x' }); pillow(B.g('snow', mD), doorS - dw / 2 - .32, .1, .8, .42, 1.2, .16); pillow(B.g('snow', mD), doorS + dw / 2 + .32, .1, .8, .42, 1.2, .14);
    // canopy
    const mc = mD.clone().multiply(TR(doorS, dh + .62, .72, .30, 0, 0)); g = B.g('planksD', mc); g.col = [.8, .7, .6]; g.box(0, 0, 0, dw + 1.0, .09, 1.5); pillow(B.g('snow', mc), 0, .04, .03, dw + 1.08, 1.6, .26, { nx: 10, nz: 7, seed: h.seed }); for (const s of [-1, 1]) { const mb = mD.clone().multiply(TR(doorS + s * (dw / 2 + .35), dh + .08, .5, .85, 0, 0)); g = B.g('planksD', mb); g.box(0, 0, 0, .10, .10, 1.15); }
    // wreath: a ring of fir with a red bow
    { const gt = new THREE.TorusGeometry(.21, .065, 7, 22), wq = B.g('fir', mD); wq.col = [.10, .17, .08]; wq.add(gt, MT(doorS, 1.55, .17)); const rb = B.g('paint', mD); rb.col = [.55, .02, .02]; rb.add(new THREE.SphereGeometry(.05, 8, 6), MT(doorS, 1.35, .24, 0, [1.8, .9, .8])); for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283; B.bulb(B.world(doorS + Math.cos(a) * .21, 1.55 + Math.sin(a) * .21, .25, mD), WARM, idx, .028); } }
    // wall lantern
    const lx = doorS + (doorS > 0 ? -1 : 1) * (dw / 2 + .42), lp = B.world(lx, 2.0, .32, mD); lantern(B, mD.clone().multiply(MT(lx, 1.86, .30)), .62); g = B.g('iron', mD); g.box(lx, 2.24, .15, .03, .03, .32); B.glow(lp, [.9, .46, .15], 1.9); B.lf.add(lp.x, lp.y, lp.z, 6.5, 3.6, 1.35, 10, { size: .1, dir: null }); h.lampPos = lp;
  } else { const lp = B.world(0, 3.15, .45, mD); lantern(B, mD.clone().multiply(MT(0, 3.0, .4)), .62); B.glow(lp, [.9, .46, .15], 1.9); B.lf.add(lp.x, lp.y, lp.z, 7, 3.8, 1.4, 11); }

  // --- balcony
  const balc = (wall, y) => {
    const m = wallM[wall], L = wLen[wall] - .2, dpt = 1.0; g = B.g('planksD', m); g.col = [.75, .66, .58]; g.box(0, y, dpt / 2, L, .12, dpt); for (let x = -L / 2 + .2; x <= L / 2 - .1; x += (L - .4) / Math.max(2, Math.round(L / 2.4))) { g.box(x, y - .16, dpt / 2, .14, .2, dpt + .1); g.box(x, y + .55, dpt - .05, .10, 1.05, .10); }
    g.col = [.92, .80, .68]; g.box(0, y + 1.02, dpt - .05, L + .1, .09, .15); g.box(0, y + .18, dpt - .05, L, .07, .06);
    const bw = .155, nb = Math.floor(L / bw); g = B.g('planksV', m); for (let i = 0; i < nb; i++) { const x = -L / 2 + (i + .5) * L / nb; const v = R.range(.85, 1.1); g.col = [.78 * v, .60 * v, .46 * v]; g.box(x, y + .58, dpt - .05, bw * .62, .82, .028, { grain: 'y' }); if (i % 1 === 0) g.box(x, y + .60, dpt - .05, bw * .95, .15, .027, { grain: 'y' }); }
    pillow(B.g('snow', m), 0, y + 1.06, dpt - .05, L + .14, .20, .13, { nx: 30, nz: 4, seed: h.seed }); for (const s of [-1, 1]) { g = B.g('planksD', m); g.box(s * L / 2, y + 1.02, dpt / 2, .08, .08, dpt); g.box(s * L / 2, y + .6, dpt / 2, .05, .75, dpt - .1); }
    lightString(B, B.world(-L / 2, y + 1.0, dpt + .06, m), B.world(L / 2, y + 1.0, dpt + .06, m), .0, idx, { step: .30 });
  };
  if (inn) { balc('right', fh); balc('right', fh * 2); } else if (h.floors > 1 && !barn) balc(h.side ? 'right' : 'front', fh * (h.floors - 1));
  // --- Christmas lights: every house has its own taste, and all of it hangs from this house's switch
  const Q = rng(h.seed * 57 + 3), pal = PALETTES[inn ? 0 : Q() * PALETTES.length | 0], many = pal.length > 1, C = pal.map(c => c.slice()), big = many ? .15 : .095, st = many ? .42 : .30;
  const run = (a, b, o = {}) => lightString(B, B.world(...a), B.world(...b), 0, idx, { step: st, cols: C, s: big, ...o });
  const zf = z1 + .08, zb = z0 - .08, ex = eaveX + .05, gable = z => { run([-eaveX, eaveY - .02, z], [0, ridge - .02, z]); run([0, ridge - .02, z], [eaveX, eaveY - .02, z]); };
  gable(zf); gable(zb); for (const s of [-1, 1]) run([s * ex, eaveY, z0 + .1], [s * ex, eaveY, z1 - .1]);
  // icicle lights: short uneven drops under the edge that faces the street
  const drops = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.round(L / .24), w = many ? [1, .72, .42] : C[0]; for (let i = 1; i < n; i++) { const t = i / n, k = [2, 4, 3, 5, 2, 3, 5, 3][(i + h.seed) % 8]; for (let j = 1; j <= k; j++) B.bulb(B.world(lerp(a[0], b[0], t), lerp(a[1], b[1], t) - .08 - j * .15, lerp(a[2], b[2], t)), w, idx, .036); } };
  if (inn || Q() < .62) { if (h.side || inn) drops([ex, eaveY, z0 + .1], [ex, eaveY, z1 - .1]); if (!h.side) { drops([-eaveX, eaveY, zf], [0, ridge, zf]); drops([0, ridge, zf], [eaveX, eaveY, zf]); } }
  if (inn || Q() < .8) { const y = ridge + rt / n[1] + th * 1.12 + .12; run([0, y, z0 + .4], [0, y, z1 - .4], { step: .40 }); }
  // strings laid along the lip of the roof snow, so the outline also shows from the hill and the lookout
  if (inn || Q() < .7) { const x = eaveX + .24 + th * .34, y = eaveY + rt / n[1] + th * .52; for (const s of [-1, 1]) run([s * x, y, z0 + .25], [s * x, y, z1 - .25], { step: st * 1.15 }); }
  if (!barn) {
    // lit fir garland round the door
    const dw = (inn ? 1.7 : 1.05) / 2 + .20, dh = 2.42, gp = [[-dw, .15], [-dw, dh - .25], [-dw * .7, dh], [dw * .7, dh], [dw, dh - .25], [dw, .15]].map(([x, y]) => V3(doorS + x, y, .27)), path = new THREE.CatmullRomCurve3(gp, false, 'catmullrom', .1), fq = B.g('fir', mD), n = 74;
    for (let i = 0; i <= n; i++) { const p = path.getPointAt(i / n), v = Q.range(.7, 1.3); fq.col = [.09 * v, .16 * v, .075 * v]; fq.add(new THREE.ConeGeometry(.085, .20, 5), TR(p.x, p.y, p.z, Q() * 6.28, Q() * 6.28, Q() * 6.28)); if (i % 2 === 0) B.bulb(B.world(p.x + Q.range(-.05, .05), p.y + Q.range(-.04, .04), p.z + .10, mD), C[(i / 2) % C.length], idx, .040); }
    // strings round the street-side windows
    if (inn || Q() < .55) for (const [wall, x, y, w, hh] of h.frames) if (wall === main && y < fh * 2.6) { const X = w / 2 + .10, P = [[-X, -.08], [X, -.08], [X, hh + .12], [-X, hh + .12]], m = wallM[wall]; for (let e = 0; e < 4; e++) { const p = P[e], q = P[(e + 1) % 4], c = Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / .19); for (let i = 0; i < c; i++) B.bulb(B.world(x + lerp(p[0], q[0], i / c), y + lerp(p[1], q[1], i / c), .20, m), C[(i + e) % C.length], idx, .036); } }
  }
  // a star of lights in the gable
  if (!h.side && ridge - H > 1.9 && Q() < .5) { const cy = ridge - .62, z = zf + .03, r1 = .52, r2 = .21, P = Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5 + Math.PI / 2, r = i % 2 ? r2 : r1; return [Math.cos(a) * r, cy + Math.sin(a) * r]; }); for (let i = 0; i < 10; i++) { const p = P[i], q = P[(i + 1) % 10]; for (let k = 0; k < 4; k++) B.bulb(B.world(lerp(p[0], q[0], k / 4), lerp(p[1], q[1], k / 4), z), [1, .74, .34], idx, .042); } }
  h.pal = C;

  // --- chimney
  const chims = inn ? [-.32, .3] : [R.pick([-1, 1]) * R.range(.12, .28)];
  for (const k of chims) { const cx = W * (inn ? .16 : k), cz = inn ? D * k : R.range(-.28, .1) * D, top = ridge + .95; g = B.g(R() < .5 && !inn ? 'stone' : 'plaster'); g.col = [.86, .80, .74]; g.box(cx, (H + top) / 2, cz, .78, top - H, .78); g = B.g('stone'); g.box(cx, top + .04, cz, .96, .12, .96); g.box(cx, top + .3, cz, .5, .34, .5); g.box(cx, top + .5, cz, 1.0, .07, 1.0); pillow(B.g('snow'), cx, top + .53, cz, 1.08, 1.08, .30, { nx: 7, nz: 7, seed: h.seed }); if (!h.chim) h.chim = occ.chim = B.world(cx, top + .55, cz); if (!barn && R() < .85) B.smoke.push(B.world(cx, top + .5, cz)); }

  // --- firewood stack under the eave
  if (!inn && R() < .75) { const wl = h.side ? 'left' : R.pick(['right', 'left']), m = wallM[wl], L = Math.min(3.8, wLen[wl] * .4), s0 = -wLen[wl] / 2 + .5; for (let r = 0; r < 8; r++) for (let x = 0; x < L; x += .19) { const rr = R.range(.075, .10), cx = s0 + x + (r % 2) * .095, cy = .08 + r * .165; const q = B.g('bark', m); q.col = [.8, .7, .62]; const cg = new THREE.CylinderGeometry(rr, rr, .5, 6, 1, true); cg.rotateX(Math.PI / 2); q.add(cg, MT(cx, cy, .36)); const e = B.g('paint', m); const v = R.range(.7, 1.1); e.col = [.46 * v, .31 * v, .17 * v]; const c2 = new THREE.CircleGeometry(rr, 6); e.add(c2, MT(cx, cy, .61)); } pillow(B.g('snow', m), s0 + L / 2, 1.36, .38, L + .3, .62, .24, { nx: 12, nz: 4, seed: h.seed }); }
  if (inn) { // sign and flood of light over the arcade
    const m = wallM.right; g = B.g('planksD', m); g.col = [.4, .3, .22]; g.box(0, fh - .30, .16, 5.6, .62, .10); h.sign = { m: B.M.clone().multiply(m).multiply(MT(0, fh - .30, .22)), w: 5.4, h: .56, text: 'Gasthof zum Stern' };
  }
}

export function lantern(B, m, s = 1) {
  const g = B.g('iron', m), q = B.g('lampglass', m); const b = .13 * s, t = .20 * s, hh = .42 * s; for (const [a, c] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) { const P = [a * b, 0, c * b], Q = [a * t, hh, c * t]; const cx = (P[0] + Q[0]) / 2, cz = (P[2] + Q[2]) / 2; g.add(new THREE.BoxGeometry(.028 * s, hh * 1.03, .028 * s), TR(cx, hh / 2, cz, c * .165, 0, -a * .165)); }
  g.box(0, -.02 * s, 0, .32 * s, .04 * s, .32 * s); const cone = new THREE.ConeGeometry(.36 * s, .20 * s, 4); cone.rotateY(Math.PI / 4); g.add(cone, MT(0, hh + .10 * s, 0)); g.box(0, hh + .23 * s, 0, .05 * s, .10 * s, .05 * s);
  const f = (i) => { const a = [[-b, b], [b, b], [b, -b], [-b, -b]], c = [[-t, t], [t, t], [t, -t], [-t, -t]], j = (i + 1) % 4; q.quad([a[i][0], 0, a[i][1]], [a[j][0], 0, a[j][1]], [c[j][0], hh, c[j][1]], [c[i][0], hh, c[i][1]], [[-.5, 0], [.5, 0], [.5, 1], [-.5, 1]]); }; for (let i = 0; i < 4; i++) f(i);
  pillow(B.g('snow', m), 0, hh + .012 * s, 0, .515 * s, .515 * s, .27 * s, { nx: 6, nz: 6, seed: m.elements[12] });
}

export function streetLamp(B, l) {
  B.at(MT(l.x, l.y, l.z, l.rot)); const g = B.g('iron'), H = 3.5; const cyl = (r0, r1, y0, y1, n = 14) => { const c = new THREE.CylinderGeometry(r1, r0, y1 - y0, n); g.add(c, MT(0, (y0 + y1) / 2, 0)); };
  cyl(.13, .13, -.5, .30); cyl(.13, .075, .30, .50); cyl(.055, .045, .5, H); cyl(.075, .075, 1.35, 1.42); cyl(.08, .08, H - .12, H - .05); g.box(0, H - .32, 0, .62, .03, .03); lantern(B, MT(0, H, 0), 1.25);
  pillow(B.g('snow'), 0, -.05, 0, .8, .8, .32, { nx: 7, nz: 7, seed: l.x }); const p = B.world(0, H + .26, 0); l.py = p.y; B.glow(p, [1.0, .50, .16], 3.6); l.light = B.lf.add(p.x, p.y, p.z, 52, 31.5, 14, 25, { size: .22 });
  // garland spiral on the lamps around the square
  if (l.sq) for (let i = 0; i < 26; i++) { const a = i * .9, y = .6 + i * .105; B.bulb(B.world(Math.cos(a) * .09, y, Math.sin(a) * .09), WARM, 95, .032); }
}

export function buildChurch(B, C) {
  const rot = .55; const M = MT(C.x, C.y, C.z, rot); B.at(M); const tint = [1, .95, .87]; const W = 9, D = 17, H = 6.2, pitch = .92, ridge = H + Math.tan(pitch) * W / 2;
  B.occ.push({ x: C.x, z: C.z, w: W, d: D, rot, top: C.y + H, ridge: C.y + ridge, tan: Math.tan(pitch) }); let g = B.g('plaster'); g.col = tint; g.box(0, (H - 3) / 2, 0, W, H + 3, D, { grain: 'x', skip: 'td' }); g.tri([-W / 2, H, D / 2], [W / 2, H, D / 2], [0, ridge, D / 2], [[0, 0], [W, 0], [W / 2, 6]]); g.tri([W / 2, H, -D / 2], [-W / 2, H, -D / 2], [0, ridge, -D / 2], [[0, 0], [W, 0], [W / 2, 6]]);
  g = B.g('stone'); g.box(0, -1, 0, W + .3, 3.4, D + .3, { grain: 'x', skip: 'd' }); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const z = -D / 2 + 2.2 + i * 4.2; g.box(s * (W / 2 + .35), 1.6, z, .7, 5.6, .8, { grain: 'y' }); const m = TR(s * (W / 2 + .35), 4.5, z, 0, 0, -s * .6); pillow(B.g('snow', m), 0, 0, 0, 1.0, .95, .22, { nx: 5, nz: 5, seed: i }); }
  const ex = W / 2 + .45, ey = H - Math.tan(pitch) * .45; g = B.g('planksD'); g.col = [.6, .52, .46]; const LL = Math.hypot(ex, ridge - ey); for (const s of [-1, 1]) { const m = new THREE.Matrix4().makeRotationZ(-s * pitch); B.g('planksD', MT(s * ex / 2, (ridge + ey) / 2 + .06, 0).multiply(m)).box(0, 0, 0, LL + .1, .14, D + .9); } roofSnow(B.g('snow'), ex, ey + .2, ridge + .22, -D / 2 - .5, D / 2 + .5, .36, 91);
  // tall windows
  const tall = (m, s, y, w, h2, li) => { let q = B.g('glass', m); q.col = [.31 + li * .001, li, 90]; const n = 8, pts = [[s - w / 2, y], [s + w / 2, y], [s + w / 2, y + h2]]; for (let i = 1; i < n; i++) { const a = i / n * Math.PI; pts.push([s + Math.cos(a) * w / 2, y + h2 + Math.sin(a) * w / 2]); } pts.push([s - w / 2, y + h2]); const k = pts.map(p => q.vert(p[0], p[1], .07, 0, 0, 1, (p[0] - s) / w * .5, .62 + .2 * (p[1] - y) / (h2 + w / 2))); for (let i = 1; i < k.length - 1; i++) q.i.push(k[0], k[i], k[i + 1]); q = B.g('stone', m); q.col = [1.1, 1.05, 1]; const fr = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); q.setMatrix(B.M.clone().multiply(m).multiply(TR((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, .08, 0, 0, Math.atan2(b[1] - a[1], b[0] - a[0])))); q.box(0, 0, 0, L + .12, .16, .22); }; pts.forEach((p, i) => fr(p, pts[(i + 1) % pts.length])); const pq = B.g('iron', m); pq.box(s, y + (h2 + w / 2) / 2, .085, .04, h2 + w / 2, .03); for (let yy = y + .45; yy < y + h2; yy += .5) pq.box(s, yy, .085, w, .025, .03); const c = B.world(s, y + h2 * .5, .5, m), d = V3(0, 0, 1).transformDirection(m).transformDirection(B.M); B.lf.add(c.x, c.y, c.z, 14 * li, 7.4 * li, 2.6 * li, 15, { size: .5, dir: [d.x, d.y, d.z] }); };
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) tall(MT(s * W / 2, 0, 0, s * Math.PI / 2), -D / 2 + 4.3 + i * 4.2 - (0) + (s < 0 ? 0 : 0), 1.7, 1.15, 2.4, 1.05); tall(MT(0, 0, -D / 2, Math.PI), 0, 2.2, 1.6, 3.2, 1.1);
  // tower
  const tw = 5.2, th = 17.5, tz = D / 2 + tw / 2 - .4; const mt = MT(0, 0, tz); B.at(M.clone().multiply(mt)); const tc = B.world(0, 0, 0); B.occ.push({ x: tc.x, z: tc.z, w: tw, d: tw, rot, top: C.y + th });
  g = B.g('plaster'); g.col = tint; g.box(0, (th - 3) / 2, 0, tw, th + 3, tw, { grain: 'x', skip: 'd' }); g = B.g('stone'); g.box(0, -1, 0, tw + .35, 4, tw + .35, { grain: 'x', skip: 'd' }); for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let y = 1; y < th - .3; y += .62) g.box(sx * tw / 2, y + .28, sz * tw / 2, (Math.round(y / .62) % 2 ? .62 : .42), .56, (Math.round(y / .62) % 2 ? .42 : .62), { grain: 'x' });
  g.box(0, 11.2, 0, tw + .3, .22, tw + .3); g.box(0, th - .1, 0, tw + .6, .34, tw + .6); pillow(B.g('snow'), 0, th + .06, 0, tw + .66, tw + .66, .16, { nx: 10, nz: 10 });
  C.clocks = []; for (let k = 0; k < 4; k++) { const m = MT(0, 0, 0, k * Math.PI / 2).multiply(MT(0, 0, tw / 2)); // belfry louvres
    let q = B.g('planksD', m); for (const s of [-1, 1]) { q.col = [.05, .04, .035]; q.box(s * .85, 15.2, .04, 1.1, 2.1, .06); q.col = [.65, .56, .5]; for (let y = 14.3; y < 16.2; y += .24) q.box(s * .85, y, .10, 1.1, .05, .12); } const st = B.g('stone', m); for (const s of [-1, 1]) { st.box(s * .85, 16.38, .08, 1.45, .22, .2); st.box(s * .85, 14.02, .10, 1.45, .16, .26); pillow(B.g('snow', m), s * .85, 14.1, .12, 1.45, .22, .10, { nx: 5, nz: 3 }); }
    C.clocks.push(B.M.clone().multiply(m).multiply(MT(0, 12.55, .10))); }
  // slender broach spire, snow clinging in patches
  { const n = 8, y0 = th + .1, hS = 14.5; const rows = [[0, tw / 2 + .32], [.10, tw / 2 - .25], [.22, tw / 2 - .95], [1, .04]]; const gg = B.g('spire'); for (let r = 0; r < rows.length - 1; r++) for (let i = 0; i < n; i++) { const a = (i + .5) / n * 6.2832, b = (i + 1.5) / n * 6.2832, k = r === 0 ? 1.08 : 1.04; const [t0, r0] = rows[r], [t1, r1] = rows[r + 1]; gg.quad([Math.cos(b) * r0 * k, y0 + t0 * hS, Math.sin(b) * r0 * k], [Math.cos(a) * r0 * k, y0 + t0 * hS, Math.sin(a) * r0 * k], [Math.cos(a) * r1 * k, y0 + t1 * hS, Math.sin(a) * r1 * k], [Math.cos(b) * r1 * k, y0 + t1 * hS, Math.sin(b) * r1 * k]); } const gi = B.g('gold'); gi.add(new THREE.SphereGeometry(.2, 12, 8), MT(0, y0 + hS + .1, 0)); gi.box(0, y0 + hS + .9, 0, .07, 1.5, .07); gi.box(0, y0 + hS + 1.15, 0, .7, .07, .07); }
  // portal
  const mp = MT(0, 0, tw / 2); g = B.g('planksV', mp); g.col = [.36, .2, .12]; g.box(0, 1.45, .1, 1.7, 2.7, .1, { grain: 'y' }); g = B.g('stone', mp); g.box(-1.05, 1.4, .15, .4, 3.0, .4, { grain: 'y' }); g.box(1.05, 1.4, .15, .4, 3.0, .4, { grain: 'y' }); g.box(0, 3.0, .15, 2.5, .4, .4); g.box(0, -.5, 1.0, 3.6, 1.2, 2.0); for (const s of [-1, 1]) { lantern(B, mp.clone().multiply(MT(s * 1.6, 2.0, .4)), .8); const p = B.world(s * 1.6, 2.2, .45, mp); B.glow(p, [.9, .46, .15], 2.2); B.lf.add(p.x, p.y, p.z, 9, 4.8, 1.8, 13); }
  C.tower = B.world(0, 0, 0); C.M = M;
}
