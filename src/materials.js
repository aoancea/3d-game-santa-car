import * as THREE from 'three';
import { G, GLSL_COMMON, lit } from './core.js';

// Packed PBR texture set: colour + (normal.xy, roughness).
export function pbr(T, name, { scale = .5, tint = 0xffffff, vc = true, dust = .5, nrm = 1, rough = 1, metal = 0, side = THREE.FrontSide, desat = 0, flat = 0, key = '' } = {}) {
  const m = new THREE.MeshStandardMaterial({ map: T[name + '_d'], normalMap: T[name + '_n'], color: tint, vertexColors: vc, metalness: metal, side }); m.normalScale.set(nrm, nrm);
  lit(m, { push: .55, wrap: .12, key: `pbr|${dust}|${scale}|${desat}|${rough}|${flat}|${key}`, hook: sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>\n vMapUv = uv * ${scale.toFixed(4)}; vNormalMapUv = vMapUv;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      vec4 nT = texture2D(normalMap, vNormalMapUv); vec4 mc = texture2D(map, vMapUv); vec4 wn = texture2D(uNoise, vWp.xz * .07 + vWp.y * .05);
      mc.rgb = mix(mc.rgb, vec3(dot(mc.rgb, vec3(.33))), ${desat.toFixed(2)}); mc.rgb = mix(mc.rgb, textureLod(map, vMapUv, 9.).rgb * 1.15, ${flat.toFixed(2)}); diffuseColor.rgb *= mc.rgb * (.82 + .36 * wn.r); float dustK = 0.;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(nT.b * ${rough.toFixed(2)}, ${flat > .5 ? '.86' : '.30'}, 1.);`)
      .replace('#include <normal_fragment_maps>', `vec3 mapN; mapN.xy = (nT.xy * 2. - 1.) * normalScale; mapN.z = sqrt(max(1. - dot(mapN.xy, mapN.xy), .05)); normal = normalize(tbn * mapN);
        { vec3 Nq = normalize(transpose(mat3(viewMatrix)) * normal); float up = mix(normalize(transpose(mat3(viewMatrix)) * nonPerturbedNormal).y, Nq.y, .35); float gh = vWp.y - texture2D(uTerrain, areaUv(vWp.xz)).b;
          dustK = smoothstep(.45, .85, up + (texture2D(uNoise, vWp.xz * .4 + vWp.y * .3).r - .5) * .7); vec3 gNq = normalize(transpose(mat3(viewMatrix)) * nonPerturbedNormal); vec2 wuv = vec2(dot(vWp.xz, normalize(vec2(-gNq.z, gNq.x) + 1e-4)), vWp.y); float sp = texture2D(uNoise, wuv * .5).g * .6 + texture2D(uNoise, wuv * 2.3).r * .4; dustK = max(dustK, smoothstep(.10, -.10, gh - .10 + (sp - .5) * -.8) * .85) * ${dust.toFixed(2)};
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78,.83,.91), dustK); roughnessFactor = mix(roughnessFactor, .8, dustK); }`);
  } });
  // colour has to be final before lighting reads it
  const f = m.onBeforeCompile; m.onBeforeCompile = sh => { f(sh); };
  return m;
}

// Loose snow resting on things: roofs, rails, posts, stalls.
export function snowCapMaterial(T, { wrap = .3 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .82 });
  return lit(m, { push: .55, wrap, spec: '* .4', key: 'cap', hook: sh => {
    sh.uniforms.tSnowN = { value: T.snow_n };
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tSnowN;')
      .replace('#include <normal_fragment_maps>', `vec3 Nq = normalize(transpose(mat3(viewMatrix)) * normal); vec2 suv = abs(Nq.y) > .5 ? vWp.xz : vec2(vWp.x + vWp.z, vWp.y); vec4 sn = texture2D(tSnowN, suv * .42); vec4 sm = texture2D(tSnowN, suv * 1.6 + .3);
        vec2 dn = (sn.rg - .5) * .20 + (texture2D(uNoise, suv * .07).rg - .5) * .17 + (sm.rg - .5) * .20 * smoothstep(40., 8., length(vWp - cameraPosition)); Nq = normalize(Nq + vec3(dn.x, 0., -dn.y)); normal = normalize(mat3(viewMatrix) * Nq); vec4 cn = texture2D(uNoise, vWp.xz * .05);
        diffuseColor.rgb = vec3(.80,.855,.93) * (.93 + .1 * cn.r);`)
      .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= mix(.45, 1., smoothstep(-.6, .5, Nq.y)); reflectedLight.indirectDiffuse += reflectedLight.directDiffuse * vec3(.015,.04,.085);
        float vd = length(vWp - cameraPosition); if (vd < 22.) { vec3 V = (cameraPosition - vWp) / vd; vec2 q = suv * 90. / exp2(floor(max(log2(vd * .22), 0.))); vec3 r = hash33(vec3(floor(q), 3.)); reflectedLight.directSpecular += smoothstep(.34, .05, length(fract(q) - .3 - r.xy * .4)) * smoothstep(.96, 1., fract(r.z * 7.31 + dot(V, (r - .5) * 26.))) * step(.6, r.x) * smoothstep(22., 12., vd) * reflectedLight.directDiffuse * 14.; }`);
  } });
}

