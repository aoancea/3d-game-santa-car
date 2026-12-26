// Art-directed plan of the village: roads, river, square, buildings, lamps. Pure data + placement logic.
import { rng, fbm, vnoise, smooth, clamp, lerp, AREA } from './core.js';

export const LAKE = { x: 0, z: 430, rx: 520, rz: 322 };
export const WATER_Y = 0;

// signed distance-ish to the shoreline, positive on land
export function shoreT(x, z) {
  const qx = (x - LAKE.x) / LAKE.rx, qz = (z - LAKE.z) / LAKE.rz, r = Math.hypot(qx, qz);
  const a = Math.atan2(qz, qx);
  return (r - 1) * LAKE.rz * (1 + .25 * Math.min(1, qx * qx)) + (6 * Math.sin(a * 23) + 3.5 * Math.sin(a * 51 + 1)) * smooth(330, 210, Math.abs(x)) * smooth(330, 200, z) + 14 * (vnoise(x * .011 + 40, z * .011) - .5);
}

// Natural ground, defined everywhere (also used by the far mountains).
export function baseH(x, z) {
  const t = shoreT(x, z);
  if (t < -1.6) return Math.max(-14, (t + 1.6) * .16 - .02 * t * t * .1) - .62;
  let h = -.62 + .62 * smooth(-1.6, .1, t) + .42 * smooth(-.25, 1.3, t) + 1.1 * smooth(.6, 8, t) + Math.max(0, Math.min(t, 215 + (t - 215) * .15)) * .078;
  h += (fbm(x * .018, z * .018, 3) - .5) * 5.5 * smooth(12, 70, t);
  h += (vnoise(x * .11, z * .11) - .5) * .5 * smooth(5, 30, t);
  // village bench ends, forest slopes begin
  const north = smooth(-60, -220, z);
  const up = Math.max(0, t - 215);
  const ang = Math.atan2(x + 60, -(z + 40)); // 0 = north
  const notch = Math.exp(-((ang + .22) ** 2) / .10) * north;
  const side = Math.max(0, Math.abs(x + 10) - 185);
  h += lerp(118, 62, notch) * (1 - Math.exp(-up / 340)) + 46 * (1 - Math.exp(-side / 230)) * smooth(0, 60, t);
  const far = smooth(420, 1700, t);
  if (far > 0) {
    // warped ridged noise: big massifs first, finer ribs only where the ground is already high
    const wx = (vnoise(x * .0021, z * .0021) - .5) * 260, wz = (vnoise(x * .0021 + 31, z * .0021 + 9) - .5) * 260;
    let R = 0, a = 1, fx = (x + wx) * .00078 + 3.1, fz = (z + wz) * .00078 + 7.7, w = 1;
    for (let k = 0; k < 7; k++) { let n = 1 - Math.abs(2 * vnoise(fx, fz) - 1); n = n * n * (k < 3 ? 1 : .8); R += a * n * w; w = clamp(w * (.45 + .75 * n)); a *= .46; const q = fx * 1.75 - fz * 1.15; fz = fx * 1.15 + fz * 1.75 + 3; fx = q + 9; }
    h += far * (R * 268 * lerp(1, .5, notch) - 22);
    // the hero peak: a four-sided horn with hollowed faces, standing in the notch
    const px = x + 430, pz = z + 2050, ca = Math.cos(.62), sa = Math.sin(.62), wob = fbm(x * .0052 + 4, z * .0052, 5) - .5;
    const ux = px * ca - pz * sa + wob * 150, uz = px * sa + pz * ca - wob * 110;
    const dd = Math.pow(Math.pow(Math.abs(ux) * 1.05, 1.22) + Math.pow(Math.abs(uz) * .92, 1.22), 1 / 1.22);
    const rib = Math.abs(vnoise(x * .021, z * .021) - .5) * 60 * smooth(40, 260, dd);
    // broken ridgelines, a shoulder on one side, a slightly bent summit
    const rg = 1 - Math.abs(2 * vnoise(x * .0085 + 5, z * .0085 + 2) - 1), rg2 = 1 - Math.abs(2 * vnoise(x * .023, z * .023 + 8) - 1), md = smooth(20, 150, dd);
    const sd = Math.hypot(px - 205, pz - 60);
    const H0 = Math.max(1010 * Math.exp(-Math.hypot(dd, 50) / 440), 560 * Math.exp(-Math.hypot(sd, 60) / 330)), hk = smooth(120, 520, H0);
    const H = H0 + 40 + hk * (md * (wob * 210 + (rg - .5) * 130 + (rg2 - .5) * 50) - rib);
    if (H > h) h = lerp(h, H, smooth(0, 90, H - h));
  }
  return h;
}

