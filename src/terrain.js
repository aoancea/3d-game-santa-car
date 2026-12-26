import * as THREE from 'three';
import { AREA, G, GLSL_COMMON, lit, smooth, lerp, clamp, vnoise, fbm, rng } from './core.js';
import { baseH, forestDen, shoreT, SQUARE, CHURCH, VIEW, WATER_Y } from './layout.js';

export const N = 1025, CELL = AREA.size / (N - 1);

export function makeNoiseTexture() {
  const S = 512, d = new Uint8Array(S * S * 4), r = rng(5);
  const layer = (f, seed) => { const g = new Float32Array(f * f).map(() => r()); return (x, y) => { x *= f; y *= f; const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const q = (a, b) => g[((b % f) * f) + (a % f)]; return lerp(lerp(q(i, j), q(i + 1, j), u), lerp(q(i, j + 1), q(i + 1, j + 1), u), v); }; };
  const A = [8, 16, 32, 64, 128].map(f => layer(f)), B = [24, 48, 96, 192].map(f => layer(f)), C = [4, 8, 16, 32].map(f => layer(f));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S, v = y / S, k = (y * S + x) * 4; let a = 0, w = 1, n = 0;
    for (const f of A) { a += f(u, v) * w; n += w; w *= .55; } let b = 0, wb = 1, nb = 0; for (const f of B) { b += f(u, v) * wb; nb += wb; wb *= .55; } let c = 0, wc = 1, nc = 0; for (const f of C) { c += f(u, v) * wc; nc += wc; wc *= .5; }
    d[k] = clamp((a / n - .5) * 1.5 + .5) * 255; d[k + 1] = clamp((b / nb - .5) * 1.5 + .5) * 255; d[k + 2] = clamp((c / nc - .5) * 1.5 + .5) * 255; d[k + 3] = r() * 255;
  }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

