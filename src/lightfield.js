// Every lamp, window and light string is splatted into a top-down irradiance map with real building shadows.
import * as THREE from 'three';
import { AREA, G } from './core.js';

export class LightField {
  constructor(renderer, res = 2048) {
    this.r = renderer; this.lights = []; this.res = res;
    const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.rt = new THREE.WebGLRenderTarget(res, res, { ...o, count: 2 });
    this.occ = new THREE.WebGLRenderTarget(res, res, { ...o, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    G.uLfA.value = this.rt.textures[0]; G.uLfB.value = this.rt.textures[1];
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { uOcc: { value: this.occ.texture }, uTerrain: G.uTerrain },
      vertexShader: `in vec4 aPos; in vec4 aCol; in vec4 aDir; out vec2 vXZ; flat out vec4 fP, fC, fD;
        void main(){ vec2 p = aPos.xz + position.xz * aPos.w; vXZ = p; fP = aPos; fC = aCol; fD = aDir; gl_Position = vec4((p - vec2(${AREA.x0.toFixed(1)}, ${AREA.z0.toFixed(1)})) / ${AREA.size.toFixed(1)} * 2. - 1., 0., 1.); }`,
      fragmentShader: `precision highp float; in vec2 vXZ; flat in vec4 fP, fC, fD; layout(location=0) out vec4 oA; layout(location=1) out vec4 oB; uniform sampler2D uOcc, uTerrain;
        vec2 U(vec2 p){ return (p - vec2(${AREA.x0.toFixed(1)}, ${AREA.z0.toFixed(1)})) / ${AREA.size.toFixed(1)}; }
        float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        void main(){
          vec3 rp = vec3(vXZ.x, texture(uTerrain, U(vXZ)).b + .55, vXZ.y); vec3 d = fP.xyz - rp; float D = length(d); if (length(d.xz) > fP.w) discard;
          vec3 L = d / D; float win = 1. - pow(length(d.xz) / fP.w, 4.); win *= win;
          float at = win / (D * D + .6);
          if (fD.w > .5) { float c = dot(-L, fD.xyz); at *= smoothstep(-.02, .5, c) * (.35 + .65 * max(c, 0.)); }
          float vis = 0.; float sz = fC.w;
          for (int k = 0; k < 6; k++) {
            float a = (float(k) + h12(vXZ * 37.)) * 1.0472; vec3 tp = fP.xyz + vec3(cos(a), 0., sin(a)) * sz; float hit = 0.;
            float n = clamp(D * 2.6, 6., 56.);
            for (float i = .5; i < n; i += 1.) { float t = i / n; vec3 q = mix(rp, tp, t); if (fD.w > .5 && t > .9) break; float o = textureLod(uOcc, U(q.xz), 0.).r; if (o > q.y) { hit = 1.; break; } }
            vis += 1. - hit;
          }
          vis /= 6.; vec3 E = fC.rgb * at * vis; float w = dot(E, vec3(.33)); oA = vec4(E, w); oB = vec4(L * w, w);
        }`
    });
    this.cam = new THREE.Camera(); this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh);
  }
  // boxes: [{x,z,w,d,rot,top}] solid footprints that block light
  setOccluders(boxes) {
    const s = new THREE.Scene(), g = new THREE.BoxGeometry(1, 1, 1); const im = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ vertexShader: `varying float y; void main(){ vec4 w = instanceMatrix * vec4(position, 1.); y = w.y; gl_Position = vec4((w.xz - vec2(${AREA.x0.toFixed(1)}, ${AREA.z0.toFixed(1)})) / ${AREA.size.toFixed(1)} * 2. - 1., -w.y * .001, 1.); }`, fragmentShader: `varying float y; void main(){ gl_FragColor = vec4(y); }`, side: THREE.DoubleSide }), boxes.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    boxes.forEach((b, i) => { m.compose(new THREE.Vector3(b.x, b.top - 10, b.z), q.setFromAxisAngle(up, b.rot), new THREE.Vector3(b.w, 20, b.d)); im.setMatrixAt(i, m); }); im.frustumCulled = false; s.add(im);
    const old = this.r.getRenderTarget(); this.r.setRenderTarget(this.occ); this.r.setClearColor(0x000000, 0); const cc = new THREE.Color(-999, -999, -999); this.r.setClearColor(cc, 1); this.r.clear(); this.r.render(s, this.cam); this.r.setRenderTarget(old);
  }
  // colour is linear intensity; dir optional = emits only in that half-space (windows)
  add(x, y, z, r, g, b, radius, { size = .15, dir = null } = {}) { const l = { x, y, z, r, g, b, radius, size, dir, k: 1 }; this.lights.push(l); this.dirty = true; return l; }
  update() {
    if (!this.dirty) return; this.dirty = false;
    const L = this.lights.filter(l => l.k > 0), a = new Float32Array(L.length * 4), c = new Float32Array(L.length * 4), d = new Float32Array(L.length * 4);
    L.forEach((l, i) => { a.set([l.x, l.y, l.z, l.radius], i * 4); c.set([l.r * l.k, l.g * l.k, l.b * l.k, l.size], i * 4); d.set(l.dir ? [...l.dir, 1] : [0, 0, 0, 0], i * 4); });
    const g = this.geo; for (const [n, q] of [['aPos', a], ['aCol', c], ['aDir', d]]) { g.setAttribute(n, new THREE.InstancedBufferAttribute(q, 4)); } g.instanceCount = L.length; g._maxInstanceCount = L.length;
    const old = this.r.getRenderTarget(), ac = this.r.autoClear; this.r.setRenderTarget(this.rt); this.r.setClearColor(0, 0); this.r.clear(); this.r.autoClear = false; this.r.render(this.scene, this.cam); this.r.autoClear = ac; this.r.setRenderTarget(old);
  }
}
