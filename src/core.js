// Shared helpers, global uniforms and the shader patch that every lit material goes through.
import * as THREE from 'three';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));

export function rng(seed) {
  let a = seed | 0;
  const f = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (lo, hi) => lo + (hi - lo) * f();
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  return f;
}

const P = new Float32Array(65536);
{ const r = rng(1234); for (let i = 0; i < P.length; i++) P[i] = r(); }
const h2 = (i, j) => P[((i * 73 + 17) ^ (j * 7919 + (i << 7))) & 65535];
export function vnoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j;
  u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10);
  return lerp(lerp(h2(i, j), h2(i + 1, j), u), lerp(h2(i, j + 1), h2(i + 1, j + 1), u), v);
}
export function fbm(x, y, o = 5, g = 0.5) {
  let s = 0, a = 1, n = 0;
  for (let k = 0; k < o; k++) { s += a * vnoise(x, y); n += a; a *= g; const t = x * 1.6 - y * 1.2; y = x * 1.2 + y * 1.6 + 13.7; x = t + 5.3; }
  return s / n;
}

// The detailed play area: a 512 m square. Terrain, light field and masks all share this mapping.
export const AREA = { x0: -256, z0: -316, size: 512 };

export const MOON_DIR = new THREE.Vector3(-0.60, 0.50, 0.62).normalize(); // towards the moon

// Global uniforms, shared by reference with every patched material.
export const G = {
  uTime: { value: 0 },
  uTerrain: { value: null },   // rg = normal.xz, b = height, a = ambient occlusion
  uMask: { value: null },      // r = distance to road, g = distance to river, b = square, a = extra
  uLfA: { value: null }, uLfB: { value: null },
  uLfGain: { value: 1 },
  uMoonDir: { value: MOON_DIR },
  uFogCol: { value: new THREE.Color(0.020, 0.040, 0.092) },
  uFogMoon: { value: new THREE.Color(0.075, 0.105, 0.17) },
  uFogDen: { value: 0.00105 },
  uNoise: { value: null },
  uSnowAmt: { value: 1 },
  uCarPos: { value: new THREE.Vector3() }, uCarRot: { value: new THREE.Vector2(0, 1) }, uCarSh: { value: new THREE.Vector3(1, 1, 0) }, // contact shadow: car or sleigh floor, wheels, feet
};

