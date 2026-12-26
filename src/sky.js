import * as THREE from 'three';
import { G, GLSL_COMMON, MOON_DIR, rng, AREA } from './core.js';
import { LAKE } from './layout.js';

const SKY_GLSL = /* glsl */`
vec3 skyColor(vec3 d, float detail){
  float h = max(d.y, 0.0);
  vec3 zen = vec3(.0050, .0125, .0400), mid = vec3(.0125, .0300, .0830), hor = vec3(.040, .070, .135);
  vec3 c = mix(mid, zen, smoothstep(.10, .80, h)); c = mix(hor, c, smoothstep(-.02, .30, h));
  float m = max(dot(d, uMoonDir), 0.);
  c += vec3(.10, .125, .17) * pow(m, 24.) * .6 + vec3(.035,.05,.085) * pow(m, 4.) * .8;
  if (detail > .5) {
    // milky way
    vec3 ax = normalize(vec3(.35, .42, .84)); float b = dot(d, ax); float band = exp(-b * b * 22.);
    vec2 q = vec2(atan(d.z, d.x) * .8, d.y * 1.4); vec4 n = texture2D(uNoise, q * .6), n2 = texture2D(uNoise, q * 1.9 + .3);
    float dust = smoothstep(.35, .75, n.b * .6 + n2.r * .4);
    c += vec3(.012, .015, .024) * band * (.25 + 1.5 * dust * n2.b) * smoothstep(.05, .4, h) * (1. - smoothstep(.3, .95, m));
    // thin moonlit cirrus
    vec2 p = d.xz / (h + .16); vec4 w = texture2D(uNoise, p * vec2(.045, .11) + uTime * vec2(.00035, .0001)), w2 = texture2D(uNoise, p * vec2(.16, .30) + w.rg * .08 + uTime * .0006);
    float cl = smoothstep(.48, .92, w.b * .62 + w2.r * .42) * smoothstep(.02, .22, h);
    c = mix(c, vec3(.030, .046, .085) + vec3(.30, .33, .38) * pow(m, 9.) * .55, cl * .62);
    // moon
    float ang = acos(clamp(dot(d, uMoonDir), -1., 1.)); float R = .0155;
    if (ang < R * 1.08) {
      vec3 ux = normalize(cross(uMoonDir, vec3(0., 1., 0.))), uy = cross(ux, uMoonDir); vec2 s = vec2(dot(d, ux), dot(d, uy)) / R; float r2 = dot(s, s);
      float lam = sqrt(max(1. - r2, 0.)); float maria = smoothstep(.42, .66, texture2D(uNoise, s * .045 + .37).b); float spk = texture2D(uNoise, s * .16 + .1).g;
      vec3 mo = vec3(1.0, .97, .90) * (1.12 - .46 * maria) * (.86 + .28 * spk) * (.55 + .45 * lam); float edge = smoothstep(1.03, .97, sqrt(r2));
      c = mix(c, mo * 2.4, edge * (1. - cl * .45));
    }
  }
  return c;
}`;

