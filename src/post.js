import * as THREE from 'three';
const VS = `out vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const pass = (fs, uniforms, extra = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: `precision highp float; in vec2 v; layout(location=0) out vec4 o;\n${fs}`, uniforms, depthTest: false, depthWrite: false, ...extra });

export class Post {
  constructor(renderer, { samples = 4, ao = true } = {}) {
    this.r = renderer; this.ao = ao; const H = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples }); this.main.depthTexture = new THREE.DepthTexture(16, 16, THREE.UnsignedIntType);
    this.aoA = new THREE.WebGLRenderTarget(16, 16, { depthBuffer: false }); this.aoB = this.aoA.clone();
    this.mips = Array.from({ length: 7 }, () => new THREE.WebGLRenderTarget(16, 16, H)); this.ups = Array.from({ length: 6 }, () => new THREE.WebGLRenderTarget(16, 16, H));
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.quad); this.cam = new THREE.Camera();
    const P = this.P = { near: { value: .1 }, far: { value: 100 }, tanH: { value: new THREE.Vector2() } };
    this.mAO = pass(`uniform sampler2D tD; uniform float near, far; uniform vec2 tanH, px;
      float lz(vec2 u){ float d = texture(tD, u).r; return near * far / (far - d * (far - near)); }
      vec3 P(vec2 u){ u = (floor(u / px + .001) + .5) * px; float z = lz(u); // snap to texel centres: the half-size pass lands exactly on texel edges
         return vec3((u * 2. - 1.) * tanH * z, -z); }
      void main(){ vec3 p = P(v); if (-p.z > 160.) { o = vec4(1.); return; }
        vec3 l = P(v - vec2(px.x, 0.)), r = P(v + vec2(px.x, 0.)), b = P(v - vec2(0., px.y)), t = P(v + vec2(0., px.y));
        vec3 dx = abs(l.z - p.z) < abs(r.z - p.z) ? p - l : r - p, dy = abs(b.z - p.z) < abs(t.z - p.z) ? p - b : t - p; vec3 N = normalize(cross(dx, dy));
        float R = 1.1; float rs = clamp(R / (-p.z * tanH.y * 2.), px.y * 3., .16); float asp = px.x / px.y;
        float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); float oc = 0.;
        for (int i = 0; i < 6; i++) { float a = (float(i) + n) * 1.0472; vec2 d = vec2(cos(a) * asp, sin(a)); float h = 0.;
          for (int k = 1; k <= 5; k++) { float s = (float(k) - .5 + .5 * fract(n * 7.3 + float(i) * .37)) / 5.; vec3 q = P(v + d * rs * s * s) - p; float L = length(q); float c = dot(q, N) / (L + 1e-4) - .09; h = max(h, c * smoothstep(R * 1.35, R * .35, L)); } oc += h; }
        o = vec4(vec3(1. - clamp(oc / 6. * 1.35, 0., 1.) * smoothstep(160., 90., -p.z)), 1.); }`, { tD: { value: this.main.depthTexture }, px: { value: new THREE.Vector2() }, ...P });
    this.mBl = pass(`uniform sampler2D t, tD; uniform vec2 px; uniform float near, far; float lz(vec2 u){ float d = texture(tD, u).r; return near * far / (far - d * (far - near)); }
      void main(){ float z = lz(v), s = 0., w = 0.; for (int i = -2; i <= 2; i++) for (int j = -2; j <= 2; j++) { vec2 u = v + vec2(i, j) * px; float q = exp(-abs(lz(u) - z) / (.03 * z + .02)); s += texture(t, u).r * q; w += q; } o = vec4(s / w); }`, { t: { value: null }, tD: { value: this.main.depthTexture }, px: { value: new THREE.Vector2() }, ...P });
    this.mDn = pass(`uniform sampler2D t; uniform vec2 px; uniform float first;
      vec3 S(vec2 d){ vec3 c = texture(t, v + d * px).rgb; return c.r >= 0. ? clamp(c, 0., 60.) : vec3(0.); } float K(vec3 c){ return first > .5 ? 1. / (1. + max(c.r, max(c.g, c.b))) : 1.; }
      void main(){ vec3 a = S(vec2(-2,2)), b = S(vec2(0,2)), c = S(vec2(2,2)), d = S(vec2(-2,0)), e = S(vec2(0)), f = S(vec2(2,0)), g = S(vec2(-2,-2)), h = S(vec2(0,-2)), i = S(vec2(2,-2)), j = S(vec2(-1,1)), k = S(vec2(1,1)), l = S(vec2(-1,-1)), m = S(vec2(1,-1));
        vec3 g0 = (j+k+l+m)*.25, g1 = (a+b+d+e)*.25, g2 = (b+c+e+f)*.25, g3 = (d+e+g+h)*.25, g4 = (e+f+h+i)*.25; float w0 = .5*K(g0), w1 = .125*K(g1), w2 = .125*K(g2), w3 = .125*K(g3), w4 = .125*K(g4);
        o = vec4(max((g0*w0+g1*w1+g2*w2+g3*w3+g4*w4)/(w0+w1+w2+w3+w4), 0.), 1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.mUp = pass(`uniform sampler2D t, b; uniform vec2 px; uniform float w; void main(){ vec3 s = vec3(0.); for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) s += texture(t, v + vec2(i, j) * px).rgb * float((2 - abs(i)) * (2 - abs(j))); o = vec4(texture(b, v).rgb + s / 16. * w, 1.); }`, { t: { value: null }, b: { value: null }, px: { value: new THREE.Vector2() }, w: { value: .85 } });
    this.mOut = pass(`uniform sampler2D t, tB, tA; uniform float uT, uExp, uBloom, uAo, uVig, uFade; uniform vec2 px;
      // ACES fit (Hill), run partly in luminance so ambers stay amber
      vec3 aces(vec3 c){ const mat3 A = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), B = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); c = A * c; c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .4329510) + .238081); return B * c; }
      float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void main(){ vec3 c = texture(t, v).rgb; float lum = dot(c, vec3(.3,.6,.1)); float a = texture(tA, v).r; c *= mix(1., mix(a, 1., smoothstep(.8, 3., lum)), uAo);
        vec3 b = texture(tB, v).rgb; c = mix(c, b, uBloom);
        vec2 q = v - .5; float vg = 1. - dot(q, q) * uVig; c *= vg * uExp; c = clamp(aces(c), 0., 1.);
        c = mix(12.92 * c, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
        // grade: cool, slightly lifted shadows; warm highlights; gentle contrast
        float l = dot(c, vec3(.299,.587,.114)); c = mix(vec3(l), c, mix(.84, 1.10, smoothstep(.04, .42, l))); c *= vec3(.965, 1.005, 1.); c += vec3(-.004, .002, .012) * (1. - l) * (1. - l); c = mix(c, c * c * (3. - 2. * c), .18); c = mix(c, c * vec3(1.03, 1., .95), smoothstep(.45, 1., l));
        float n = h12(gl_FragCoord.xy + fract(uT * 7.13) * 511.) + h12(gl_FragCoord.yx + fract(uT * 3.7) * 311.) - 1.; c += n * .011 * (1. - .6 * l); o = vec4(c * uFade, 1.); }`,
      { t: { value: this.main.texture }, tB: { value: this.ups[0].texture }, tA: { value: this.aoB.texture }, uT: { value: 0 }, uExp: { value: 1.0 }, uBloom: { value: .075 }, uAo: { value: 1 }, uVig: { value: .55 }, uFade: { value: 1 }, px: { value: new THREE.Vector2() } });
  }
  resize(w, h) { this.w = w; this.h = h; this.main.setSize(w, h); this.aoA.setSize(w >> 1, h >> 1); this.aoB.setSize(w >> 1, h >> 1); let a = w, b = h; this.mips.forEach((m, i) => { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); m.setSize(a, b); if (i < 6) this.ups[i].setSize(a, b); }); }
  run(m, t) { this.quad.material = m; this.r.setRenderTarget(t); this.r.render(this.scene, this.cam); }
  render(scene, camera, time, out = null) {
    const r = this.r; r.setRenderTarget(this.main); r.clear(); r.render(scene, camera);
    const ac = r.autoClear; r.autoClear = false; this.P.near.value = camera.near; this.P.far.value = camera.far; const th = Math.tan(camera.fov * Math.PI / 360) / camera.zoom; this.P.tanH.value.set(th * camera.aspect, th);
    this.mOut.uniforms.uAo.value = this.ao ? 1 : 0;
    if (this.ao) { this.mAO.uniforms.px.value.set(1 / this.w, 1 / this.h); this.run(this.mAO, this.aoA); this.mBl.uniforms.t.value = this.aoA.texture; this.mBl.uniforms.px.value.set(2 / this.w, 2 / this.h); this.run(this.mBl, this.aoB); }
    let src = this.main; this.mips.forEach((m, i) => { this.mDn.uniforms.t.value = src.texture; this.mDn.uniforms.px.value.set(1 / src.width, 1 / src.height); this.mDn.uniforms.first.value = i === 0 ? 1 : 0; this.run(this.mDn, m); src = m; });
    let up = this.mips[6]; for (let i = 5; i >= 0; i--) { this.mUp.uniforms.t.value = up.texture; this.mUp.uniforms.b.value = this.mips[i].texture; this.mUp.uniforms.px.value.set(1 / up.width, 1 / up.height); this.run(this.mUp, this.ups[i]); up = this.ups[i]; }
    this.mOut.uniforms.uT.value = time % 97; this.run(this.mOut, out); r.autoClear = ac;
  }
}