export const GLSL_COMMON = /* glsl */`
#ifndef GCOMMON
#define GCOMMON
uniform float uTime;
uniform sampler2D uTerrain, uMask, uLfA, uLfB, uNoise;
uniform float uLfGain, uFogDen;
uniform vec3 uMoonDir, uFogCol, uFogMoon;
const vec3 AREA0 = vec3(${AREA.x0.toFixed(1)}, ${AREA.z0.toFixed(1)}, ${(1 / AREA.size).toFixed(9)});
vec2 areaUv(vec2 xz){ return (xz - AREA0.xy) * AREA0.z; }
float inArea(vec2 uv){ vec2 e = smoothstep(0.5, 0.485, abs(uv - 0.5)); return e.x * e.y; }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 hash33(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
// Exponential height fog, integrated along the view ray, with a glow toward the moon.
vec3 applyFog(vec3 col, vec3 wp, vec3 cam){
  vec3 d = wp - cam; float dist = length(d); vec3 rd = d / max(dist, 1e-3);
  float k = 0.0085;
  float h = k * d.y;
  float integ = abs(h) > 1e-3 ? (1.0 - exp(-h)) / h : 1.0;
  float od = uFogDen * exp(-k * max(cam.y, 0.0)) * dist * integ;
  float f = 1.0 - exp(-od);
  float m = pow(max(dot(rd, uMoonDir), 0.0), 6.0);
  vec3 fc = mix(uFogCol, uFogMoon, m * .7);
  // the village warms the haze above it
  vec2 q = wp.xz - vec2(-5.0, -10.0);
  fc += vec3(.050, .026, .010) * exp(-dot(q, q) / 26000.0) * exp(-max(wp.y - 20., 0.) * .02);
  return mix(col, fc, f);
}
// things standing between the camera and the car turn see-through
uniform vec3 uCarPos;
float camFade(vec3 p){ vec3 ab = uCarPos + vec3(0., .85, 0.) - cameraPosition; float L = length(ab); if (L > 13.) return 1.; float t = dot(p - cameraPosition, ab) / (L * L); if (t < -.1 || t > .86) return 1.; return mix(.10, 1., smoothstep(.40, 1.05, length(p - cameraPosition - ab * clamp(t, 0., 1.)))); }
struct LField { vec3 E; vec3 L; float dir; };
LField sampleField(vec3 wp, vec3 N, float push){
  vec2 uv = areaUv(wp.xz + N.xz * push);
  vec4 A = texture2D(uLfA, uv), B = texture2D(uLfB, uv);
  float hgt = wp.y - texture2D(uTerrain, uv).b;
  LField f;
  f.E = A.rgb * exp(-max(hgt - 3.4, 0.0) * .30) * uLfGain * inArea(uv);
  float pk = max(f.E.r, 1e-4); f.E *= pk / (pk + .55) * 1.12; f.E = mix(dot(f.E, vec3(.40, .45, .15)) * vec3(.96, .99, 1.12), f.E, smoothstep(.15, 2.2, pk)); // keep pools of light, drop the thin brown wash between them
  vec3 L = B.xyz / max(B.w, 1e-5); float d = length(L);
  L.y -= abs(L.y) * hgt / 4.2 ;
  f.dir = clamp(d, 0.0, 1.0); f.L = normalize(L + vec3(0.0, 1e-4, 0.0));
  return f;
}
#endif
`;

// World-space position is reconstructed from the view position, so this works for instanced and skinned meshes too.
THREE.ShaderChunk.fog_pars_vertex = `varying vec3 vWp;`;
THREE.ShaderChunk.fog_vertex = `vWp = cameraPosition + transpose(mat3(viewMatrix)) * mvPosition.xyz;`;
THREE.ShaderChunk.fog_pars_fragment = `varying vec3 vWp;\n${GLSL_COMMON}`;
THREE.ShaderChunk.fog_fragment = `gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vWp, cameraPosition);`;

const FIELD_LIGHT = /* glsl */`
{
  vec3 Nw = normalize(transpose(mat3(viewMatrix)) * normal);
  LField lf = sampleField(vWp, Nw, FIELD_PUSH);
  float nl = dot(Nw, lf.L);
  float w = FIELD_WRAP;
  float diff = mix(.55 + .2 * Nw.y, max((nl + w) / ((1. + w) * (1. + w)), 0.0), lf.dir);
  reflectedLight.directDiffuse += lf.E * diff * material.diffuseColor * RECIPROCAL_PI;
  vec3 Lv = normalize(mat3(viewMatrix) * lf.L);
  reflectedLight.directSpecular += lf.E * max(nl, 0.0) * lf.dir * BRDF_GGX(Lv, geometryViewDir, normal, material) FIELD_SPEC;
}
`;

// Patch a MeshStandard/Physical material: light field + fog + optional hook for more edits.
export function lit(mat, { push = 0.5, wrap = 0.0, spec = '', key = '', hook = null } = {}) {
  mat.fog = true;
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, G);
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>',
      '#include <lights_fragment_end>\n' + FIELD_LIGHT.replace('FIELD_PUSH', push.toFixed(3)).replace('FIELD_WRAP', wrap.toFixed(3)).replace('FIELD_SPEC', spec));
    if (hook) hook(sh);
  };
  mat.customProgramCacheKey = () => `lit|${push}|${wrap}|${spec}|${key}`;
  return mat;
}

const loader = new THREE.TextureLoader();
export const texBase = { url: (globalThis.ASSET_URLS ? n => globalThis.ASSET_URLS[n] : n => `assets/tex/${n}.webp`) };
export function tex(name, { srgb = false, repeat = true, aniso = 8 } = {}) {
  return new Promise((res, rej) => loader.load(texBase.url(name), t => {
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = aniso; res(t);
  }, undefined, rej));
}