export function buildGround(L) {
  const H = new Float32Array(N * N), RD = new Float32Array(N * N).fill(40), VD = new Float32Array(N * N).fill(40), AO = new Float32Array(N * N).fill(1);
  const sw = new Float32Array(N * N), sh = new Float32Array(N * N), vh = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = baseH(AREA.x0 + i * CELL, AREA.z0 + j * CELL);
  const each = (x, z, R, cb) => { const a = Math.max(0, Math.ceil((x - R - AREA.x0) / CELL)), b = Math.min(N - 1, Math.floor((x + R - AREA.x0) / CELL)), c = Math.max(0, Math.ceil((z - R - AREA.z0) / CELL)), d = Math.min(N - 1, Math.floor((z + R - AREA.z0) / CELL)); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) cb(j * N + i, AREA.x0 + i * CELL, AREA.z0 + j * CELL); };

  // church knoll and square
  each(CHURCH.x, CHURCH.z, 34, (k, x, z) => { const d = Math.hypot(x - CHURCH.x, z - CHURCH.z); H[k] = lerp(H[k], CHURCH.y, smooth(31, 16, d)); });
  each(SQUARE.x, SQUARE.z, 30, (k, x, z) => { const d = Math.hypot(x - SQUARE.x, z - SQUARE.z); H[k] = lerp(H[k], SQUARE.y, smooth(28, 17, d)); });
  each(VIEW.x, VIEW.z, 26, (k, x, z) => { const d = Math.hypot(x - VIEW.x, z - VIEW.z); H[k] = lerp(H[k], VIEW.y, smooth(25, 13, d)); });

  for (const h of L.houses) { // pads
    const c = Math.cos(h.rot), s = Math.sin(h.rot);
    each(h.x, h.z, 15 + Math.max(h.w, h.d) / 2, (k, x, z) => {
      const dx = x - h.x, dz = z - h.z, lx = Math.abs(dx * c - dz * s) - h.w / 2, lz = Math.abs(dx * s + dz * c) - h.d / 2;
      const d = Math.hypot(Math.max(lx, 0), Math.max(lz, 0)); H[k] = lerp(H[k], h.y, smooth(7, 1.6, d));
      AO[k] = Math.min(AO[k], 1 - .5 * Math.exp(-d / 1.1));
    });
  }
  // roads: weighted blend of nearby centreline heights
  for (const r of L.roads) for (let q = 0; q < r.c.length; q++) {
    const [px, pz] = r.c[q], ph = r.h[q];
    each(px, pz, 13, (k, x, z) => { const dc = Math.hypot(x - px, z - pz), d = dc - r.w; if (d < RD[k]) RD[k] = d; const w = 1 / (dc * dc * dc * dc + .2) * smooth(13, 8, dc); sw[k] += w; sh[k] += w * ph; });
  }
  for (let k = 0; k < N * N; k++) if (sw[k] > 0) {
    const d = RD[k]; if (d > 9) continue;
    H[k] = lerp(H[k], sh[k] / sw[k], smooth(8.5, .7, d));
  }
  for (let q = 0; q < L.river.c.length; q++) { const [px, pz] = L.river.c[q], ph = L.river.h[q]; each(px, pz, 13, (k, x, z) => { const d = Math.hypot(x - px, z - pz) - L.river.w; if (d < VD[k]) { VD[k] = d; vh[k] = ph; } }); }

  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, x = AREA.x0 + i * CELL, z = AREA.z0 + j * CELL; let h = H[k];
    RD[k] = Math.min(RD[k], Math.max(-2.2, Math.hypot(x - SQUARE.x, z - SQUARE.z) - 17.5), Math.max(-2.2, Math.hypot(x - VIEW.x, z - VIEW.z) - 11.5));
    const d = RD[k], t = shoreT(x, z);
    if (t > 1) {
      let tread = 1; if (d < 7) for (const c of L.carols) { const q = Math.hypot(x - c.x, z - c.z); if (q < 4) tread = Math.min(tread, .12 + .88 * smooth(1.9, 3.8, q)); } // snow trodden flat where people stand and sing
      const deep = tread * smooth(.2, 2.2, d) * smooth(1, 6, t) * smooth(-1, 4, VD[k]);
      h += deep * (.16 + .34 * (vnoise(x * .33, z * .33) - .35) + .10 * vnoise(x * 1.1, z * 1.1));
      // ploughed berm, lumpy, broken in places
      const bn = vnoise(x * .16 + 9, z * .16), lump = vnoise(x * .9, z * .9 + 3);
      h += tread * .52 * Math.exp(-(((d - .95 - .25 * bn) / .5) ** 2)) * smooth(.22, .5, bn) * (.55 + .75 * lump) * smooth(1, 5, t) * smooth(0, 3, VD[k]);
      if (d < 0) h += .02 * (vnoise(x * 1.4, z * 1.4) - .5) - .035 * Math.exp(-(((d + 2.15) / .22) ** 2));
    }
    if (VD[k] < 8) { const v = VD[k], bed = vh[k] - .55 + .3 * vnoise(x * .5, z * .5); h = Math.min(h, lerp(bed, h, smooth(-1.4, 3.4 + 1.6 * vnoise(x * .2, z * .2), v))); }
    H[k] = h;
  }

  // pack GPU textures
  const F = THREE.DataUtils.toHalfFloat, tb = new Uint16Array(N * N * 4), mb = new Uint16Array(N * N * 4);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, hx = H[j * N + Math.min(N - 1, i + 1)] - H[j * N + Math.max(0, i - 1)], hz = H[Math.min(N - 1, j + 1) * N + i] - H[Math.max(0, j - 1) * N + i];
    const nx = -hx, nz = -hz, ny = 2 * CELL, l = Math.hypot(nx, ny, nz);
    // cheap large-scale AO from local curvature
    const g = 6, lap = (H[j * N + Math.min(N - 1, i + g)] + H[j * N + Math.max(0, i - g)] + H[Math.min(N - 1, j + g) * N + i] + H[Math.max(0, j - g) * N + i]) / 4 - H[k];
    tb[k * 4] = F(nx / l); tb[k * 4 + 1] = F(nz / l); tb[k * 4 + 2] = F(H[k]); tb[k * 4 + 3] = F(clamp(AO[k] * (1 - .35 * clamp(lap * 1.2, 0, 1))));
    mb[k * 4] = F(RD[k]); mb[k * 4 + 1] = F(VD[k]);
    const x = AREA.x0 + i * CELL, z = AREA.z0 + j * CELL; mb[k * 4 + 2] = F(smooth(20, 17, Math.hypot(x - SQUARE.x, z - SQUARE.z))); mb[k * 4 + 3] = F(shoreT(x, z));
  }
  const mk = a => { const t = new THREE.DataTexture(a, N, N, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true; return t; };
  G.uTerrain.value = mk(tb); G.uMask.value = mk(mb);

  const heightAt = (x, z) => {
    const u = (x - AREA.x0) / CELL, v = (z - AREA.z0) / CELL; if (u < 0 || v < 0 || u >= N - 1 || v >= N - 1) return baseH(x, z);
    const i = u | 0, j = v | 0, a = u - i, b = v - j, k = j * N + i; return lerp(lerp(H[k], H[k + 1], a), lerp(H[k + N], H[k + N + 1], a), b);
  };
  const roadAt = (x, z) => { const i = Math.round((x - AREA.x0) / CELL), j = Math.round((z - AREA.z0) / CELL); return i < 0 || j < 0 || i >= N || j >= N ? 40 : RD[j * N + i]; };
  // driving surface = ground or bridge deck
  const bridgeAt = (x, z) => { for (const b of L.bridges) { const s = Math.sin(b.a), c = Math.cos(b.a), dx = x - b.x, dz = z - b.z, al = dx * s + dz * c, ac = dx * c - dz * s; if (Math.abs(al) < b.len / 2 && Math.abs(ac) < b.w + .5) return b.y + .02; } return -1e3; };
  const surfaceAt = (x, z) => Math.max(heightAt(x, z), bridgeAt(x, z));
  return { H, RD, VD, heightAt, roadAt, surfaceAt, bridgeAt };
}