export const simple = (o, l = {}) => lit(new THREE.MeshStandardMaterial(o), { push: .5, key: 'simple', ...l });

// Lit windows: a small parallax-mapped room behind each pane. color = (random, lit level, house index)
export const houseLit = new Float32Array(96).fill(1);
export function windowMaterial(T) {
  return new THREE.ShaderMaterial({
    uniforms: { ...G, uHouse: { value: houseLit } },
    vertexShader: `attribute vec3 color; varying vec2 vU; varying vec3 vC, vWp, vV, vN; uniform float uHouse[96]; varying float vOn;
      void main(){ vU = uv; vC = color; vWp = position; vec3 n = normalize(normal), t = normalize(cross(vec3(0.,1.,0.), n)); vec3 v = position - cameraPosition; vV = vec3(dot(v, t), v.y, dot(v, n)); vN = n; vOn = uHouse[int(color.b + .5)]; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    fragmentShader: `${GLSL_COMMON} varying vec2 vU; varying vec3 vC, vWp, vV, vN; varying float vOn;
      float h1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
      void main(){
        float id = floor(vC.r * 997.); float r1 = h1(id + 1.), r2 = h1(id + 2.7), r3 = h1(id + 5.3); vec3 V = normalize(vV);
        // room box in pane units: x -.5.. .5, y 0..1.2, depth
        vec3 p = vec3(vU.x * 1.0, vU.y * 1.2, 0.), d = vec3(V.x, V.y, V.z); d.z = min(d.z, -.02); vec3 bmn = vec3(-1.3 - r1 * .5, -.95, -2.6 - r2), bmx = vec3(1.3 + r2 * .6, 1.75, 0.);
        vec3 t2 = max((bmn - p) / d, (bmx - p) / d); float t = min(min(t2.x, t2.y), t2.z); vec3 q = p + d * t;
        vec3 warm = mix(vec3(1., .54, .20), vec3(1., .70, .38), r3); float side = step(t2.z, min(t2.x, t2.y));
        vec3 lamp = vec3((r1 - .5) * 1.2, 1.15, -1.3); float ld = length(q - lamp); vec3 wall = mix(vec3(.62,.50,.36), vec3(.75,.66,.52), r2); if (q.y < -.9) wall = vec3(.22,.13,.07); if (q.y > 1.7) wall = vec3(.6,.5,.38);
        vec3 c = wall * warm * (1.5 / (.5 + ld * ld) + .20);
        // furniture silhouettes and picture on the back wall
        if (side > .5) { vec2 s = q.xy; float f = step(abs(s.x - (r3 - .5) * 1.4), .42) * step(s.y, -.15 + .5 * r1); c *= 1. - .72 * f; float pic = step(abs(s.x + (r3 - .5) * 1.3), .24) * step(abs(s.y - .85), .19); c = mix(c, c * mix(vec3(.4,.55,.5), vec3(.7,.35,.25), r1), pic); }
        // pendant lamp
        vec3 oc = p - lamp; float b = dot(oc, normalize(d)), h = b * b - dot(oc, oc) + .024; c += warm * step(0., h) * 4.;
        // curtains
        float cw = .17 + .20 * r1 * (1. - .5 * vU.y); float cu = smoothstep(cw + .02, cw - .02, .5 - abs(vU.x)); float fold = .60 + .30 * sin(vU.x * 90. + sin(vU.y * 5. + id) * 1.6) ; vec3 cc = r2 < .5 ? vec3(.95,.86,.72) : r2 < .75 ? vec3(.75,.16,.10) : vec3(.92,.78,.55); c = mix(c, warm * cc * (.50 + .25 * vU.y) * fold, cu * .9);
        float net = step(.62, r3) * step(vU.y, .52); c = mix(c, warm * vec3(.9,.82,.7) * (.42 + .1 * sin(vU.x * 60.)), net * .75);
        // candle arch or tiny tree on some sills
        if (r1 > .60) { vec2 s = vec2(vU.x, vU.y * 1.2); if (r1 > .82) { float ar = .40 * (1. - s.y / .46); float tr = step(abs(s.x), max(ar * (.72 + .28 * fract(s.y * 9.)), 0.) * .62) * step(0., .46 - s.y); c = mix(c, vec3(.012,.03,.012), tr * .92); vec2 g = floor(s * 22.); float dots = step(.80, hash12(g + id)) * smoothstep(.4, .1, length(fract(s * 22.) - .5)); c += tr * dots * mix(vec3(3.,.9,.25), vec3(3.,.35,.15), h1(g.x + g.y * 7.)); }
          else { float k = clamp(floor(s.x / .10 + .5), -3., 3.); vec2 e = s - vec2(k * .10, .30 - abs(k) * .055); float base = step(s.y, .30 - abs(s.x) * .55) * step(abs(s.x), .36); c = mix(c, vec3(.02,.01,.006), base * .8 * step(.04, abs(fract(s.y * 6. + abs(s.x) * 3.) - .5))); c += vec3(1., .62, .25) * (exp(-dot(e, e) * 5000.) * 14. + exp(-dot(e, e) * 420.) * 1.1); } }
        float on = vC.g * vOn; c *= on * 1.75; c += vec3(.0010,.0016,.003);
        // frost in the corners, and the night sky in the glass
        vec2 k = abs(vU - vec2(0., .5)) * 2.; k = vec2(abs(vU.x) * 2., abs(vU.y - .5) * 2.); float fr = smoothstep(1.05, 1.65, k.x * .9 + k.y * .9 + (texture2D(uNoise, vWp.xy * .8 + vWp.z * .8).g - .5) * .8); c = mix(c, vec3(.05,.07,.11) + warm * .30 * on, fr * .55);
        float F = .04 + .96 * pow(1. - clamp(dot(-normalize(vWp - cameraPosition), vN), 0., 1.), 5.); c = mix(c, vec3(.03,.05,.10), F * .8);
        gl_FragColor = vec4(applyFog(c, vWp, cameraPosition), 1.);
      }`
  });
}

// Fairy lights: camera-facing glowing dots with a hot core. attribute aB = colour rgb, house index
export function bulbMaterial() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...G, uHouseS: { value: houseLit }, uH: { value: 1080 } },
    vertexShader: `attribute vec4 aB; attribute float aS; varying vec3 vC; uniform float uHouseS[96], uH, uTime; uniform float uFogDen;
      void main(){ int hi = int(aB.w + .5); float on = hi >= 90 ? 1. : smoothstep(1.2, 2., uHouseS[hi]); vec4 mv = viewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * mv; float d = -mv.z; float px = aS * uH / d; float k = min(px / 3.2, 1.); float tw = .86 + .14 * sin(uTime * 2.1 + position.x * 9. + position.z * 7.);
        vC = aB.rgb * on * k * k * tw * exp(-d * uFogDen); gl_PointSize = on > .01 ? max(px, 3.2) : 0.; if (on < .01) gl_Position = vec4(2.,2.,2.,1.); }`,
    fragmentShader: `varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; if (r > 1.) discard; float core = smoothstep(.36, .16, r), halo = exp(-r * r * 5.) * .32 * (1. - r); gl_FragColor = vec4(vC * (core * 22. + halo * 9.) , 1.); }` });
}
export function glowMaterial() { // soft halo sprites for lamps, instanced quads via points
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...G, uH: { value: 1080 } },
    vertexShader: `attribute vec4 aB; uniform float uH; varying vec3 vC; void main(){ vec4 mv = viewMatrix * vec4(position, 1.); float d = -mv.z; mv.xyz *= 1. - min(aB.w * .25, d * .3) / d; gl_Position = projectionMatrix * mv; vC = aB.rgb * smoothstep(1.5, 6., d); gl_PointSize = min(aB.w * uH / d, 900.); }`,
    fragmentShader: `varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; float a = pow(max(1. - r, 0.), 2.6); gl_FragColor = vec4(vC * (a * .5 + exp(-r * 14.) * .8), 1.); }` });
}
