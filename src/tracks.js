// Tyre tracks: a scrolling (toroidal) texture that follows the car. r = compression, g = displaced rim.
import * as THREE from 'three';
import { TRACK } from './terrain.js';
export class Tracks {
  constructor(renderer) {
    this.r = renderer; this.rt = new THREE.WebGLRenderTarget(TRACK.res, TRACK.res, { type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: false });
    const old = renderer.getRenderTarget(); renderer.setRenderTarget(this.rt); renderer.setClearColor(0, 0); renderer.clear(); renderer.setRenderTarget(old);
    this.max = 64; const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.a = new Float32Array(this.max * 4 * 4); this.b = new Float32Array(this.max * 4 * 4); g.setAttribute('aSeg', this.sa = new THREE.InstancedBufferAttribute(this.a, 4)); g.setAttribute('aInf', this.sb = new THREE.InstancedBufferAttribute(this.b, 4)); this.sa.setUsage(THREE.DynamicDrawUsage); this.sb.setUsage(THREE.DynamicDrawUsage);
    this.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: `attribute vec4 aSeg, aInf; varying vec2 vQ; varying vec4 vI; void main(){ vec2 d = aSeg.zw - aSeg.xy; float l = max(length(d), 1e-5); d /= l; vec2 n = vec2(-d.y, d.x); float x = mix(-.02, l + .02, position.x); vec2 p = aSeg.xy + d * x + n * position.y * .17; vQ = vec2(aInf.x + x, position.y * .17); vI = aInf; gl_Position = vec4(p / ${TRACK.size.toFixed(1)} * 2. - 1., 0., 1.); }`,
      fragmentShader: `varying vec2 vQ; varying vec4 vI; void main(){ float ay = abs(vQ.y); float in1 = smoothstep(.088, .072, ay); float tr = .72 + .28 * smoothstep(.25, .4, abs(fract(vQ.x / .075 + ay * 5.5) - .5)) ; tr *= mix(1., .80, smoothstep(.012, .004, ay)); float rim = smoothstep(.078, .100, ay) * smoothstep(.165, .110, ay); gl_FragColor = vec4(in1 * mix(tr, .95, vI.z) * vI.y, rim * vI.y, 0., 1.); }` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.cam = new THREE.Camera(); this.n = 0; this.seg = []; this.dist = 0;
    const eg = new THREE.PlaneGeometry(2, 2); this.em = new THREE.ShaderMaterial({ depthTest: false, blending: THREE.NoBlending, uniforms: { r: { value: new THREE.Vector4() } }, vertexShader: `uniform vec4 r; void main(){ gl_Position = vec4(mix(r.xy, r.zw, position.xy * .5 + .5) * 2. - 1., 0., 1.); }`, fragmentShader: `void main(){ gl_FragColor = vec4(0.); }` }); this.es = new THREE.Scene(); const em = new THREE.Mesh(eg, this.em); em.frustumCulled = false; this.es.add(em); this.win = null;
  }
  // one wheel moved from (x0,z0) to (x1,z1); s = strength, slip = how smeared the tread is
  add(x0, z0, x1, z1, d, s, slip) { if (this.seg.length < this.max) this.seg.push([x0, z0, x1, z1, d, s, slip]); }
  flush(cx, cz) {
    const S = TRACK.size, r = this.r, old = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; r.setRenderTarget(this.rt);
    // erase strips that just scrolled in
    const hx = Math.floor(cx + S / 2), hz = Math.floor(cz + S / 2); if (!this.win) this.win = [hx, hz]; const er = (ax, from, to) => { if (to - from >= S || from - to >= S) { this.em.uniforms.r.value.set(0, 0, 1, 1); r.render(this.es, this.cam); return; } const lo = Math.min(from, to), hi = Math.max(from, to); for (let k = lo; k < hi; k++) { const u = (((k % S) + S) % S) / S, v = u + 1 / S; ax ? this.em.uniforms.r.value.set(0, u, 1, v) : this.em.uniforms.r.value.set(u, 0, v, 1); r.render(this.es, this.cam); } };
    if (hx !== this.win[0]) { er(0, this.win[0], hx); } if (hz !== this.win[1]) { er(1, this.win[1], hz); } this.win = [hx, hz];
    if (this.seg.length) { let k = 0; for (const s of this.seg) { const ox = Math.floor(Math.min(s[0], s[2]) / S) * S, oz = Math.floor(Math.min(s[1], s[3]) / S) * S; const u = s[0] - ox, v = s[1] - oz; for (const [dx, dz] of [[0, 0], [u > S - 1 ? S : u < 1 ? -S : 0, 0], [0, v > S - 1 ? S : v < 1 ? -S : 0], [u > S - 1 ? S : u < 1 ? -S : 0, v > S - 1 ? S : v < 1 ? -S : 0]]) { this.a.set([u - dx, v - dz, s[2] - ox - dx, s[3] - oz - dz], k * 4); this.b.set([s[4], s[5], s[6], 0], k * 4); k++; } } this.geo.instanceCount = k; this.sa.needsUpdate = this.sb.needsUpdate = true; r.render(this.scene, this.cam); this.seg.length = 0; }
    r.setRenderTarget(old); r.autoClear = ac;
  }
}
