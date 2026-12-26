// Santa himself, for walking and for the sleigh: a small jointed figure posed in code.
import * as THREE from 'three';
import { Geo, T as MT, TR, lerp, clamp, damp, smooth, vnoise, lit } from './core.js';
import { shell, limb, ball, puffy } from './carolers.js';

const RED = [.50, .022, .022], DKRED = [.30, .014, .014], FUR = [.72, .69, .63], BLACK = [.018, .017, .018], SKIN = [.64, .39, .28], WHITE = [.78, .76, .71], GOLD = [.62, .43, .12], SACK = [.24, .145, .07];

export function buildSanta() {
  const mat = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .84, side: THREE.DoubleSide }), { push: .4, wrap: .4, spec: '* .6', key: 'santa' });
  const glowM = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const part = (parent, x, y, z, fn) => { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); if (fn) { const g = new Geo(), add = (geo, col, m = null) => { g.col = col; g.add(geo, m); }; fn(add, g); const m = new THREE.Mesh(g.build(), mat); m.castShadow = m.receiveShadow = true; o.add(m); } return o; };
  const furRing = (add, n, f, s) => { const m = Math.round(n * 2.6); for (let i = 0; i < m; i++) { const p = f(i / m * 6.2832), a = vnoise(i * 2.7, 3) - .5, b = vnoise(i * 3.1, 9) - .5, k = .80 + .30 * vnoise(i * 1.9, 5); add(puffy, FUR.map(v => v * (.90 + .16 * vnoise(i * 1.7, 3))), TR(p[0] * (1 + a * .05), p[1] + b * s[1] * .9, p[2] * (1 + a * .05), i * 1.3, i * 2.1, 0, s.map(q => q * k))); } };
  const root = new THREE.Group(), hips = part(root, 0, .88, 0);

  // ---- legs
  const legs = [-1, 1].map(s => {
    const thigh = part(hips, s * .115, 0, 0, add => add(limb([[0, .06, 0], [0, -.16, .004], [0, -.42, 0]], [.125, .118, .092], 14, 8), RED));
    const shin = part(thigh, 0, -.42, 0, add => { add(limb([[0, .05, 0], [0, -.10, 0], [0, -.16, 0]], [.092, .096, .092], 14, 6), RED); add(limb([[0, -.12, 0], [0, -.26, -.004], [0, -.40, 0]], [.088, .080, .078], 14, 8), BLACK); add(ball, BLACK, TR(0, -.400, .060, 0, s * .12, 0, [.080, .062, .165])); add(new THREE.BoxGeometry(.135, .030, .30), [.010, .010, .010], TR(0, -.446, .055, 0, s * .12, 0)); furRing(add, 13, a => [Math.sin(a) * .092, -.125, Math.cos(a) * .092], [.034, .032, .034]); });
    return { thigh, shin };
  });

  // ---- coat: a generous belly, belt, fur down the front and round the hem
  const prof = [[-.27, .292], [-.18, .286], [-.05, .282], [.10, .296], [.22, .286], [.36, .256], [.48, .236], [.57, .190], [.625, .105], [.65, .060]], belly = y => .070 * Math.exp(-(((y - .10) / .17) ** 2));
  const at = (y, r) => a => { const f = 1 + smooth(.0, -.27, y) * (.035 * Math.sin(a * 8) + .02 * Math.sin(a * 13 + 1)) + (vnoise(a * 2.4 + 4, y * 8) - .5) * .035, z = Math.cos(a) * r * f * .90; return [Math.sin(a) * r * f, y, z + (z > 0 ? belly(y) * (z / r) : 0)]; };
  const rAt = y => { for (let i = 0; i < prof.length - 1; i++) if (y >= prof[i][0] && y <= prof[i + 1][0]) return lerp(prof[i][1], prof[i + 1][1], (y - prof[i][0]) / (prof[i + 1][0] - prof[i][0])); return .2; };
  const torso = part(hips, 0, 0, 0, add => {
    const rows = []; for (let i = 0; i < prof.length - 1; i++) for (let k = 0; k < 3; k++) { const y = lerp(prof[i][0], prof[i + 1][0], k / 3); rows.push(at(y, rAt(y))); } rows.push(at(...prof[prof.length - 1])); add(shell([at(-.25, .18), ...rows], 40), RED);
    furRing(add, 26, a => at(-.265, .292)(a), [.048, .044, .044]); for (let y = -.23, i = 0; y < .56; y += .017, i++) { const p = at(y, rAt(y))(0); add(puffy, FUR.map(v => v * (.90 + .16 * vnoise(i * 1.7, 8))), TR(p[0] + (vnoise(i * 2.3, 1) - .5) * .030, y, p[2] + .002, 0, 0, i * 1.7, [.034 + .010 * vnoise(i, 4), .027, .021])); }
    const belt = [.055, .02, -.015].map(y => a => { const p = at(y + .02, rAt(y + .02) + .010)(a); return p; }); add(shell([a => at(.080, rAt(.080) + .002)(a), a => at(.078, rAt(.078) + .014)(a), a => at(.008, rAt(.008) + .014)(a), a => at(.006, rAt(.006) + .002)(a)], 40), BLACK); const bz = at(.043, rAt(.043))(0)[2] + .020; for (const [w, h, x, y] of [[.12, .016, 0, .040], [.12, .016, 0, -.040], [.016, .096, .053, 0], [.016, .096, -.053, 0], [.070, .010, .02, 0]]) add(new THREE.BoxGeometry(w, h, .016), GOLD, MT(x, .043 + y, bz));
    furRing(add, 18, a => [Math.sin(a) * .115, .605 + .012 * Math.cos(a), Math.cos(a) * .110 + .006], [.046, .040, .042]);
  });
  // ---- the sack over his shoulder
  const sack = part(torso, -.10, .30, -.34, add => {
    const q = new THREE.SphereGeometry(1, 34, 26), p = q.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const up = smooth(.45, 1, y), n = 1 + .16 * (vnoise(x * 2.1 + 5, y * 2.1 + z * 1.7) - .5) + .05 * Math.sin(Math.atan2(x, z) * 9) * up; const k = lerp(1, .42, up); p.setXYZ(i, x * .30 * n * k, y * .36 * n + up * .06 - .05, z * .25 * n * k); } q.computeVertexNormals(); add(q, SACK);
    add(limb([[.02, .30, .02], [.05, .38, .08], [.06, .40, .15]], [.080, .052, .062], 12, 6), SACK); add(new THREE.TorusGeometry(.064, .012, 6, 18), [.55, .44, .24], TR(.045, .365, .065, -.9, .2, 0)); add(new THREE.BoxGeometry(.13, .13, .010), [.42, .27, .13], TR(.06, -.05, -.268, .1, Math.PI, .2)); });

  // ---- arms: shoulder and elbow
  const arms = [-1, 1].map(s => {
    const up = part(torso, s * .225, .515, 0, add => add(limb([[-s * .03, .02, 0], [s * .015, -.10, 0], [s * .010, -.28, 0]], [.088, .088, .072], 14, 8), RED));
    const fore = part(up, s * .010, -.28, 0, add => { add(limb([[0, .03, 0], [0, -.11, .003], [0, -.215, 0]], [.074, .068, .062], 14, 7), RED); furRing(add, 11, a => [Math.sin(a) * .058, -.215, Math.cos(a) * .058], [.032, .030, .032]); add(ball, BLACK, TR(0, -.285, .004, 0, 0, 0, [.044, .060, .048])); add(ball, BLACK, TR(-s * .030, -.262, .035, .5, 0, 0, [.018, .032, .020])); });
    return { up, fore };
  });

  // ---- head
  const head = part(torso, 0, .655, .010, (add) => {
    add(limb([[0, -.05, 0], [0, .05, 0]], [.075, .070], 10, 3), SKIN);
    { const q = new THREE.SphereGeometry(1, 34, 26), p = q.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = smooth(.2, .9, z), ck = Math.exp(-((Math.abs(x) - .52) ** 2 * 13 + (y + .18) ** 2 * 10)) * f; p.setXYZ(i, x * .108 * (1 + ck * .07), y * .128, z * .116 * (1 + ck * .06)); c.set([SKIN[0] * (1 + ck * .22), SKIN[1] * (1 - ck * .50), SKIN[2] * (1 - ck * .42)], i * 3); } q.setAttribute('color', new THREE.BufferAttribute(c, 3)); q.computeVertexNormals(); add(q, SKIN, MT(0, .125, 0)); }
    add(ball, [.70, .25, .19], MT(0, .118, .120, 0, [.025, .023, .025]));
    for (const s of [-1, 1]) { add(ball, [.72, .70, .66], TR(s * .040, .148, .099, 0, s * .3, 0, [.0165, .0145, .010])); add(ball, [.05, .10, .17], TR(s * .0395, .1485, .1055, 0, s * .2, 0, [.0085, .0095, .006])); add(ball, [.006, .006, .006], TR(s * .0392, .1485, .1095, 0, 0, 0, [.0045, .005, .003])); add(ball, [1.4, 1.4, 1.35], MT(s * .0392 + .003, .152, .1125, 0, .0016)); add(ball, WHITE, TR(s * .044, .184, .102, -.1, s * .3, -s * .16, [.030, .011, .014])); add(new THREE.TorusGeometry(.027, .0024, 6, 24), GOLD, TR(s * .040, .143, .121, 0, s * .12, 0)); add(limb([[s * .067, .146, .116], [s * .098, .150, .07], [s * .108, .140, .01]], [.002, .002, .002], 5, 6), GOLD); add(ball, SKIN, MT(s * .108, .120, -.005, 0, [.014, .027, .020])); }
    add(new THREE.BoxGeometry(.022, .003, .003), GOLD, MT(0, .147, .124));
    // beard in soft locks, moustache on top
    { const q = new THREE.SphereGeometry(1, 40, 28), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(x, z), n = 1 + .055 * Math.sin(a * 13 + y * 3) + .12 * (vnoise(a * 3 + 7, y * 4) - .5), dn = smooth(.2, -1, y); p.setXYZ(i, x * .118 * n * (1 - dn * .34), y * (y > 0 ? .085 : .195) * n, z * .078 * n * (1 - dn * .1) + dn * .035); } q.computeVertexNormals(); add(q, WHITE, MT(0, .045, .062)); }
    for (const s of [-1, 1]) { add(limb([[0, .096, .134], [s * .038, .094, .138], [s * .080, .078, .118], [s * .100, .094, .100]], [.018, .024, .017, .006], 10, 10), [.84, .82, .77]); add(limb([[s * .102, .180, .010], [s * .113, .10, .020], [s * .100, .02, .030]], [.026, .034, .024], 9, 6), WHITE); }
    add(ball, [.42, .06, .055], MT(0, .070, .137, 0, [.022, .008, .008])); add(ball, WHITE, MT(0, .085, -.030, 0, [.112, .115, .100]));
    // hat, tail falling to one side
    { const q = new THREE.SphereGeometry(1, 34, 18, 0, 6.2832, 0, 1.62), p = q.attributes.position; for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * .122, p.getY(i) * .135, p.getZ(i) * .130); q.computeVertexNormals(); add(q, RED, TR(0, .190, -.008, -.10, 0, 0)); }
    add(limb([[0, .285, -.02], [.055, .345, -.05], [.135, .325, -.075], [.175, .235, -.070]], [.086, .062, .040, .016], 14, 14), RED); add(ball, FUR, MT(.178, .212, -.068, 0, .040)); for (let i = 0; i < 12; i++) { const y = 1 - 2 * (i + .5) / 12, t = i * 2.4, m = Math.sqrt(1 - y * y); add(puffy, FUR, MT(.178 + Math.cos(t) * m * .030, .212 + y * .030, -.068 + Math.sin(t) * m * .030, 0, .017)); }
    furRing(add, 22, a => [Math.sin(a) * .120, .196 + Math.cos(a) * .012, Math.cos(a) * .128 - .008], [.031, .032, .029]);
  });

  // ---- a lantern for the dark lanes, hanging from the left hand
  const lamp = part(arms[1].fore, 0, -.315, .01, add => { const br = [.10, .075, .03]; add(new THREE.TorusGeometry(.042, .005, 6, 18), br, MT(0, -.030, 0)); add(new THREE.ConeGeometry(.072, .050, 8), br, MT(0, -.095, 0)); add(new THREE.CylinderGeometry(.062, .066, .018, 8), br, MT(0, -.268, 0)); for (let i = 0; i < 4; i++) { const a = i * 1.5708 + .785; add(new THREE.CylinderGeometry(.005, .005, .15, 5), br, MT(Math.sin(a) * .056, -.19, Math.cos(a) * .056)); } });
  { const g = new Geo(); g.col = [5.2, 2.9, .95]; g.add(ball, MT(0, -.195, 0, 0, [.024, .046, .024])); g.col = [1.5, .74, .24]; g.add(new THREE.CylinderGeometry(.046, .046, .130, 10, 1, true), MT(0, -.19, 0)); lamp.add(new THREE.Mesh(g.build(), glowM)); }

  head.scale.setScalar(1.13); root.scale.set(1.09, 1, 1.09);
  const rig = { root, hips, torso, head, legs, arms, sack, lamp, mat, w: 0, air: 0, wave: 0 }; const L = legs, A = arms;
  /** s: { phase, speed 0..1, air 0..1, wave 0..1, t } */
  rig.walk = (dt, s) => {
    const v = rig.w = damp(rig.w, s.speed, 9, dt), air = rig.air = damp(rig.air, s.air, 12, dt), wv = rig.wave = damp(rig.wave, s.wave, 8, dt), P = s.phase, back = s.back ? -1 : 1, br = Math.sin(s.t * 1.9) * (1 - v);
    [-1, 1].forEach((q, i) => { const a = P + (i ? Math.PI : 0), sw = Math.sin(a), kn = Math.max(0, Math.sin(a + 1.9 * back)); L[i].thigh.rotation.set(lerp(-sw * .78 * v - .06 * v, i ? -.95 : -.25, air), 0, q * .03); L[i].shin.rotation.x = lerp(kn * 1.25 * v + .04, i ? 1.35 : .75, air); });
    hips.position.y = .895 + Math.abs(Math.cos(P)) * .050 * v - .022 * v + br * .003; hips.rotation.set(0, Math.sin(P) * .10 * v, 0); torso.rotation.set(.13 * v + br * .008 + air * .06, -Math.sin(P) * .16 * v, Math.sin(P) * .028 * v); head.rotation.set(-.10 * v - br * .012, Math.sin(P) * .07 * v + Math.sin(s.t * .37) * .22 * (1 - v), 0);
    // right hand holds the neck of the sack; left hand carries the lantern, or waves
    A[0].up.rotation.set(-.55 + .05 * Math.sin(P) * v, 0, -.52); A[0].fore.rotation.set(-2.25, 0, .35); const lw = Math.sin(P + Math.PI) * .42 * v; A[1].up.rotation.set(lerp(lw - .28, -.25, wv), 0, lerp(.16, 2.35 + .22 * Math.sin(s.t * 9), wv)); A[1].fore.rotation.set(lerp(-.50 - .15 * v, -.35, wv), 0, lerp(0, .32 * Math.sin(s.t * 9 + .6), wv)); lamp.rotation.set(lerp(.78 - lw * .8 + .10 * v, 0, wv), 0, lerp(-.16 + .06 * Math.sin(s.t * 2.2), -2.5, wv));
    sack.visible = lamp.visible = true; sack.rotation.set(-.10 * v, 0, Math.sin(P) * .05 * v); sack.position.y = .30 + Math.abs(Math.cos(P)) * .014 * v;
  };
  /** seated on the sleigh bench with the reins, leaning into turns */
  rig.sit = (dt, s) => { const wv = rig.wave = damp(rig.wave, s.wave, 8, dt), b = Math.sin(s.t * 2.1); L.forEach((l, i) => { l.thigh.rotation.set(-1.42, 0, (i ? 1 : -1) * .10); l.shin.rotation.x = 1.22; }); hips.position.y = .895; hips.rotation.set(0, 0, 0); torso.rotation.set(-.06 + b * .010 - s.pull * .10, 0, -s.lean * .22); head.rotation.set(.04 - b * .01, s.lean * .35, s.lean * .10); [-1, 1].forEach((q, i) => { A[i].up.rotation.set(-.62 + s.pull * .22, 0, q * .10); A[i].fore.rotation.set(-.95 - s.pull * .25 + b * .02, 0, -q * .22); }); A[1].up.rotation.set(lerp(A[1].up.rotation.x, -.25, wv), 0, lerp(.10, 2.35 + .22 * Math.sin(s.t * 9), wv)); A[1].fore.rotation.set(lerp(A[1].fore.rotation.x, -.35, wv), 0, lerp(-.22, .32 * Math.sin(s.t * 9 + .6), wv)); sack.visible = lamp.visible = false; };
  return rig;
}
