import * as THREE from 'three';
import { G, GLSL_COMMON, lit, Geo, T as MT, TR, rng } from './core.js';
import { pillow } from './houses.js';
import { spruceGeometry, treeMaterial } from './trees.js';

export const WHEEL = { r: .29, x: .60, zf: 1.00, zr: -.98 };

function readBin(buf) {
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 0, 1024))), o = {};
  for (const [k, h] of Object.entries(head)) { const g = new THREE.BufferGeometry(), b = 1024; const pi = new Int16Array(buf, b + h.p, h.nv * 3), pf = new Float32Array(h.nv * 3); for (let i = 0; i < pi.length; i++) pf[i] = pi[i] / 32767 * 1.8; g.setAttribute('position', new THREE.BufferAttribute(pf, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(buf, b + h.n, h.nv * 3), 3, true)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(buf, b + h.i, h.ni), 1)); if (h.m) { const pal = [0, [.40, .012, .010], [.62, .36, .25], [.80, .78, .74], [.42, .012, .010], [.03, .03, .035]], c = new Float32Array(h.nv * 3), m = new Uint8Array(buf, b + h.m, h.nv); for (let i = 0; i < h.nv; i++) c.set(pal[m[i]], i * 3); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); } o[k] = g; }
  return o;
}

// Panel layout in body space, evaluated per pixel so every edge stays razor sharp.
const CAR_MASK = /* glsl */`
varying vec3 vP, vNo;
float lineD(vec2 p, vec2 a, vec2 b){ vec2 d = b - a; return dot(p - a, normalize(vec2(-d.y, d.x))); }
float smx(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return max(a, b) + h * h * k * .25; }
float rbox(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
// negative inside glass
float glassD(vec3 p, vec3 n){
  float d = 1e3; float ax = abs(p.x);
  if (p.y > .80) {
    vec2 q = p.zy; // side: z, y
    float s = smx(smx(-(q.y - .905), q.y - 1.262, .05), smx(lineD(q, vec2(.565, .90), vec2(.255, 1.262)) * -1., lineD(q, vec2(-.935, .90), vec2(-.700, 1.262)), .05), .06);
    float pil = .022 - abs(q.x + .255 + (q.y - .9) * .02); s = max(s, pil); // B pillar
    if (abs(n.x) > .62) d = s;
    float wf = smx(smx(-(p.y - .915), p.y - 1.275, .05), ax - mix(.545, .435, (p.y - .9) / .37), .07); if (n.z > .22 && abs(n.x) <= .72 && p.z > 0.) d = wf;
    float wr = smx(smx(-(p.y - .965), p.y - 1.235, .06), ax - mix(.445, .375, (p.y - .95) / .3), .09); if (n.z < -.22 && abs(n.x) <= .72 && p.z < 0.) d = wr;
  }
  return d;
}
// distance to nearest shut line
float gapD(vec3 p, vec3 n){
  float d = 1e3, ax = abs(p.x);
  if (abs(n.x) > .5 && p.y > .28) { // doors
    float a = p.z - .535 + smoothstep(.62, .30, p.y) * .10, b = p.z + .285; float bot = p.y - .315; float in1 = step(b, 0.); 
    float box = smx(smx(a, -b, .06), -bot, .08); d = min(d, p.y < .93 ? abs(box) : 1e3); }
  if (n.y > .25 && p.z > .3) { float w = mix(.445, .36, smoothstep(.75, 1.45, p.z)); float box = smx(smx(ax - w, -(p.z - .735), .08), p.z - 1.475, .16); d = min(d, abs(box)); }
  if (p.z < -1.0 && n.z < .2) { float box = rbox(vec2(ax, p.y - .565), vec2(.335, .205), .07); d = min(d, abs(box)); }
  return d;
}
`;