// ---------------------------------------------------------------- snow material
export const TRACK = { size: 96, res: 4096 };
export function snowMaterial(T, { deck = false, far = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .7, metalness: 0 });
  lit(m, {
    push: 0, wrap: .25, key: `snow${deck}${far}`, spec: '* snowSpec',
    hook: sh => {
      Object.assign(sh.uniforms, { tSnowN: { value: T.snow_n }, tRoadD: { value: T.snowroad_d }, tRoadN: { value: T.snowroad_n }, tRockD: { value: T.rock_d }, tRockN: { value: T.rock_n }, uTrk: T.trk, uCar: G.uCarPos });
      if (far) sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aF; varying float vF;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = aF;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D tSnowN, tRoadD, tRoadN, tRockD, tRockN, uTrk; uniform vec3 uCar;
        float snowSpec, gSpark, gRoad, gWetRough; vec3 gN; ${far ? 'varying float vF;' : 'uniform vec2 uCarRot; uniform vec3 uCarSh;'}`)
        .replace('#include <map_fragment>', `
        vec2 auv = areaUv(vWp.xz); float vd = length(vWp - cameraPosition);
        vec4 nz = texture2D(uNoise, vWp.xz * .021), nz2 = texture2D(uNoise, vWp.xz * .17 + .31);
        vec3 fresh = vec3(.80, .855, .93) * (.93 + .1 * nz.r);
        vec3 alb = fresh; float rough = .82; snowSpec = .5; gSpark = 1.; gRoad = 0.; float ao = 1.;
        vec3 Nw = inverseTransformDirection(normalize(vNormal), viewMatrix);
        ${far ? `
        // distant mountains: rock on steep faces, wind-scoured snow elsewhere
        vec4 nf = texture2D(uNoise, vWp.xz * .0021), nf2 = texture2D(uNoise, vWp.xz * .0093 + vWp.y * .004), nf3 = texture2D(uNoise, vec2(vWp.x + vWp.z, vWp.y * 1.7) * .017);
        float along = dot(vWp.xz, normalize(vec2(-Nw.z, Nw.x) + 1e-4)); vec4 st = texture2D(uNoise, vec2(dot(vWp.xz, vec2(.0031, .0023)), vWp.y * .0095)), st2 = texture2D(uNoise, vec2(dot(vWp.xz, vec2(-.011, .014)), vWp.y * .037));
        vec4 gu = texture2D(uNoise, vec2(dot(vWp.xz, vec2(.021, -.019)), vWp.y * .0028));
        vec2 gr = (nf2.rg - .5) * .45 + (gu.gr - .5) * .55 + (nf.rg - .5) * .5; float hi = smoothstep(95., 260., vWp.y);
        Nw = normalize(Nw + vec3(gr.x, 0., gr.y) * (.25 + .75 * hi));
        float steep = 1. - Nw.y;
        float rk = smoothstep(.31, .39, steep * .92 + (st.r - .5) * .34 + (st2.g - .5) * .20 + (gu.g - .5) * .22 + (nf3.r - .5) * .10) * hi;
        vec3 rock = mix(vec3(.07,.075,.085), vec3(.21,.205,.20), clamp(st2.r * gu.r * 2.2, 0., 1.));
        alb = mix(alb, rock, rk); { float fo = smoothstep(.12, .75, vF + (nf2.g - .5) * .5 + (nf3.b - .5) * .35); alb = mix(alb, vec3(.075,.095,.10), fo * .72 * smoothstep(120., 420., vd)); } gSpark = 0.; rough = .95; snowSpec = 0.;` : `
        vec4 Tt = texture2D(uTerrain, auv), Mk = texture2D(uMask, auv); ao = Tt.a;
        ${deck ? '' : 'Nw = normalize(vec3(Tt.r, sqrt(max(1. - dot(Tt.rg, Tt.rg), .02)), Tt.g));'}
        float fd = smoothstep(70., 12., vd), fd2 = smoothstep(26., 5., vd);
        vec2 dn = (texture2D(tSnowN, vWp.xz * .29).rg - .5) * .85;
        dn += (texture2D(tSnowN, vWp.zx * 1.07 + .2).rg - .5) * .4 * fd2;
        // wind ripples on open snow
        float rp = sin(dot(vWp.xz, vec2(.8, .6)) * 9. + nz.r * 14. + nz2.g * 5.); dn += vec2(.8, .6) * rp * .055 * smoothstep(.45, .75, nz.b) * fd;
        // road
        float rd = Mk.r + (nz2.r - .5) * .55 + (nz2.g - .5) * .3; gRoad = smoothstep(.25, -.25, rd);
        vec3 rt = texture2D(tRoadD, vWp.xz * .27).rgb, rt2 = texture2D(tRoadD, vWp.zx * .083 + .4).rgb; float rl = dot(rt * .6 + rt2 * .4, vec3(.33));
        vec2 rn = (texture2D(tRoadN, vWp.xz * .27).rg - .5) * 1.5;
        float cd = Mk.r + 2.9; float wob = (nz.g - .5) * .45;
        float rut = exp(-pow((cd - .74 + wob) / .24, 2.)) + .55 * exp(-pow((cd - 1.45 + wob * 1.4) / .17, 2.)); rut *= smoothstep(-.9, -1.2, Mk.r) * (1. - Mk.b * .75);
        rut = clamp(rut * (.55 + .9 * nz2.r), 0., 1.);
        vec3 packed = mix(vec3(.50,.535,.60), vec3(.74,.775,.84), smoothstep(.25, .62, rl + (nz.r - .5) * .35));
        packed = mix(packed, vec3(.235,.235,.25) * (.6 + rl), rut * .68);
        alb = mix(alb, packed, gRoad); dn = mix(dn, rn * .75, gRoad * .85);
        // glazed ice where wheels have polished it
        float ice = gRoad * clamp(smoothstep(.56, .74, nz.b * .50 + nz2.b * .2 + rut * .36), 0., 1.);
        rough = mix(rough, .60, gRoad); rough = mix(rough, mix(.40, .22, rut), ice); alb *= mix(1., .70, ice * .8); dn *= 1. - .72 * ice;
        snowSpec = mix(.45, 1., gRoad * .5 + ice); gSpark *= 1. - gRoad * .8;
        // river bed and lake edge: wet stones
        float wet = smoothstep(.6, -.6, Mk.g + (nz2.g - .5) * 1.6) * ${deck ? '0.' : '1.'}; wet = max(wet, smoothstep(.55, .05, Mk.a + (nz2.g - .5) * 1.6) * .8);
        vec3 rkd = texture2D(tRockD, vWp.xz * .5).rgb * .35; alb = mix(alb, rkd, wet); dn = mix(dn, (texture2D(tRockN, vWp.xz * .5).rg - .5) * 2., wet); rough = mix(rough, .68, wet); snowSpec *= 1. - .7 * wet; gSpark *= 1. - wet;
        // live tyre tracks (scrolling window around the car)
        vec2 rel = abs(vWp.xz - uCar.xz); float tw = smoothstep(${(TRACK.size / 2 - 1).toFixed(1)}, ${(TRACK.size / 2 - 9).toFixed(1)}, max(rel.x, rel.y));
        if (tw > 0.) {
          vec2 tuv = vWp.xz / ${TRACK.size.toFixed(1)}; float e = 1. / ${TRACK.res.toFixed(1)}; vec4 tk = texture2D(uTrk, tuv);
          float hL = texture2D(uTrk, tuv - vec2(e, 0.)).r - texture2D(uTrk, tuv - vec2(e, 0.)).g * .6, hR = texture2D(uTrk, tuv + vec2(e, 0.)).r - texture2D(uTrk, tuv + vec2(e, 0.)).g * .6;
          float hD = texture2D(uTrk, tuv - vec2(0., e)).r - texture2D(uTrk, tuv - vec2(0., e)).g * .6, hU = texture2D(uTrk, tuv + vec2(0., e)).r - texture2D(uTrk, tuv + vec2(0., e)).g * .6;
          float dep = mix(1.5, .5, gRoad) * tw;
          dn = mix(dn, dn * .4, tk.r * tw); dn += vec2(hR - hL, hU - hD) * dep;
          alb *= 1. - tk.r * tw * mix(.30, .22, gRoad); ao *= 1. - tk.r * tw * .25; rough = mix(rough, .5, tk.r * tw * .6); gSpark *= 1. - tk.r * tw;
        }
        { vec2 rc = vWp.xz - uCar.xz; if (dot(rc, rc) < 9.) { // the car sits in the snow: dark under the floor, darker at each tyre
          vec2 l = vec2(rc.x * uCarRot.y - rc.y * uCarRot.x, rc.x * uCarRot.x + rc.y * uCarRot.y); float under = smoothstep(.34, -.42, max(abs(l.x) - .62, abs(l.y) - 1.38)) * uCarSh.x;
          vec2 w = vec2(abs(l.x) - .60, l.y > 0. ? l.y - 1. : l.y + .98) * vec2(6.4, 3.7); float cs = 1. - (1. - .74 * under) * (1. - .80 * exp(-dot(w, w)) * uCarSh.y); cs = max(cs, uCarSh.z * exp(-dot(rc, rc) * 11.)); ao *= 1. - cs * .9; alb *= 1. - .78 * cs; gSpark *= 1. - cs; } }
        dn *= mix(.35, 1., fd);
        Nw = normalize(Nw + vec3(dn.x, 0., -dn.y) * .8);`}
        gN = Nw; diffuseColor.rgb = alb;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
        .replace('#include <normal_fragment_maps>', 'normal = normalize(mat3(viewMatrix) * gN);')
        .replace('#include <aomap_fragment>', `
        reflectedLight.indirectDiffuse *= ao; reflectedLight.indirectSpecular *= ao * mix(.35, 1., gRoad);
        // light scattered through the snow pack lifts shadow edges toward blue
        reflectedLight.indirectDiffuse += reflectedLight.directDiffuse * vec3(.015, .04, .085) * (1. - gRoad);
        ${far ? '' : `
        if (gSpark > .01 && vd < 45.) {
          vec3 V = normalize(cameraPosition - vWp); float g = 0.;
          for (int i = 0; i < 2; i++) {
            float lv = max(log2(vd * .22), 0.) + float(i); float s = 95. / exp2(floor(lv)); float fr = i == 0 ? 1. - fract(lv) : fract(lv);
            vec2 q = vWp.xz * s; vec2 c = floor(q); vec3 r = hash33(vec3(c, floor(lv)));
            float dt = smoothstep(.24, .04, length(fract(q) - .3 - r.xy * .4));
            float ph = fract(r.z * 7.31 + dot(V, (r - .5) * 26.)); g += dt * smoothstep(.955, 1., ph) * fr * step(.80, r.x);
          }
          reflectedLight.directSpecular += g * gSpark * smoothstep(45., 20., vd) * (reflectedLight.directDiffuse * 9. + .02 * reflectedLight.indirectDiffuse);
        }`}`);
    }
  });
  return m;
}

