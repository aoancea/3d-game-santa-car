import * as THREE from 'three';
import { G, lit, rng, lerp, smooth, clamp, vnoise, fbm, AREA } from './core.js';
import { baseH, forestDen, shoreT, SQUARE, CHURCH, VIEW } from './layout.js';

// One spruce: whorls of drooping, snow-laden fronds on a tapered trunk. lod 0 = full, 1 = reduced.
export function spruceGeometry(seed, lod = 0, { H = 12, slim = 1, dens = 1 } = {}) {
  const R = rng(seed), p = [], n = [], u = [], c = [], I = [];
  const push = (x, y, z, nx, ny, nz, a, b, ao, bark) => { p.push(x, y, z); const l = Math.hypot(nx, ny, nz) || 1; n.push(nx / l, ny / l, nz / l); u.push(a, b); c.push(ao, bark, 0); return p.length / 3 - 1; };
  const bend = R.range(-.012, .012), bx = y => bend * y * y / H * 3;
  // trunk
  const ts = lod ? 5 : 9, th = lod ? 3 : 8, r0 = .10 + H * .0125;
  for (let j = 0; j <= th; j++) for (let i = 0; i <= ts; i++) { const y = -.6 + (H * .97 + .6) * j / th, a = i / ts * 6.2832, r = r0 * (1 - Math.max(0, y) / H) + .012 + (j === 0 ? .06 : 0); push(bx(y) + Math.cos(a) * r, y, Math.sin(a) * r, Math.cos(a), .1, Math.sin(a), i / ts * 1.0, y * .45, .5, 1); if (j && i) { const k = p.length / 3 - 1; I.push(k, k - 1, k - ts - 1, k - 1, k - ts - 2, k - ts - 1); } }
  const nF = Math.round((lod ? 92 : 262) * dens), seg = lod ? 2 : 5; let az = R() * 6.28;
  const rad = H * .205 * slim * R.range(.92, 1.1);
  const lump = [R() * 9, R() * 9];
  for (let f = 0; f < nF; f++) {
    const q = (f + R() * .8) / nF, t = .055 + .93 * Math.pow(q, 1.12); az += 2.39996 + R.range(-.35, .35);
    const y0 = t * H, prof = Math.pow(1 - t, .86) * (.55 + .45 * smooth(0, .16, t)) + .022;
    const irregular = .74 + .52 * vnoise(lump[0] + Math.cos(az) * 1.3 + t * 9, lump[1] + Math.sin(az) * 1.3);
    const len = rad * prof * irregular * (lod ? 1.10 : 1) * (R() < .5 ? 1 : .78) * (f % 4 === 3 ? .52 : 1) + .12;
    const pitch = lerp(-.30, .62, smooth(.25, 1, t)) + (f % 4 === 3 ? .28 : 0) + R.range(-.16, .16), curl = lerp(.42, .12, t), sag = lerp(.30, .10, t);
    const ca = Math.cos(az), sa = Math.sin(az), wid = len * (lod ? 1.12 : 1.0) * lerp(1.0, .8, t), cell = R() < .62 ? 0 : .5, flip = R() < .5 ? -1 : 1, droop = R.range(.55, 1.35), roll = R.range(-.35, .35);
    let r = 0, y = y0; const base = p.length / 3;
    for (let k = 0; k <= seg; k++) {
      const s = k / seg, ang = pitch - sag * Math.sin(s * 3.1416 * .8) + curl * (s - .35) * s; if (k) { r += Math.cos(ang) * len / seg; y += Math.sin(ang) * len / seg; }
      const nrx = -Math.sin(ang), nry = Math.cos(ang);
      for (let e = -1; e <= 1; e++) {
        const w = e * wid * .37, dr = Math.abs(w) * (.34 + .2 * s) * droop, lift = w * roll * .5;
        const x = bx(y0) + ca * r - sa * w, z = sa * r + ca * w, yy = y - dr + lift;
        // shading normal: frond plane bent toward the crown's outward direction
        const ox = ca * .75 - sa * e * .45, oz = sa * .75 + ca * e * .45;
        push(x, yy, z, ca * nrx * .5 + ox * .62, nry * .75 + .22, sa * nrx * .5 + oz * .62, cell + .25 + flip * e * .185, .005 + s * .985, lerp(.26, 1, smooth(.05, .8, s)) * lerp(.72, 1, smooth(0, .3, t)), 0);
        if (k && e > -1) { const v = base + k * 3 + e + 1; I.push(v, v - 1, v - 3, v - 1, v - 4, v - 3); }
      }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(I); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
}

const FROND = `
  vec4 fT = texture2D(map, vMapUv); vec4 fN = texture2D(tFN, vMapUv); float isB = step(.5, vColor.g);
  vec2 dU = fwidth(vMapUv) * vec2(2048., 1024.); float mipL = max(0., .5 * log2(max(dot(dU, dU), 1e-4)));
  float al = texture2D(alphaMap, vMapUv).g * (1. + mipL * .22);
`;
export function treeMaterial(T, { fade = 0, d0 = 50, bulbs = false } = {}) {
  const m = new THREE.MeshStandardMaterial({ map: T.frond_d, alphaMap: T.frond_a, alphaTest: .4, side: THREE.DoubleSide, roughness: .85, vertexColors: true, alphaToCoverage: true, shadowSide: THREE.DoubleSide });
  lit(m, {
    push: .9, wrap: .5, spec: '* .25', key: `tree${fade}|${d0}`,
    hook: sh => {
      Object.assign(sh.uniforms, { tFN: { value: T.frond_n }, tBark: { value: T.bark_d } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying float vFd; varying float vRnd;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec4 iw = vec4(0., 0., 0., 1.);
          #ifdef USE_INSTANCING
            iw = instanceMatrix * iw;
          #endif
          iw = modelMatrix * iw; float sw = uTime * .9 + iw.x * .13 + iw.z * .17; float hy = max(position.y, 0.);
          transformed.xz += vec2(sin(sw), cos(sw * .83)) * hy * hy * .00035 * (1. + .4 * sin(uTime * .37 + iw.x * .02));
          float tipk = 1. - color.r * .0; transformed.y += sin(sw * 2.3 + position.x * 1.7 + position.z) * .012 * color.r * (1. - color.g);
          vFd = distance(iw.xz, cameraPosition.xz); vRnd = fract(sin(dot(iw.xz, vec2(12.9898, 78.233))) * 43758.5453);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tFN, tBark; varying float vFd; varying float vRnd; float snowK;')
        .replace('#include <map_fragment>', `${FROND}
          vec3 green = fT.rgb; green = mix(vec3(dot(green, vec3(.33))), green, .78) * mix(vec3(.62,.70,.66), vec3(.86,.80,.62), vRnd) * 1.0;
          float upf = gl_FrontFacing ? 1. : smoothstep(.35, .85, fN.b) * .62; snowK = fN.b * upf * smoothstep(.10, .40, vColor.r);
          float nd = texture2D(uNoise, vMapUv * vec2(5., 8.)).g * .6 + texture2D(uNoise, vMapUv * vec2(17., 23.)).r * .4; snowK = mix(smoothstep(.16, .78, snowK + (nd - .5) * .75), snowK, clamp(mipL * .3, 0., 1.)) * .96;
          diffuseColor.rgb = mix(green * vColor.r, vec3(.80,.85,.93) * mix(.55, 1., vColor.r), snowK);
          if (isB > .5) { vec2 bu = vec2(vMapUv.x, vMapUv.y); vec3 bk = texture2D(tBark, bu * vec2(1., .8)).rgb * .55; float sn = smoothstep(.50, .62, texture2D(uNoise, vWp.xy * .3).r + dot(normalize(vNormal), vec3(0.)) * .1) * .12; diffuseColor.rgb = mix(bk, vec3(.7,.76,.85), sn); al = 1.; snowK = sn; }`)
        .replace('#include <alphamap_fragment>', '')
        .replace('#include <color_fragment>', '')
        .replace('#include <alphatest_fragment>', `
          float cut = .42; float cov = clamp((al - cut) / max(fwidth(al), .08) + .5, 0., 1.);
          ${fade ? `float fk = smoothstep(${(d0 - 1.2).toFixed(1)}, ${(d0 + 1.2).toFixed(1)}, vFd); float hs = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
          ${fade === 1 ? 'if (hs < fk) discard;' : 'if (hs >= fk) discard;'}` : ''}
          cov *= camFade(vWp); if (cov < .02) discard; diffuseColor.a = cov;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.72, .85, snowK);')
        .replace('#include <normal_fragment_begin>', `
          vec3 normal = normalize(vNormal); if (isB < .5) { vec3 upV = mat3(viewMatrix) * vec3(0., 1., 0.); normal = normalize(normal + upV * (gl_FrontFacing ? .25 : 1.15)); vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vMapUv), s1 = dFdy(vMapUv); vec3 Tn = normalize(q0 * s1.y - q1 * s0.y + 1e-7), Bn = normalize(-q0 * s1.x + q1 * s0.x + 1e-7); vec2 nn = (fN.rg - .5) * 2.; normal = normalize(normal + (Tn * nn.x + Bn * nn.y) * .75); }
          vec3 nonPerturbedNormal = normal;`)
        .replace('#include <normal_fragment_maps>', '')
        .replace('#include <aomap_fragment>', `float ta = mix(.5, 1.25, vColor.r); reflectedLight.indirectDiffuse *= ta; reflectedLight.indirectSpecular *= ta * .4; reflectedLight.directDiffuse *= mix(.45, 1., vColor.r);`);
    }
  });
  return m;
}

// ------------------------------------------------- impostor atlas
const VIEWS = 8, CW = 192, CH = 448;
function bakeImpostors(renderer, geos, T, H, Wd) {
  const rows = geos.length, rt = new THREE.WebGLRenderTarget(CW * VIEWS, CH * rows, { count: 2, samples: 0, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 });
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { map: { value: T.frond_d }, tA: { value: T.frond_a }, tN: { value: T.frond_n } },
    vertexShader: `in vec3 color; out vec3 vC, vN; out vec2 vU; void main(){ vC = color; vU = uv; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `precision highp float; in vec3 vC, vN; in vec2 vU; uniform sampler2D map, tA, tN; layout(location=0) out vec4 a; layout(location=1) out vec4 b;
      void main(){ float B = step(.5, vC.g); if (B < .5 && texture(tA, vU, -1.).g < .4) discard; vec3 g = texture(map, vU).rgb; g = mix(vec3(dot(g, vec3(.33))), g, .78) * vec3(.74,.75,.64) * vC.r; float s = B > .5 ? .2 : texture(tN, vU).b * (gl_FrontFacing ? 1. : smoothstep(.35, .85, texture(tN, vU).b) * .62) * smoothstep(.10, .40, vC.r);
        if (B > .5) g = vec3(.05,.04,.035); vec3 c = mix(g, vec3(.80,.85,.93) * mix(.55, 1., vC.r), s); a = vec4(sqrt(c), 1.); b = vec4(normalize(vN) * .5 + .5, vC.r); }`
  });
  const s = new THREE.Scene(), cam = new THREE.OrthographicCamera(-Wd, Wd, H * 1.02, -.02 * H, -50, 50); const old = renderer.getRenderTarget(), ac = renderer.autoClear;
  renderer.setRenderTarget(rt); renderer.setClearColor(0x0a0c0c, 0); renderer.clear(); renderer.autoClear = false;
  geos.forEach((g, r) => { const m = new THREE.Mesh(g, mat); m.frustumCulled = false; s.add(m); for (let v = 0; v < VIEWS; v++) { const a = v / VIEWS * 6.28318; m.rotation.set(0, -a, 0); m.updateMatrixWorld(); rt.viewport.set(v * CW, r * CH, CW, CH); renderer.setRenderTarget(rt); renderer.render(s, cam); } s.remove(m); });
  rt.viewport.set(0, 0, CW * VIEWS, CH * rows); renderer.setRenderTarget(old); renderer.autoClear = ac; return rt;
}

export class Forest {
  constructor(renderer, T, ground, L, q) {
    this.group = new THREE.Group(); const Hs = 12, Wd = 12 * .30; this.q = q;
    const seeds = [[11, 1], [23, .8], [37, 1.12], [58, .92]]; this.nV = seeds.length;
    const g0 = seeds.map(([s, k]) => spruceGeometry(s, 0, { H: Hs, slim: k })), g1 = seeds.map(([s, k]) => spruceGeometry(s, 1, { H: Hs, slim: k }));
    this.geos = g0; this.D0 = q.treeD0; this.D1 = q.treeD1;
    const rt = bakeImpostors(renderer, g0, T, Hs, Wd); this.rt = rt;
    // ---- placement
    const R = rng(4242); this.near = []; const far = []; this.colliders = [];
    const add = (x, z, s) => { const y = ground.heightAt(x, z) - .15; const t = { x, y, z, s, a: R() * 6.28, v: Math.floor(R() * this.nV), t: R.range(-.02, .02) }; this.near.push(t); return t; };
    const cs = 5.4;
    for (let x = AREA.x0 + 3; x < AREA.x0 + AREA.size - 3; x += cs) for (let z = AREA.z0 + 3; z < AREA.z0 + AREA.size - 3; z += cs) {
      const px = x + R.range(-2.3, 2.3), pz = z + R.range(-2.3, 2.3), t = shoreT(px, pz), rd = ground.roadAt(px, pz); if (t < 5 || rd < 2.6) continue;
      const dv = Math.hypot((px + 5) / 1.12, pz + 12), n = vnoise(px * .022 + 5, pz * .022 + 2); let den = smooth(105, 190, dv) * (.30 + .9 * smooth(.38, .6, n)) + .05 + .22 * smooth(.62, .78, n);
      if (pz < -120) den = Math.max(den, .62 * smooth(.30, .5, n) + .12); if (R() > den) continue;
      if (Math.hypot(px - SQUARE.x, pz - SQUARE.z) < 24 || Math.hypot(px - CHURCH.x, pz - CHURCH.z) < 21 || Math.hypot(px - VIEW.x, pz - VIEW.z) < 15) continue;
      if (Math.abs(px - VIEW.x) < 44 && pz < -122 && pz > -226 && R() < .9) continue; // keep the lookout's view open
      if (L.riverDist(px, pz) < 1.5) continue; const s = R.range(.62, 1.28) * (R() < .16 ? .5 : 1); const cr = 12 * s * .2;
      if (L.houses.some(h => { const c = Math.cos(h.rot), q = Math.sin(h.rot), dx = px - h.x, dz = pz - h.z; return Math.hypot(Math.max(0, Math.abs(dx * c - dz * q) - h.w / 2 - 1.4), Math.max(0, Math.abs(dx * q + dz * c) - h.d / 2 - 1.4)) < cr * .8; })) continue;
      if (rd < cr * .55 + .6 || L.lamps.some(l => Math.hypot(l.x - px, l.z - pz) < cr + .6)) continue;
      if (L.carolDist(px, pz) < cr + 2.4) { R(); R(); R(); continue; }
      add(px, pz, s); this.colliders.push({ x: px, z: pz, r: .28 * s + .1, tree: 1 });
    }
    let step = 8.5; for (let r = 230; r < 1750; r += step) { step = 6.4 + r * .0040; const n = Math.floor(6.283 * r / step); for (let i = 0; i < n; i++) {
      const a = (i + R() * .9) / n * 6.283, rr = r + R() * step, x = Math.cos(a) * rr, z = -60 + Math.sin(a) * rr; if (Math.abs(x) < 254 && Math.abs(z + 60) < 254) continue; const t = shoreT(x, z); if (t < 7) continue; const y = baseH(x, z); if (y > 250) continue;
      const den = forestDen(x, z, y, Math.abs(baseH(x + 4, z) - y) + Math.abs(baseH(x, z + 4) - y)); if (R() > den) continue;
      far.push(x, y - .4, z, (.55 + .95 * Math.pow(R(), 1.3)) * (.72 + .5 * den) * (1 + r * .00024), R() * 6.28, Math.floor(R() * this.nV)); } }
    this.near.sort((a, b) => a.x - b.x);
    // ---- near instanced LODs
    this.m0 = treeMaterial(T, { fade: 1, d0: this.D0 }); this.m1 = treeMaterial(T, { fade: 2, d0: this.D0 });
    const max = 700; this.l0 = g0.map(g => this.inst(g, this.m0, max)); this.l1 = g1.map(g => this.inst(g, this.m1, 1400));
    // ---- impostors: near trees beyond D1 (faded in the shader) + everything far
    const all = new Float32Array(this.near.length * 6 + far.length); this.near.forEach((t, i) => all.set([t.x, t.y, t.z, t.s, t.a, t.v], i * 6)); all.set(far, this.near.length * 6);
    const cnt = all.length / 6, ib = new THREE.InstancedInterleavedBuffer(all, 6), g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('iA', new THREE.InterleavedBufferAttribute(ib, 4, 0)); g.setAttribute('iB', new THREE.InterleavedBufferAttribute(ib, 2, 4)); g.instanceCount = cnt;
    const im = new THREE.MeshStandardMaterial({ roughness: .9, side: THREE.DoubleSide, alphaToCoverage: true });
    lit(im, { push: 1.2, wrap: .5, spec: '* 0.', key: 'imp', hook: sh => {
      Object.assign(sh.uniforms, { tC: { value: rt.textures[0] }, tN: { value: rt.textures[1] } });
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 iA; attribute vec2 iB; varying vec2 vIU; varying float vYaw; varying float vFk;`).replace('#include <begin_vertex>', `
        vec2 dc = cameraPosition.xz - iA.xz; float ds = length(dc); vec2 f = dc / max(ds, .01); vec3 rt = vec3(f.y, 0., -f.x);
        vec3 transformed = iA.xyz + rt * position.x * ${Wd.toFixed(2)} * iA.w + vec3(0., (position.y * 1.04 - .02) * ${Hs.toFixed(1)} * iA.w, 0.);
        float camA = atan(f.x, f.y) - iB.x; float vw = mod(floor(camA / 6.28318 * ${VIEWS}. + .5), ${VIEWS}.);
        vIU = vec2((vw + position.x * .5 + .5) / ${VIEWS}., (iB.y + position.y) / ${this.nV}.); vYaw = iB.x; vFk = smoothstep(${(this.D1 - 1.6).toFixed(1)}, ${(this.D1 + 1.6).toFixed(1)}, ds); if (vFk <= 0.) transformed = vec3(0., -9999., 0.);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tC, tN; varying vec2 vIU; varying float vYaw; varying float vFk;')
        .replace('#include <map_fragment>', `vec4 ic = texture2D(tC, vIU, -.5); vec2 dq = fwidth(vIU) * vec2(${CW * VIEWS}., ${CH * 4}.); float ml = max(0., .5 * log2(max(dot(dq, dq), 1e-4)));
          float ia = ic.a * (1. + ml * .30); float hs = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); if (hs >= vFk) discard; ia = clamp((ia - .45) / max(fwidth(ia), .1) + .5, 0., 1.); if (ia < .02) discard;
          vec3 col = ic.rgb / max(ic.a, .05); diffuseColor.rgb = col * col; vec4 in4 = texture2D(tN, vIU, -.5); float tao = in4.a / max(ic.a, .05);`)
        .replace('#include <alphatest_fragment>', 'diffuseColor.a = ia;')
        .replace('#include <normal_fragment_begin>', `vec3 on = normalize(in4.rgb / max(ic.a, .05) * 2. - 1.); float cy = cos(vYaw), sy = sin(vYaw); vec3 wn = vec3(on.x * cy + on.z * sy, on.y, -on.x * sy + on.z * cy); vec3 normal = normalize(mat3(viewMatrix) * wn); vec3 nonPerturbedNormal = normal;`)
        .replace('#include <aomap_fragment>', `float ta = mix(.5, 1.25, tao); reflectedLight.indirectDiffuse *= ta; reflectedLight.indirectSpecular *= .2; reflectedLight.directDiffuse *= mix(.45, 1., tao) * mix(1., .72, smoothstep(100., 500., length(vWp - cameraPosition)));`);
    } });
    this.imp = new THREE.Mesh(g, im); this.imp.frustumCulled = false; this.group.add(this.imp); this.last = new THREE.Vector3(1e9, 0, 0); this.count = cnt;
  }
  inst(g, m, n) { const i = new THREE.InstancedMesh(g, m, n); i.frustumCulled = false; i.castShadow = true; i.receiveShadow = true; i.count = 0; this.group.add(i); return i; }
  update(cam, force) {
    if (!force && cam.distanceToSquared(this.last) < 4) return; this.last.copy(cam); const n0 = this.l0.map(() => 0), n1 = this.l1.map(() => 0), m = this._m || (this._m = new THREE.Matrix4()), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(); const a = this.D0 + 8, b = this.D0 - 8, c = this.D1 + 11;
    for (const t of this.near) { const d = Math.hypot(t.x - cam.x, t.z - cam.z); if (d > c) continue; m.compose(p.set(t.x, t.y, t.z), q.setFromEuler(e.set(t.t, t.a, t.t)), s.setScalar(t.s)); if (d < a && n0[t.v] < 700) this.l0[t.v].setMatrixAt(n0[t.v]++, m); if (d > b && n1[t.v] < 1400) this.l1[t.v].setMatrixAt(n1[t.v]++, m); }
    this.l0.forEach((l, i) => { l.count = n0[i]; l.instanceMatrix.needsUpdate = true; }); this.l1.forEach((l, i) => { l.count = n1[i]; l.instanceMatrix.needsUpdate = true; });
  }
}