export function makeSky() {
  const g = new THREE.SphereGeometry(6000, 48, 32);
  const mk = detail => new THREE.ShaderMaterial({
    uniforms: { ...G }, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; gl_Position.z = p.w * .999999; }`,
    fragmentShader: `${GLSL_COMMON}\n${SKY_GLSL} varying vec3 vD; void main(){ vec3 d = normalize(vD); vec3 c = skyColor(d, ${detail ? '1.' : '0.'}); ${detail ? '' : 'if (d.y < 0.) c = mix(c, vec3(.040,.058,.100), smoothstep(0., -.15, d.y));'} gl_FragColor = vec4(c, 1.); }`
  });
  const dome = new THREE.Mesh(g, mk(true)); dome.frustumCulled = false; dome.renderOrder = -10;
  const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(g, mk(false)));

  // stars as points: constant pixel size, no shader aliasing
  const R = rng(99), n = 5200, p = [], a = [];
  for (let i = 0; i < n; i++) {
    const y = R() * .98 + .02, t = R() * 6.283, s = Math.sqrt(1 - y * y); p.push(Math.cos(t) * s * 5500, y * 5500, Math.sin(t) * s * 5500);
    const mag = Math.pow(R(), 16), warm = R(); a.push(.10 + .30 * Math.pow(R(), 3) + mag * 2.6, warm, R() * 6.28, 1.0 + mag * 2.0);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); sg.setAttribute('aS', new THREE.Float32BufferAttribute(a, 4));
  const stars = new THREE.Points(sg, new THREE.ShaderMaterial({
    uniforms: { ...G, uPx: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    vertexShader: `attribute vec4 aS; uniform float uPx, uTime; uniform vec3 uMoonDir; varying vec3 vC; void main(){ vec3 d = normalize(position); vec4 q = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = q.xyww; gl_Position.z = q.w * .999998;
      float tw = 1. + .35 * sin(uTime * (1.5 + aS.y * 3.) + aS.z) * (1. - d.y); float ext = smoothstep(.03, .35, d.y); float mg = 1. - .85 * pow(max(dot(d, uMoonDir), 0.), 8.);
      vC = mix(vec3(.65,.78,1.), vec3(1.,.82,.62), aS.y * aS.y) * aS.x * tw * ext * mg * .75; gl_PointSize = aS.w * uPx * 1.35; }`,
    fragmentShader: `varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * exp(-r * r * 4.5), 1.); }`
  }));
  stars.frustumCulled = false; stars.renderOrder = -9;
  return { dome, stars, envScene };
}

// ------------------------------------------------------------ lake
export class Lake {
  constructor(renderer, T, scale = .5) {
    this.scale = scale; this.rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 0 }); this.rt.texture.generateMipmaps = false;
    this.cam = new THREE.PerspectiveCamera(); this.mat4 = new THREE.Matrix4();
    const g = new THREE.CircleGeometry(1, 96); g.rotateX(-Math.PI / 2); g.scale(LAKE.rx + 40, 1, LAKE.rz + 40); g.translate(LAKE.x, 0, LAKE.z);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...G, tRef: { value: this.rt.texture }, uM: { value: this.mat4 }, tSnowN: { value: T.snow_n }, uMoonE: { value: 1 } },
      vertexShader: `uniform mat4 uM; varying vec4 vR; varying vec3 vWp; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vWp = w.xyz; vR = uM * w; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `${GLSL_COMMON}\n${SKY_GLSL}
        varying vec4 vR; varying vec3 vWp; uniform sampler2D tRef, tSnowN; uniform float uMoonE;
        vec2 wave(vec2 p, float d){
          vec2 n = vec2(0.); float t = uTime;
          n += (texture2D(uNoise, p * .013 + t * vec2(.0031, .0017)).rg - .5) * .9;
          n += (texture2D(uNoise, p * .047 + t * vec2(-.006, .0047)).gr - .5) * .8;
          n += (texture2D(uNoise, p * .19 + t * vec2(.017, -.011)).rg - .5) * .55 * smoothstep(160., 20., d);
          return n;
        }
        void main(){
          vec3 V = cameraPosition - vWp; float d = length(V); V /= d;
          vec2 w = wave(vWp.xz, d); float calm = .55 + .45 * texture2D(uNoise, vWp.xz * .0035 + uTime * .0004).b;
          vec3 N = normalize(vec3(w.x * .085 * calm, 1., w.y * .085 * calm)); float nv = clamp(dot(N, V), .001, 1.);
          float F = .045 + .955 * pow(1. - nv, 5.);
          vec2 uv = vR.xy / vR.w; float str = clamp(18. / d, .04, 1.);
          vec3 r = vec3(0.); float ws = 0.;
          // vertical smear: many small wave facets stretch lights into columns
          for (int i = -3; i <= 3; i++) { float k = float(i) / 3.; float q = exp(-k * k * 2.2); vec2 o = vec2(N.x * .25, abs(N.z) * .3 + k * .034 * calm) * (.35 + str * .65); vec2 s = clamp(uv + o, .002, .998); r += texture2D(tRef, s).rgb * q; ws += q; } r = min(r / ws, vec3(.75, .82, .95));
          vec3 deep = vec3(.0018, .0052, .0100);
          vec3 c = mix(deep, r, F);
          vec3 H = normalize(V + uMoonDir); vec3 Ng = normalize(vec3(w.x * .20, 1., w.y * .20)); float gl = min(pow(max(dot(Ng, H), 0.), 420.) * 5., 1.8) * (.35 + .65 * smoothstep(.45, .62, texture2D(uNoise, vWp.xz * .9 + uTime * .05).r)) + pow(max(dot(Ng, H), 0.), 90.) * .30; c += vec3(.8,.88,1.) * gl * F * 2.2;
          // ice shelf along the shore, dusted with snow, broken outer edge
          vec2 auv = areaUv(vWp.xz); float ar = inArea(auv); float t = texture2D(uMask, auv).a; vec4 n1 = texture2D(uNoise, vWp.xz * .018), n2 = texture2D(uNoise, vWp.xz * .09);
          vec4 n3 = texture2D(uNoise, vWp.xz * .41); float edge = t + 8. + (n1.b - .5) * 22. + (n2.r - .5) * 6. + (n3.g - .5) * 1.5 * smoothstep(120., 20., d); float fw = max(fwidth(edge), .06); float ice = smoothstep(-fw, fw, edge) * ar;
          float floe = smoothstep(.60, .63, n2.g + (n1.r - .5) * .3) * smoothstep(-16., -4., edge) * ar; ice = max(ice, floe * .92);
          if (ice > .001) {
            float th = max(edge, floe * 2.4 - 1.); float dust = smoothstep(.7, 4.6, th + (n2.g - .5) * 5. + (n3.r - .5) * 2.4); dust = max(dust, smoothstep(-5., -1.5, t)); float slush = smoothstep(0., 1.6, th + (n3.b - .5) * 1.2);
            vec2 dn = (texture2D(tSnowN, vWp.xz * .22).rg - .5) * .7; vec3 Ni = normalize(vec3(dn.x, 1., -dn.y)); LField lf = sampleField(vWp, Ni, 0.);
            vec3 E = vec3(.18,.275,.40) * uMoonE * max(dot(Ni, uMoonDir), 0.) + vec3(.050, .078, .135) * 1.4 + lf.E * mix(.6, max(dot(Ni, lf.L), 0.), lf.dir) * .32;
            vec3 snow = vec3(.80,.85,.93) * E; vec3 clear = mix(vec3(.012,.026,.040), r, min(F * 1.1 + .03, 1.)) + snow * mix(.07, .30, slush);
            float cr = smoothstep(.028, .0, abs(n2.b - .5)) * .25; vec3 ic = mix(clear + cr * snow, snow, dust);
            ic += smoothstep(.34, .0, abs(edge - .16) / (1. + d * .02)) * snow * .55 * (1. - dust); ic *= 1. - .35 * smoothstep(.5, .1, edge) * dust; c = mix(c, ic, ice);
          }
          gl_FragColor = vec4(applyFog(c, vWp, cameraPosition), 1.);
        }`
    }));
    this.mesh.position.y = 0; this.mesh.renderOrder = 1; this.fr = new THREE.Frustum(); this.box = new THREE.Box3(new THREE.Vector3(-560, -.5, 95), new THREE.Vector3(560, .5, 780)); this.pm = new THREE.Matrix4();
  }
  resize(w, h) { this.rt.setSize(Math.max(8, w * this.scale | 0), Math.max(8, h * this.scale | 0)); }
  update(renderer, scene, camera, hide) {
    camera.updateMatrixWorld(); this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.visible = this.fr.intersectsBox(this.box) && !this.off; this.mesh.visible = false; if (!this.visible) { this.mesh.visible = true; return; }
    const c = this.cam, p = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld), e = camera.matrixWorld.elements;
    const f = new THREE.Vector3(-e[8], -e[9], -e[10]), up = new THREE.Vector3(e[4], e[5], e[6]);
    c.position.set(p.x, -p.y, p.z); c.up.set(up.x, -up.y, up.z).negate(); c.up.set(-up.x, up.y, -up.z); const tgt = new THREE.Vector3(p.x + f.x, -(p.y + f.y), p.z + f.z);
    c.up.set(0, 1, 0); c.lookAt(tgt); c.projectionMatrix.copy(camera.projectionMatrix); c.updateMatrixWorld();
    this.mat4.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // oblique near plane at the water surface
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0).applyMatrix4(c.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), P = c.projectionMatrix.elements, q = new THREE.Vector4();
    q.x = (Math.sign(cp.x) + P[8]) / P[0]; q.y = (Math.sign(cp.y) + P[9]) / P[5]; q.z = -1; q.w = (1 + P[10]) / P[14]; cp.multiplyScalar(2 / cp.dot(q)); P[2] = cp.x; P[6] = cp.y; P[10] = cp.z + 1; P[14] = cp.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const vis = hide.map(o => o.visible); hide.forEach(o => o.visible = false); const sm = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = sm; hide.forEach((o, i) => o.visible = vis[i]); this.mesh.visible = true;
  }
}