export function buildTerrainMesh(ground, mat) {
  const group = new THREE.Group(), C = 16, V = (N - 1) / C; // 64 quads per chunk
  const nrm = [0, 1, 2].map(l => { const n = (V >> l) + 1, cnt = n * n + 4 * n; const a = new Int8Array(cnt * 3); for (let i = 0; i < cnt; i++) a[i * 3 + 1] = 127; return new THREE.BufferAttribute(a, 3, true); });
  const idx = [0, 1, 2].map(l => {
    const n = (V >> l) + 1, I = []; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    const s0 = n * n; for (let e = 0; e < 4; e++) for (let i = 0; i < n - 1; i++) { const g = q => e === 0 ? q : e === 1 ? (n - 1) * n + q : e === 2 ? q * n : q * n + n - 1; const a = g(i), b = g(i + 1), c = s0 + e * n + i, d = c + 1; if (e === 0 || e === 3) I.push(a, b, c, b, d, c); else I.push(a, c, b, b, c, d); }
    return new THREE.BufferAttribute(new Uint16Array(I), 1);
  });
  const chunks = [];
  for (let cj = 0; cj < C; cj++) for (let ci = 0; ci < C; ci++) {
    const lods = [0, 1, 2].map(l => {
      const st = 1 << l, n = (V >> l) + 1, p = new Float32Array((n * n + 4 * n) * 3); let k = 0; const put = (i, j, dy) => { const gi = ci * V + i * st, gj = cj * V + j * st; p[k++] = AREA.x0 + gi * CELL; p[k++] = ground.H[gj * N + gi] - dy; p[k++] = AREA.z0 + gj * CELL; };
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) put(i, j, 0);
      for (let e = 0; e < 4; e++) for (let i = 0; i < n; i++) put(e < 2 ? i : e === 2 ? 0 : n - 1, e < 2 ? (e ? n - 1 : 0) : i, .8);
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', nrm[l]); g.setIndex(idx[l]); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
    });
    const m = new THREE.Mesh(lods[2], mat); m.receiveShadow = true; m.matrixAutoUpdate = false; group.add(m);
    chunks.push({ m, lods, x: AREA.x0 + (ci + .5) * V * CELL, z: AREA.z0 + (cj + .5) * V * CELL });
  }
  group.userData.update = cam => { for (const c of chunks) { const d = Math.max(0, Math.hypot(c.x - cam.x, c.z - cam.z) - 20); const g = c.lods[d < 55 ? 0 : d < 130 ? 1 : 2]; if (c.m.geometry !== g) c.m.geometry = g; } };
  return group;
}

// Far valley + mountains: concentric polar-ish grid, denser close in, sunk under the detailed area.
export function buildFarMesh(mat) {
  const fA = [], rings = 230, seg = 520, p = new Float32Array((rings + 1) * (seg + 1) * 3), cx = 0, cz = -60; let k = 0;
  const rad = i => 215 * Math.pow(4200 / 215, Math.pow(i / rings, .92));
  for (let i = 0; i <= rings; i++) { const r = rad(i); for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2; let x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; let y = baseH(x, z); fA.push(r > 1700 ? 0 : forestDen(x, z, y, Math.abs(baseH(x + 4, z) - y) + Math.abs(baseH(x, z + 4) - y))); const inside = Math.max(Math.abs(x) - 256, Math.abs(z + 60) - 256); if (inside < -2) y -= 6; else y += (shoreT(x, z) > 4 ? .15 : 0); p[k++] = x; p[k++] = y; p[k++] = z; } }
  const I = []; for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) { const a = i * (seg + 1) + j, b = a + seg + 1; I.push(a, a + 1, b, a + 1, b + 1, b); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aF', new THREE.Float32BufferAttribute(fA, 1)); g.setIndex(I); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; return m;
}