// how thickly wooded a slope is (0..1); shared by the far trees and the ground tint under them
export function forestDen(x, z, y, sl) {
  const nn = fbm(x * .0052 + 3, z * .0052, 3), gap = vnoise(x * .021 + 9, z * .021);
  return smooth(.39, .50, nn) * (1 - smooth(120, 215, y + (nn - .5) * 170)) * (1 - .8 * smooth(4.5, 7, sl)) * (.35 + .65 * smooth(.22, .42, gap));
}

export const ROADS = [
  { w: 3.0, pts: [[-222, 74], [-190, 86], [-140, 82], [-90, 86], [-40, 88], [10, 86], [60, 82], [110, 76], [160, 62], [206, 50]] },
  { w: 3.1, pts: [[-40, 88], [-37, 60], [-27, 30], [-20, 8], [-15, -14], [-12, -38], [-4, -65], [12, -92], [45, -112], [84, -110], [118, -88], [134, -55], [133, -20], [146, 20], [160, 62]] },
  { w: 2.8, pts: [[-15, -2], [12, -2], [42, 4], [74, 5], [106, -4], [133, -20]] },
  { w: 2.8, pts: [[-16, -2], [-50, -8], [-84, -4], [-114, 20], [-130, 52], [-140, 82]] },
  { w: 2.5, pts: [[-84, -4], [-98, -40], [-86, -74], [-52, -92], [-22, -86], [-4, -65]] },
  { w: 2.6, pts: [[45, -112], [22, -132], [-20, -140], [-70, -134], [-112, -140], [-128, -158], [-112, -178], [-70, -178], [-20, -184], [20, -196], [38, -214], [26, -232]] },
];
export const RIVER = { w: 4.2, pts: [[128, -330], [120, -250], [104, -180], [100, -130], [90, -80], [78, -30], [73, 5], [70, 45], [64, 82], [60, 116], [58, 150]] };
export const SQUARE = { x: -15, z: -2, r: 19 };
export const CHURCH = { x: -58, z: -52 };
export const VIEW = { x: 26, z: -234 };