// ------------------------------------------------------------ river ribbon
export function makeRiver(L, T) {
  const c = L.river.c, h = L.river.h, p = [], u = [], I = []; let s = 0;
  for (let i = 0; i < c.length; i++) { const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l; if (i) s += Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]); for (let k = 0; k <= 4; k++) { const o = (k / 4 - .5) * 2 * (L.river.w + 2.2); p.push(c[i][0] + nx * o, h[i] + .03 - (h[i] < .15 ? .5 : 0), c[i][1] + nz * o); u.push(o, s); } if (i) for (let k = 0; k < 4; k++) { const q = i * 5 + k; I.push(q - 5, q - 4, q, q - 4, q + 1, q); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setIndex(I);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, uniforms: { ...G, tSnowN: { value: T.snow_n } },
    vertexShader: `varying vec3 vWp; varying vec2 vU; void main(){ vU = uv; vWp = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    fragmentShader: `${GLSL_COMMON}\n${SKY_GLSL} varying vec3 vWp; varying vec2 vU; uniform sampler2D tSnowN;
      void main(){ if (texture2D(uMask, areaUv(vWp.xz)).a < 1.) discard; vec3 V = cameraPosition - vWp; float d = length(V); V /= d; vec2 q = vec2(vU.x, vU.y);
        vec2 f = q * vec2(.13, .045) - vec2(0., uTime * .055); vec2 n = (texture2D(uNoise, f).rg - .5) + (texture2D(uNoise, q * vec2(.31, .10) - vec2(.2, uTime * .12)).gr - .5) * .8;
        n *= smoothstep(140., 10., d) * .8 + .2; vec3 N = normalize(vec3(n.x * .34, 1., n.y * .34)); vec3 R = reflect(-V, N); R.y = abs(R.y); float F = .02 + .98 * pow(1. - clamp(dot(N, V), 0., 1.), 5.);
        vec3 c = mix(vec3(.004,.009,.014), skyColor(normalize(R), 0.), F); LField lf = sampleField(vWp + vec3(0., 1.6, 0.), vec3(0., 1., 0.), 0.); c += lf.E * pow(max(dot(R, normalize(lf.L)), 0.), 30.) * lf.dir * .5;
        c += vec3(.8,.88,1.) * pow(max(dot(R, uMoonDir), 0.), 220.) * 1.6;
        // snow-covered ice growing from both banks, leaving a dark open lead
        vec4 a = texture2D(uNoise, vWp.xz * .035), b = texture2D(uNoise, vWp.xz * .14); float lead = abs(vU.x + (a.r - .5) * 5.) - 1.05 - (a.b - .5) * 5.2 - (b.g - .5) * 1.1 + smoothstep(-70., -125., vWp.z) * 7. + smoothstep(.7, .1, vWp.y) * 7.; float fw = max(fwidth(lead), .03); float ice = smoothstep(-fw, fw, lead);
        vec2 dn = (texture2D(tSnowN, vWp.xz * .3).rg - .5) * .8; vec3 Ni = normalize(vec3(dn.x, 1., -dn.y)); lf = sampleField(vWp, Ni, 0.);
        vec3 E = vec3(.18,.275,.40) * max(dot(Ni, uMoonDir), 0.) + vec3(.050,.078,.135) * 1.4 + lf.E * mix(.6, max(dot(Ni, lf.L), 0.), lf.dir) * .32; vec3 sn = vec3(.80,.85,.93) * E * mix(.55, 1., smoothstep(0., .5, lead));
        float foam = smoothstep(.62, .85, texture2D(uNoise, q * vec2(.5, .16) - vec2(0., uTime * .16)).g) * smoothstep(-.9, -.1, lead) * .5; c = mix(c + foam * E * .4, sn, ice);
        gl_FragColor = vec4(applyFog(c, vWp, cameraPosition), 1.); }`
  }));
  m.renderOrder = 1; return m;
}