// Growing geometry buffer used for all procedural building parts.
export class Geo {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.i = []; this.col = [1, 1, 1]; this.m = new THREE.Matrix4(); this.nm = new THREE.Matrix3(); this._v = new THREE.Vector3(); }
  setMatrix(m) { this.m.copy(m); this.nm.getNormalMatrix(m); return this; }
  vert(x, y, z, nx, ny, nz, u, v) {
    const q = this._v.set(x, y, z).applyMatrix4(this.m); this.p.push(q.x, q.y, q.z);
    q.set(nx, ny, nz).applyMatrix3(this.nm).normalize(); this.n.push(q.x, q.y, q.z);
    this.u.push(u, v); this.c.push(...this.col); return this.p.length / 3 - 1;
  }
  // quad a,b,c,d counter-clockwise
  quad(a, b, c, d, uv = null) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1; n = n.map(v => v / l);
    const w = Math.hypot(...e1), h = Math.hypot(...e2);
    uv = uv || [[0, 0], [w, 0], [w, h], [0, h]];
    const k = [a, b, c, d].map((q, i) => this.vert(...q, ...n, ...uv[i]));
    this.i.push(k[0], k[1], k[2], k[0], k[2], k[3]);
  }
  tri(a, b, c, uv) {
    const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1; n = n.map(v => v / l);
    const k = [a, b, c].map((q, i) => this.vert(...q, ...n, ...uv[i])); this.i.push(...k);
  }
  // box from centre and size. grain: which axis planks run along ('x','y','z') -> u follows that axis
  box(cx, cy, cz, sx, sy, sz, { grain = 'auto', off = 0, skip = '' } = {}) {
    const x0 = cx - sx / 2, x1 = cx + sx / 2, y0 = cy - sy / 2, y1 = cy + sy / 2, z0 = cz - sz / 2, z1 = cz + sz / 2;
    if (grain === 'auto') grain = sx >= sy && sx >= sz ? 'x' : sy >= sz ? 'y' : 'z';
    const o = off || (cx * 3.7 + cy * 1.3 + cz * 2.9);
    const f = (a, b, c, d, au, av) => { // au/av = axes names of face
      const flip = au !== grain && av === grain;
      const val = (q, ax) => (ax === 'x' ? q[0] : ax === 'y' ? q[1] : q[2]);
      this.quad(a, b, c, d, [a, b, c, d].map(q => flip ? [val(q, av) + o, val(q, au) + o * .37] : [val(q, au) + o, val(q, av) + o * .37]));
    };
    if (!skip.includes('f')) f([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 'x', 'y');
    if (!skip.includes('b')) f([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], 'x', 'y');
    if (!skip.includes('r')) f([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], 'z', 'y');
    if (!skip.includes('l')) f([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], 'z', 'y');
    if (!skip.includes('t')) f([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], 'x', 'z');
    if (!skip.includes('d')) f([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 'x', 'z');
  }
  // append a three geometry under an extra matrix
  add(g, m = null, uvScale = 1) {
    const base = this.p.length / 3, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, C = g.attributes.color;
    const save = this.m.clone(), sn = this.nm.clone();
    if (m) this.setMatrix(save.clone().multiply(m));
    const keep = this.col;
    for (let i = 0; i < P.count; i++) { if (C) this.col = [C.getX(i), C.getY(i), C.getZ(i)]; this.vert(P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i), U ? U.getX(i) * uvScale : 0, U ? U.getY(i) * uvScale : 0); }
    this.col = keep;
    if (g.index) for (let i = 0; i < g.index.count; i++) this.i.push(base + g.index.getX(i)); else for (let i = 0; i < P.count; i++) this.i.push(base + i);
    this.m.copy(save); this.nm.copy(sn);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
export const T = (x, y, z, ry = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s));
export const TR = (x, y, z, rx, ry, rz, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s));