export function makeCarMaterials(T, cube) {
  const env = { uCube: { value: cube.texture }, uCubeI: { value: 1 } };
  const mk = (glass) => {
    const m = new THREE.MeshPhysicalMaterial({ color: 0x8a0509, roughness: .38, metalness: 0, clearcoat: 1, clearcoatRoughness: .035, side: glass ? THREE.FrontSide : THREE.DoubleSide, transparent: glass, depthWrite: !glass, envMapIntensity: 1 });
    if (glass) m.color.set(0x05070a);
    lit(m, { push: .75, wrap: .05, key: 'car' + glass, hook: sh => {
      Object.assign(sh.uniforms, env);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP, vNo;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vP = position; vNo = normal;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform samplerCube uCube; uniform float uCubeI; ${CAR_MASK} float gRub, gChr, gDirt;`)
        .replace('#include <map_fragment>', `
          vec3 no = normalize(vNo); float gd = glassD(vP, no); float aa = fwidth(vP.x) + fwidth(vP.y) + fwidth(vP.z); aa = max(aa * .5, .0006);
          ${glass ? 'if (gd > .002) discard;' : 'if (gd < -.001) discard;'}
          gRub = 0.; gChr = 0.; gDirt = 0.;
          ${glass ? '' : `
          if (!gl_FrontFacing) { diffuseColor.rgb = vec3(.030, .024, .020); }
          else {
            gRub = smoothstep(.013 + aa, .013 - aa, gd); gChr = smoothstep(aa, -aa, abs(gd - .0175) - .0042);
            // belt moulding: thin chrome strip with a cream coachline above the sill
            float side = smoothstep(.45, .6, abs(no.x)) * step(abs(vP.z), 1.42); float yb = vP.y - .628 - .012 * cos(vP.z * 1.6);
            float strip = smoothstep(aa, -aa, abs(yb) - .0075) * side; gChr = max(gChr, strip);
            float g = gapD(vP, no); float gap = smoothstep(.0028 + aa, .0028 - aa * .3, g) * min(1., .006 / aa);
            float two = smoothstep(aa, -aa, abs(yb + .040) - .0045) * side; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72,.63,.47), two);
            // engine lid louvres
            float lz = step(vP.z, -1.2) * step(no.z, -.2); vec2 lq = vec2(abs(abs(vP.x) - .135), vP.y - .690); float lv = lz * smoothstep(aa, -aa, rbox(vec2(lq.x, lq.y), vec2(.095, .046), .012)); float sl = abs(fract((vP.y - .690) / .0155) - .5); gap = max(gap, lv * smoothstep(.20, .10, sl));
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.004), gap); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012), gRub * (1. - gChr)); gRub = max(gRub * (1. - gChr), gap);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62,.63,.65), gChr);
            // road salt and spray thrown up behind the wheels
            float n1 = texture2D(uNoise, vP.zy * .9 + vP.x * .2).r, n2 = texture2D(uNoise, vP.zy * 5. + vP.x).g; gDirt = smoothstep(.62, .22, vP.y + (n1 - .5) * .35) * (.35 + .65 * n2) * .75; gDirt = max(gDirt, smoothstep(-1.2, -1.62, vP.z) * smoothstep(.75, .3, vP.y) * n1 * .8);
            float ledge = smoothstep(.86, .98, no.y) * smoothstep(.40, .72, n1 * .6 + n2 * .4) * .8; gDirt = max(gDirt, ledge);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.52,.55,.60), gDirt * .72);
          }`}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness; roughnessFactor = mix(roughnessFactor, .12, gChr); roughnessFactor = mix(roughnessFactor, .85, max(gRub, gDirt));')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gChr;')
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>\n material.clearcoat *= (1. - gRub) * (1. - gDirt * .85) * (1. - gChr); ${glass ? '' : 'if (!gl_FrontFacing) { material.clearcoat = 0.; material.roughness = 1.; }'}`)
        .replace('#include <opaque_fragment>', `
          { vec3 Vw = normalize(cameraPosition - vWp); vec3 Nw = normalize(transpose(mat3(viewMatrix)) * normal); vec3 Rw = reflect(-Vw, Nw); float nv = clamp(dot(Nw, Vw), 0., 1.); float F = .04 + .96 * pow(1. - nv, 5.);
            float k = material.clearcoat; vec3 rc = textureLod(uCube, vec3(-Rw.x, Rw.yz), .6).rgb, rr = textureLod(uCube, vec3(-Rw.x, Rw.yz), 4.2).rgb;
            ${glass ? `float a = clamp(F * 1.0 + .10, 0., 1.); outgoingLight = rc * F * uCubeI / a * 1.1 + totalSpecular / a; diffuseColor.a = a;` : `outgoingLight += rc * F * k * uCubeI + rr * diffuseColor.rgb * .22 * k * uCubeI + rc * vec3(.75,.76,.78) * gChr * uCubeI;`} }
          #include <opaque_fragment>`);
    } }); return m;
  };
  const chrome = lit(new THREE.MeshStandardMaterial({ color: 0xc4c7cc, metalness: 1, roughness: .13 }), { push: .7, key: 'chrome', hook: sh => { Object.assign(sh.uniforms, env); sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform samplerCube uCube; uniform float uCubeI;').replace('#include <opaque_fragment>', `{ vec3 Vw = normalize(cameraPosition - vWp); vec3 Nw = normalize(transpose(mat3(viewMatrix)) * normal); vec3 Rw = reflect(-Vw, Nw); outgoingLight += textureLod(uCube, vec3(-Rw.x, Rw.yz), 1.2).rgb * vec3(.72,.73,.75) * uCubeI; }\n#include <opaque_fragment>`); } });
  return { paint: mk(false), glass: mk(true), chrome };
}

export async function buildCar(T, cube, buf) {
  const parts = readBin(buf), M = makeCarMaterials(T, cube), car = new THREE.Group(), body = new THREE.Group(); car.add(body); const sh = (m, c = true, r = true) => { m.castShadow = c; m.receiveShadow = r; return m; };
  body.add(sh(new THREE.Mesh(parts.body, M.paint))); const gl = new THREE.Mesh(parts.body, M.glass); gl.renderOrder = 5; body.add(gl);
  const { snowCapMaterial } = await import('./materials.js'); const snowM = snowCapMaterial(T, { wrap: .3 });
  const localSnow = lit(new THREE.MeshStandardMaterial({ color: 0xccd9ec, roughness: .8 }), { push: .6, wrap: .3, spec: '*.4', key: 'csnow', hook: s => { s.uniforms.tSnowN = { value: T.snow_n }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP; uniform sampler2D tSnowN;').replace('#include <normal_fragment_maps>', `vec3 Nq = normalize(transpose(mat3(viewMatrix)) * normal); vec2 dn = (texture2D(tSnowN, vP.xz * 1.1).rg - .5) * 1.1 + (texture2D(tSnowN, vP.xz * 4.3).rg - .5) * .5; Nq = normalize(Nq + vec3(dn.x, 0., dn.y)); normal = normalize(mat3(viewMatrix) * Nq);`); } });
  body.add(sh(new THREE.Mesh(parts.snow, localSnow)));
  const cloth = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85 }), { push: .8, wrap: .4, key: 'cloth' }); const santa = sh(new THREE.Mesh(parts.santa, cloth), false); body.add(santa);
  { const X = .265, Z = -.16, f = new Geo(), s = new THREE.SphereGeometry(1, 14, 10), e = (x, y, z, a, b, c, col, rz = 0) => { f.col = col; f.add(s, TR(X + x, y, Z + z, 0, 0, rz, [a, b, c])); }; // face: cheeks, nose, eyes, brows, spectacles
    e(0, 1.028, .158, .025, .023, .025, [.62, .20, .14]); for (const q of [-1, 1]) { e(q * .052, 1.022, .118, .026, .021, .020, [.60, .22, .16]); e(q * .036, 1.052, .131, .0135, .0135, .010, [.75, .72, .68]); e(q * .035, 1.052, .1385, .0075, .0080, .006, [.015, .012, .012]); e(q * .040, 1.077, .134, .028, .0085, .012, [.82, .80, .76], -q * .22); f.col = [.55, .40, .14]; f.add(new THREE.TorusGeometry(.024, .0022, 6, 22), MT(X + q * .037, 1.048, Z + .155)); f.col = [.03, .02, .02]; }
    f.col = [.55, .40, .14]; f.box(X, 1.050, Z + .158, .026, .003, .003); santa.add(new THREE.Mesh(f.build(), cloth)); }

  // ---- hard parts, merged per material
  const g = { chrome: new Geo(), dark: new Geo(), wood: new Geo(), leather: new Geo(), red: new Geo(), plate: new Geo(), gift: new Geo(), ribbon: new Geo(), cream: new Geo() }; const cyl = (a, b, h, n = 24, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open); const lathe = (pts, n = 32) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), n); const tube = (pts, r, n = 40, rs = 8) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), n, r, rs);
  // bumpers: a flattened chrome blade with rounded overriders
  const blade = (sgn, y, z, w) => { const sec = []; for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI; sec.push([Math.sin(a) * .032, Math.cos(a) * .047]); } const n = 34, b = g.chrome.p.length / 3; for (let k = 0; k <= n; k++) { const s = k / n * 2 - 1, x = s * w, zz = z - sgn * (.30 * Math.pow(Math.abs(s), 3.2) + .02 * s * s), dz = -sgn * (.96 * Math.sign(s) * Math.pow(Math.abs(s), 2.2) + .04 * s) / w, l = Math.hypot(1, dz), nx = -dz / l * sgn, nz = 1 / l * sgn; const e = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(s), 14))); for (const [o, v] of sec) g.chrome.vert(x + nx * o * e, y + v * e, zz + nz * o * e, nx * o * 2.2, v, nz * o * 2.2, 0, 0); } for (let k = 0; k < n; k++) for (let i = 0; i < 10; i++) { const a = b + k * 11 + i; sgn > 0 ? g.chrome.i.push(a, a + 1, a + 11, a + 1, a + 12, a + 11) : g.chrome.i.push(a, a + 11, a + 1, a + 1, a + 11, a + 12); } for (const s of [-1, 1]) { g.chrome.add(new THREE.SphereGeometry(1, 16, 12), MT(s * .30, y + .015, z + sgn * .03, 0, [.026, .072, .034])); g.dark.box(s * .38, y, z - sgn * .08, .04, .04, .2); } };
  blade(1, .345, 1.635, .665); blade(-1, .355, -1.640, .665);
  // headlamps
  const lampMats = []; for (const s of [-1, 1]) { const m = TR(s * .468, .636, 1.568, -.04, s * .03, 0); g.chrome.add(new THREE.TorusGeometry(.112, .0135, 12, 40), m); const refl = lathe([[.015, -.05], [.06, -.035], [.095, -.008], [.108, .004]], 32); refl.rotateX(Math.PI / 2); g.chrome.add(refl, m); g.chrome.add(new THREE.TorusGeometry(.0, .0, 3, 3), m);
    g.chrome.add(new THREE.SphereGeometry(1, 16, 10), MT(s * .47, .455, 1.56, 0, [.040, .040, .02])); }
  // tail lamps
  for (const s of [-1, 1]) { const m = TR(s * .505, .585, -1.535, .10, Math.PI - s * .32, 0); g.chrome.add(new THREE.SphereGeometry(1, 20, 14), m.clone().multiply(MT(0, 0, 0, 0, [.050, .092, .026]))); }
  // badge, nose trim, handles, mirrors, wipers, exhaust, aerial
  g.chrome.add(tube([[-.20, .555, 1.628], [-.06, .575, 1.642], [0, .582, 1.645], [.06, .575, 1.642], [.20, .555, 1.628]], .008), MT(0, 0, 0)); g.red.add(cyl(.032, .032, .012, 24), TR(0, .582, 1.645, Math.PI / 2, 0, 0)); g.chrome.add(new THREE.TorusGeometry(.033, .005, 8, 28), MT(0, .582, 1.650));
  for (const s of [-1, 1]) { g.chrome.add(tube([[s * .688, .735, -.21], [s * .712, .738, -.19], [s * .712, .738, -.10], [s * .690, .735, -.08]], .009, 16), MT(0, 0, 0)); g.chrome.add(tube([[s * .60, .90, .50], [s * .66, .945, .51], [s * .70, .97, .50]], .006, 10), MT(0, 0, 0)); g.chrome.add(new THREE.SphereGeometry(1, 18, 12), MT(s * .715, .985, .495, 0, [.056, .040, .020])); g.dark.add(tube([[s * .10 + .16, .902, .745], [s * .10 + .02, .945, .708], [s * .10 - .12, .985, .668]], .006, 10), MT(0, 0, 0)); }
  const ex = cyl(.022, .022, .16, 16, true); ex.rotateX(Math.PI / 2); g.chrome.add(ex, MT(-.32, .235, -1.60)); g.chrome.add(tube([[-.56, .86, .62], [-.60, 1.15, .50], [-.63, 1.42, .38]], .0028, 10, 5), MT(0, 0, 0));
  g.dark.box(0, .24, 0, 1.1, .05, 2.5); g.dark.add(cyl(.05, .05, .5, 14), TR(-.2, .24, -1.38, 0, 0, Math.PI / 2));
  // plates
  g.plate.quad([.225, .400, -1.690], [-.225, .400, -1.690], [-.225, .500, -1.672], [.225, .500, -1.672], [[0, 0], [1, 0], [1, 1], [0, 1]]); g.plate.quad([-.17, .235, 1.665], [.17, .235, 1.665], [.17, .300, 1.665], [-.17, .300, 1.665], [[0, 0], [1, 0], [1, 1], [0, 1]]); g.dark.box(0, .45, -1.665, .47, .115, .02); g.dark.box(0, .267, 1.655, .36, .08, .015); g.chrome.box(0, .522, -1.67, .16, .022, .04);
  // cabin: seats, dash, wheel
  for (const s of [-1, 1]) { const L = g.leather; L.col = [.30, .055, .035]; L.add(new THREE.SphereGeometry(1, 18, 12), MT(s * .265, .52, -.14, 0, [.235, .10, .26])); L.add(new THREE.SphereGeometry(1, 18, 12), TR(s * .265, .74, -.40, -.16, 0, 0, [.225, .30, .085])); } g.leather.col = [.28, .05, .03]; g.leather.add(new THREE.SphereGeometry(1, 18, 12), TR(0, .72, -.86, -.25, 0, 0, [.50, .25, .09])); g.leather.box(0, .56, -.70, 1.0, .12, .35); g.cream.box(0, .83, .50, 1.08, .13, .12); g.chrome.add(new THREE.TorusGeometry(.055, .006, 8, 24), TR(.265, .87, .435, -.3, Math.PI, 0)); const sw = new THREE.Group(); const swm = new THREE.Mesh(new THREE.TorusGeometry(.150, .010, 10, 36), lit(new THREE.MeshStandardMaterial({ color: 0xc9b896, roughness: .4 }), { key: 'sw' })); sw.add(swm); const sp = new THREE.Mesh(cyl(.006, .006, .29, 6), M.chrome); sp.rotation.z = Math.PI / 2; sw.add(sp); sw.position.set(.265, .865, .345); sw.rotation.set(-.42, 0, 0); body.add(sw);

  // ---- roof rack: chrome tube frame, ash slats
  const ry = 1.415; for (const s of [-1, 1]) { g.chrome.add(tube([[s * .44, ry + .055, .20], [s * .44, ry + .055, -.80]], .010, 4), MT(0, 0, 0)); g.chrome.add(tube([[s * .44, ry, .20], [s * .44, ry, -.80]], .010, 4), MT(0, 0, 0)); for (const z of [.09, -.24, -.56]) { g.chrome.add(tube([[s * .515, 1.262, z], [s * .50, 1.36, z], [s * .44, ry, z]], .009, 10), MT(0, 0, 0)); g.chrome.box(s * .44, ry + .028, z, .010, .06, .010); } } for (const z of [.20, -.80]) { g.chrome.add(tube([[-.44, ry + .055, z], [.44, ry + .055, z]], .010, 4), MT(0, 0, 0)); g.chrome.add(tube([[-.44, ry, z], [.44, ry, z]], .010, 4), MT(0, 0, 0)); } for (let i = 0; i < 6; i++) { g.wood.box(-.36 + i * .144, ry + .012, -.30, .062, .018, 1.00, { grain: 'z' }); }
  // ---- presents
  const R = rng(21), gifts = new THREE.Group(); body.add(gifts); const papers = [[.52, .02, .025], [.035, .20, .09], [.74, .66, .50], [.03, .09, .26], [.60, .36, .06], [.36, .02, .06]], ribs = [[.80, .62, .25], [.75, .05, .04], [.55, .02, .02], [.82, .80, .76], [.78, .74, .68], [.80, .62, .25]]; const giftMat = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .42 }), { push: .7, key: 'gift', hook: s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ = uv;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vQ;').replace('#include <color_fragment>', `#include <color_fragment>\n { float k = step(.5, fract(vColor.b * 37.)); vec2 q = vQ * 13.; float d = length(fract(q + vec2(step(1., mod(q.y, 2.)) * .5, 0.)) - .5); float fw = fwidth(q.x) + fwidth(q.y); float st = smoothstep(fw * .5, -fw * .5, d - .16) * smoothstep(1.2, .4, fw); float ln = smoothstep(.30, .34, abs(fract((q.x + q.y) * .5) - .5)); diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(.78,.72,.6), .8), mix(st, ln * .5, k)); }`); } });
  const ribMat = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .28, side: THREE.DoubleSide }), { push: .7, key: 'rib' });
  const makeGift = (sx, sy, sz, ci) => { const q = new Geo(), r = new Geo(); q.col = papers[ci % 6]; const b = .008; q.box(0, sy / 2, 0, sx, sy, sz, { off: .01 }); r.col = ribs[ci % 6]; const w = .028; r.box(0, sy / 2, 0, w, sy + .005, sz + .005); r.box(0, sy / 2, 0, sx + .005, sy + .005, w); const lp = new THREE.TorusGeometry(.045, .012, 6, 18); for (const s of [-1, 1]) { r.add(lp, TR(s * .040, sy + .026, 0, 0, .3 * s, s * .55, [1.2, .72, 1])); } r.add(new THREE.SphereGeometry(.017, 8, 6), MT(0, sy + .014, 0)); for (const s of [-1, 1]) { const m = TR(s * .05, sy + .006, .035 * s, 0, .8 * s, 0); q.col = q.col; r.setMatrix(m); r.box(0, 0, 0, .09, .003, .020); r.setMatrix(new THREE.Matrix4()); } const o = new THREE.Group(); o.add(sh(new THREE.Mesh(q.build(), giftMat)), sh(new THREE.Mesh(r.build(), ribMat))); return o; };
  // stacked arrangement: x, z, size, yaw; top row last so they disappear from the top
  const y0 = ry + .022; const slots = [[-.28, -.62, .27, .19, .30, .06], [.02, -.64, .25, .24, .26, -.05], [.29, -.60, .23, .17, .32, .04], [-.29, -.27, .25, .23, .28, -.07], [.02, -.31, .28, .17, .30, .05], [.30, -.24, .24, .21, .27, -.04], [-.27, .07, .28, .16, .26, .05], [-.24, -.60, .20, .15, .21, .35, .19], [.06, -.63, .19, .13, .20, -.3, .24], [.28, -.58, .17, .15, .20, .2, .17], [-.02, -.32, .22, .15, .20, .4, .17], [-.29, -.27, .17, .13, .18, -.25, .23]];
  const giftList = slots.map((s, i) => { const o = makeGift(s[2], s[3], s[4], i); o.position.set(s[0], y0 + (s[6] || 0), s[1]); o.rotation.y = s[5]; gifts.add(o); return o; });
  // little strapped-down spruce, lying along the right-hand side with its tip over the bonnet edge
  { const tg = spruceGeometry(77, 0, { H: 12, slim: .78 }), tm = treeMaterial(T, {}); const t = sh(new THREE.Mesh(tg, tm)); t.scale.set(.112, .118, .112); t.rotation.set(Math.PI / 2 - .05, 0, 0); t.position.set(.14, y0 + .10, -.16 - .0); t.scale.multiplyScalar(.78); t.position.z = -.35; body.add(t); t.visible = false; car.tree = t; }

  const add = (geo, mat, c = true) => { if (geo.p.length) { const m = sh(new THREE.Mesh(geo.build(), mat), c); body.add(m); return m; } }; add(g.chrome, M.chrome);
  add(g.dark, lit(new THREE.MeshStandardMaterial({ color: 0x0a0a0b, roughness: .7 }), { key: 'dk' })); add(g.wood, lit(new THREE.MeshStandardMaterial({ color: 0x8a5a2c, map: T.planksH_d, roughness: .55 }), { key: 'wd' })); add(g.leather, lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .5 }), { key: 'lea' }), false); add(g.red, lit(new THREE.MeshStandardMaterial({ color: 0x7a0406, roughness: .25 }), { key: 'red' })); add(g.cream, lit(new THREE.MeshStandardMaterial({ color: 0xb9a988, roughness: .4 }), { key: 'cr' }), false);
  { const c = document.createElement('canvas'); c.width = 512; c.height = 116; const x = c.getContext('2d'); x.fillStyle = '#ddd9cc'; x.fillRect(0, 0, 512, 116); x.strokeStyle = '#1a1a1a'; x.lineWidth = 5; x.strokeRect(6, 6, 500, 104); x.fillStyle = '#16213f'; x.fillRect(9, 9, 48, 98); x.fillStyle = '#eee'; x.font = 'bold 30px Arial'; x.textAlign = 'center'; x.fillText('NP', 33, 92); x.fillStyle = '#161616'; x.font = 'bold 82px "Arial Narrow", Arial'; x.fillText('SANTA 24', 284, 87); const pt = new THREE.CanvasTexture(c); pt.colorSpace = THREE.SRGBColorSpace; pt.anisotropy = 8; add(g.plate, lit(new THREE.MeshStandardMaterial({ map: pt, roughness: .5, emissive: 0xffd9a0, emissiveMap: pt, emissiveIntensity: .10 }), { key: 'plt' })); }
  // lenses
  const lensM = new THREE.ShaderMaterial({ uniforms: { ...G, uOn: { value: 1 } }, vertexShader: `varying vec3 vN, vV; varying vec2 vU; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = -mv.xyz; vU = position.xy; gl_Position = projectionMatrix * mv; }`, fragmentShader: `uniform float uOn; varying vec3 vN, vV; varying vec2 vU; void main(){ vec3 V = normalize(vV); float f = max(dot(normalize(vN), V), 0.); float r = length(vU) / .108; float flute = .80 + .20 * sin(vU.x * 520.); vec3 c = vec3(1., .80, .50) * (.55 + 6.5 * exp(-r * r * 5.) + 1.2 * (1. - r)) * flute * (.35 + 1.4 * pow(f, 3.)) * uOn; c += vec3(.02,.025,.035); gl_FragColor = vec4(c, 1.); }` });
  for (const s of [-1, 1]) { const dome = new THREE.SphereGeometry(.21, 28, 10, 0, 6.2832, 0, .54); dome.rotateX(Math.PI / 2); dome.translate(0, 0, -.180); const l = new THREE.Mesh(dome, lensM); l.position.set(s * .468, .636, 1.570); l.rotation.set(-.04, s * .03, 0); body.add(l); }
  const tailM = new THREE.ShaderMaterial({ uniforms: { uB: { value: .5 }, uR: { value: 0 } }, vertexShader: `varying vec3 vN, vV, vP; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = -mv.xyz; vP = position; gl_Position = projectionMatrix * mv; }`, fragmentShader: `uniform float uB, uR; varying vec3 vN, vV, vP; void main(){ float f = max(dot(normalize(vN), normalize(vV)), 0.); float rib = .75 + .25 * sin(vP.y * 60.); vec3 c; if (vP.y > .30) c = vec3(.9,.30,.02) * (.10 + .10 * f); else if (vP.y > -.42) { float h = length(vP.xy - vec2(0., -.06)); c = vec3(1.,.022,.012) * (.10 + uB * (1.3 + 5. * exp(-h * h * 9.))) * rib; } else c = mix(vec3(.10,.09,.08), vec3(2.4,2.1,1.7), uR); c += pow(1. - f, 4.) * .08; if (abs(vP.y - .30) < .025 || abs(vP.y + .42) < .025) c *= .15; gl_FragColor = vec4(c, 1.); }` });
  for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), tailM); l.applyMatrix4(TR(s * .505, .585, -1.543, .10, Math.PI - s * .32, 0).multiply(MT(0, 0, .006, 0, [.040, .080, .030]))); body.add(l); }

  // ---- wheels: tyre with blocky winter tread, cream steel rim, chrome cap
  const tyre = new Geo(), rim = new Geo(), cap = new Geo(); { const r = WHEEL.r, w = .078; const pr = lathe([[.185, -w * .80], [.215, -w * .98], [.250, -w], [.272, -w * .92], [.284, -w * .74], [.286, 0], [.284, w * .74], [.272, w * .92], [.250, w], [.215, w * .98], [.185, w * .80]], 48); pr.rotateZ(Math.PI / 2); tyre.add(pr, MT(0, 0, 0)); for (let i = 0; i < 40; i++) for (const s of [-1, 1]) { const a = (i + (s > 0 ? .5 : 0)) / 40 * 6.2832; const m = new THREE.Matrix4().makeRotationX(a).multiply(TR(s * .036, .287, 0, 0, s * .30, 0)); tyre.setMatrix(m); tyre.box(0, 0, 0, .060, .011, .027); tyre.setMatrix(new THREE.Matrix4()); } const rl = lathe([[.0, .012], [.05, .016], [.095, .030], [.120, .010], [.150, .018], [.172, .044], [.188, .056], [.193, .050]], 40); rl.rotateZ(-Math.PI / 2); rim.col = [.66, .58, .43]; rim.add(rl, MT(0, 0, 0)); for (let i = 0; i < 12; i++) { const a = i / 12 * 6.2832; const h = new THREE.CylinderGeometry(.0125, .0125, .004, 10); h.rotateZ(Math.PI / 2); rim.col = [.01, .01, .01]; rim.add(h, MT(.0185, Math.cos(a) * .135, Math.sin(a) * .135)); } const cl = lathe([[.090, .018], [.086, .026], [.076, .034], [.055, .056], [.025, .068], [0, .070]], 32); cl.rotateZ(-Math.PI / 2); cap.add(cl, MT(0, 0, 0)); }
  const tg = tyre.build(), rg = rim.build(), cg = cap.build(), tyreM = lit(new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: .85 }), { key: 'tyre', push: .7, hook: s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <map_fragment>', `{ float r = length(vP.yz); float n = texture2D(uNoise, vec2(atan(vP.y, vP.z) * .6, vP.x * 4.)).g; float s = smoothstep(.50, .62, n) * smoothstep(.25, .28, r) * .75; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.6,.65,.72), s); }`); } }), rimM = lit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .35, side: THREE.DoubleSide }), { key: 'rim', push: .7 });
  const wheels = []; for (const [sx, z, f] of [[1, WHEEL.zf, 1], [-1, WHEEL.zf, 1], [1, WHEEL.zr, 0], [-1, WHEEL.zr, 0]]) { const st = new THREE.Group(), sp = new THREE.Group(); st.add(sp); sp.add(sh(new THREE.Mesh(tg, tyreM)), sh(new THREE.Mesh(rg, rimM)), sh(new THREE.Mesh(cg, M.chrome), false)); st.position.set(sx * WHEEL.x, WHEEL.r, z); if (sx < 0) sp.userData.flip = 1; car.add(st); wheels.push({ st, sp, front: f, sx, z }); }

  return { car, body, wheels, gifts: giftList, steering: sw, tailM, lensM, mats: M, makeGift, santa, tree: car.tree };
}