function catmull(pts, step = 1) {
  const out = []; const P = i => pts[clamp(i, 0, pts.length - 1)];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2), L = Math.hypot(c[0] - b[0], c[1] - b[1]), n = Math.max(2, Math.ceil(L / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t, f = j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push([...pts[pts.length - 1]]); return out;
}

export function buildLayout() {
  const L = { roads: [], houses: [], lamps: [], bridges: [] };
  const smoothArr = (h, r, it = 3) => { for (let k = 0; k < it; k++) { const s = h.slice(); for (let i = 0; i < h.length; i++) { let q = 0, n = 0; for (let j = -r; j <= r; j++) { const e = s[clamp(i + j, 0, s.length - 1)]; q += e; n++; } h[i] = q / n; } } return h; };
  for (const R of ROADS) {
    const c = catmull(R.pts), h = c.map(([x, z]) => Math.max(1.7, baseH(x, z))); smoothArr(h, 12);
    L.roads.push({ w: R.w, c, h });
  }
  // agree on junction heights: pull each road end toward the road it meets
  for (const [k, r] of L.roads.entries()) for (const end of [0, r.c.length - 1]) {
    const [x, z] = r.c[end]; let best = 1e9, bh = 0;
    for (const [m, o] of L.roads.entries()) if (m !== k) for (let i = 0; i < o.c.length; i++) { const d = Math.hypot(o.c[i][0] - x, o.c[i][1] - z); if (d < best) { best = d; bh = o.h[i]; } }
    if (best < 4) { const dh = bh - r.h[end]; for (let i = 0; i < r.c.length; i++) { const s = Math.abs(i - end); r.h[i] += dh * smooth(34, 2, s); } }
  }
  const rc = catmull(RIVER.pts), rh = rc.map(([x, z]) => baseH(x, z) - 1.7); smoothArr(rh, 10);
  for (let i = 1; i < rh.length; i++) rh[i] = Math.max(WATER_Y, Math.min(rh[i], rh[i - 1] - .004)); // flows downhill into the lake
  L.river = { w: RIVER.w, c: rc, h: rh };

  // bridges where roads cross the river
  for (const r of L.roads) {
    let bi = -1, bd = 1e9;
    for (let i = 0; i < r.c.length; i++) for (let j = 0; j < rc.length; j += 2) { const d = Math.hypot(r.c[i][0] - rc[j][0], r.c[i][1] - rc[j][1]); if (d < bd) { bd = d; bi = i; var bj = j; } }
    if (bd < 2) {
      const a = r.c[Math.max(0, bi - 3)], b = r.c[Math.min(r.c.length - 1, bi + 3)];
      const y = Math.max(r.h[bi], rh[bj] + 2.3); for (let i = 0; i < r.c.length; i++) { const s = Math.abs(i - bi); r.h[i] = lerp(r.h[i], y, smooth(40, 8, s)); }
      L.bridges.push({ x: r.c[bi][0], z: r.c[bi][1], y, a: Math.atan2(b[0] - a[0], b[1] - a[1]), w: r.w, water: rh[bj] });
    }
  }

  // fast lookups on a coarse bucket grid
  const cell = 8, map = new Map(); const key = (i, j) => i * 4096 + j;
  const put = (x, z, o) => { const k = key(Math.floor(x / cell), Math.floor(z / cell)); (map.get(k) || map.set(k, []).get(k)).push(o); };
  L.roads.forEach((r, ri) => r.c.forEach(([x, z], i) => put(x, z, { x, z, h: r.h[i], w: r.w, ri, i })));
  rc.forEach(([x, z], i) => put(x, z, { x, z, h: rh[i], w: RIVER.w, ri: -1, i }));
  L.near = (x, z, R, cb) => { const a = Math.floor((x - R) / cell), b = Math.floor((x + R) / cell), c = Math.floor((z - R) / cell), d = Math.floor((z + R) / cell); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const l = map.get(key(i, j)); if (l) for (const o of l) cb(o); } };
  L.roadDist = (x, z, R = 24) => { let d = 1e3, hit = null; L.near(x, z, R, o => { if (o.ri < 0) return; const q = Math.hypot(o.x - x, o.z - z) - o.w; if (q < d) { d = q; hit = o; } }); return { d, hit }; };
  L.riverDist = (x, z, R = 24) => { let d = 1e3; L.near(x, z, R, o => { if (o.ri >= 0) return; d = Math.min(d, Math.hypot(o.x - x, o.z - z) - o.w); }); return d; };

  // ---- buildings -------------------------------------------------------
  const R = rng(77);
  const taken = [];
  const free = (x, z, r) => taken.every(t => Math.hypot(t.x - x, t.z - z) > t.r + r);
  const place = h => { taken.push({ x: h.x, z: h.z, r: Math.hypot(h.w, h.d) / 2 * .92 }); L.houses.push(h); return h; };
  taken.push({ x: SQUARE.x, z: SQUARE.z, r: SQUARE.r - 1 });
  taken.push({ x: CHURCH.x, z: CHURCH.z, r: 19 });
  // hand-placed anchors around the square; rot = direction the front gable faces
  const S = SQUARE;
  place({ type: 'inn', x: S.x - 24.5, z: S.z - 23.5, w: 21, d: 12, floors: 3, rot: .80, side: true, seed: 1, name: 'Gasthof zum Stern', wall: 'plaster', tint: [1, .86, .68] });
  place({ type: 'chalet', x: S.x - 26, z: S.z + 16, w: 10.5, d: 12, floors: 3, rot: 2.2, seed: 2, name: 'Bakery', wall: 'plaster', tint: [1, .93, .84] });
  place({ type: 'chalet', x: S.x + 25, z: S.z + 17, w: 11, d: 12, floors: 2, rot: -2.35, seed: 3, name: 'Clockmaker', wall: 'stone' });
  place({ type: 'chalet', x: S.x + 29, z: S.z - 17, w: 11, d: 13, floors: 3, rot: -.95, seed: 4, name: 'Schoolhouse', wall: 'plaster', tint: [.95, .82, .74] });
  place({ type: 'hut', x: 10, z: -243, w: 11, d: 9, floors: 1, rot: .6, seed: 5, name: 'Lookout hut', wall: 'stone' });
  const names = ['Huber', 'Steiner', 'Gruber', 'Moser', 'Aigner', 'Brandl', 'Egger', 'Fuchs', 'Hofer', 'Kogler', 'Lechner', 'Mayr', 'Pichler', 'Rainer', 'Seidl', 'Thaler', 'Unger', 'Wallner', 'Zauner', 'Auer', 'Bacher', 'Eder', 'Falk', 'Gasser', 'Haas', 'Jäger', 'Kaiser', 'Lang', 'Nagl', 'Ortner', 'Perner', 'Resch', 'Stadler', 'Tanner', 'Vogl', 'Winkler', 'Ziegler', 'Ebner', 'Frank', 'Glas', 'Holzer', 'Kern', 'Leitner', 'Maier', 'Neuner'];
  let ni = 0;
  L.roads.forEach((r, ri) => {
    if (ri === 5) return;
    for (const sd of [1, -1]) {
      let i = 10 + Math.floor(R() * 8);
      while (i < r.c.length - 8) {
        const w = R.range(8.2, 11.2), d = R.range(9, 13), barn = R() < .1;
        const a = r.c[i - 4], b = r.c[i + 4], tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz);
        const nx = -tz / tl * sd, nz = tx / tl * sd, off = r.w + R.range(4.2, 7.5) + d / 2;
        const x = r.c[i][0] + nx * off, z = r.c[i][1] + nz * off, rad = Math.hypot(w, d) / 2 * .92;
        const facing = Math.atan2(-nx, -nz);
        const cl = L.roadDist(x, z, 30).d, rv = L.riverDist(x, z, 30);
        if (ni < 78 && Math.abs(x) < 225 && free(x, z, rad + 1.0) && cl > d / 2 + 2.2 && rv > rad + 3 && shoreT(x, z) > rad + 2.5) {
          place({ type: barn ? 'barn' : 'chalet', x, z, w, d, floors: barn ? 1 : R() < .32 ? 3 : 2, rot: facing + (R() - .5) * .16, seed: 100 + ni * 7, name: names[ni % names.length], wall: R.pick(['plaster', 'plaster', 'stone', 'wood']), tint: R.pick([[1, .95, .88], [1, .9, .76], [.98, .97, .95], [.96, .86, .78]]), side: !barn && R() < .28 });
          ni++; i += Math.floor(w + R.range(8, 17));
        } else i += 4;
      }
    }
  });
  // doors: point on road closest to the front of each house = delivery spot
  for (const h of L.houses) {
    const fx = Math.sin(h.rot), fz = Math.cos(h.rot); h.fx = fx; h.fz = fz;
    const { hit } = L.roadDist(h.x + fx * (h.d / 2 + 5), h.z + fz * (h.d / 2 + 5), 40);
    h.stop = hit ? { x: hit.x, z: hit.z } : { x: h.x + fx * (h.d / 2 + 6), z: h.z + fz * (h.d / 2 + 6) };
  }

  // ---- street lamps ----------------------------------------------------
  const lampFree = (x, z) => L.lamps.every(l => Math.hypot(l.x - x, l.z - z) > 17) && L.houses.every(h => Math.hypot(h.x - x, h.z - z) > Math.min(h.w, h.d) / 2 + 2.2) && L.riverDist(x, z) > 1;
  L.roads.forEach((r, ri) => {
    let sd = ri % 2 ? 1 : -1; const gap = ri === 5 ? 44 : 25;
    for (let i = 8; i < r.c.length - 4; i += gap) {
      const a = r.c[Math.max(0, i - 3)], b = r.c[Math.min(r.c.length - 1, i + 3)], tl = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const nx = -(b[1] - a[1]) / tl * sd, nz = (b[0] - a[0]) / tl * sd, x = r.c[i][0] + nx * (r.w + 1.0), z = r.c[i][1] + nz * (r.w + 1.0);
      if (L.roadDist(x, z).d > .7 && lampFree(x, z) && Math.hypot(x - S.x, z - S.z) > 17) L.lamps.push({ x, z, rot: Math.atan2(-nx, -nz) });
      sd = -sd;
    }
  });
  for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283 + .52; const x = S.x + Math.cos(a) * 15.5, z = S.z + Math.sin(a) * 14.5; if (L.roadDist(x, z).d > .5) L.lamps.push({ x, z, rot: -a, sq: 1 }); }

  // ---- carol singers: one choir by the great tree, one near the start, the rest spread out under the street lamps
  const boxDist = (h, x, z) => { const c = Math.cos(h.rot), q = Math.sin(h.rot), dx = x - h.x, dz = z - h.z; return Math.hypot(Math.max(0, Math.abs(dx * c - dz * q) - h.w / 2), Math.max(0, Math.abs(dx * q + dz * c) - h.d / 2)); };
  const spots = []; L.roads.forEach(r => { for (let i = 8; i < r.c.length - 8; i += 2) for (const sd of [1, -1]) {
    const a = r.c[i - 3], b = r.c[i + 3], tl = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / tl * sd, nz = (b[0] - a[0]) / tl * sd, off = r.w + 2.5, x = r.c[i][0] + nx * off, z = r.c[i][1] + nz * off; const lamp = Math.min(...L.lamps.map(l => Math.hypot(l.x - x, l.z - z)));
    if (lamp < 3.2 || lamp > 7 || L.roadDist(x, z).d < 2.3 || L.riverDist(x, z) < 5 || shoreT(x, z) < 6 || Math.hypot(x - S.x, z - S.z) < 26 || Math.hypot(x - CHURCH.x, z - CHURCH.z) < 15) continue;
    if (L.houses.some(h => boxDist(h, x, z) < 3 || Math.hypot(h.stop.x - x, h.stop.z - z) < 8)) continue; spots.push({ x, z, rot: Math.atan2(-nx, -nz) }); } });
  L.carols = [{ x: S.x + 5.3, z: S.z - 6.2, rot: -.71, big: 1 }]; const near0 = spots.filter(p => p.z > 25 && p.z < 66 && p.x > -48 && p.x < -18).sort((a, b) => b.z - a.z)[0]; if (near0) L.carols.push(near0);
  while (L.carols.length < 8) { let b = null, bd = 42; for (const p of spots) { const d = Math.min(...L.carols.map(c => Math.hypot(c.x - p.x, c.z - p.z))) - Math.max(0, Math.hypot(p.x + 5, p.z) - 120) * .5; if (d > bd) { bd = d; b = p; } } if (!b) break; L.carols.push(b); }
  L.carolDist = (x, z) => Math.min(...L.carols.map(c => Math.hypot(c.x - x, c.z - z)));
  return L;
}
