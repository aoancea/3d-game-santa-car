import * as THREE from 'three';
import { desktop, isFull, onFull, setFull, enterFull } from './screen.js';
import { G, clamp, lerp, damp, smooth, tex, rng, MOON_DIR, AREA } from './core.js';
import { buildLayout, baseH, shoreT, SQUARE, CHURCH, VIEW } from './layout.js';
import { makeNoiseTexture, buildGround, snowMaterial, buildTerrainMesh, buildFarMesh } from './terrain.js';
import { LightField } from './lightfield.js';
import { makeSky, Lake, makeRiver } from './sky.js';
import { Forest } from './trees.js';
import { buildVillage, makeSmoke, makeSnowfall, Powder, TREE_POS } from './world.js';
import { houseLit } from './materials.js';
import { buildCar, WHEEL } from './carModel.js';
import { CarPhysics } from './physics.js';
import { Tracks } from './tracks.js';
import { Post } from './post.js';
import { Sound } from './audio.js';
import { CAROLS, lips } from './carols.js';
import { UI } from './ui.js';

const Q = new URLSearchParams(location.search), TEST = Q.has('test');
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const PRESETS = {
  high: { pr: 2, samples: 4, ao: true, shadow: 4096, refl: .5, treeD0: 48, treeD1: 125, snow: 11000, cube: 256, maxPx: 3840 * 2160 },
  medium: { pr: 1.5, samples: 4, ao: true, shadow: 2048, refl: .4, treeD0: 32, treeD1: 95, snow: 7000, cube: 128, maxPx: 2560 * 1440 },
  low: { pr: 1, samples: 2, ao: false, shadow: 2048, refl: .3, treeD0: 18, treeD1: 65, snow: 3500, cube: 64, maxPx: 1600 * 900 },
};
const touch = matchMedia('(pointer: coarse)').matches;
let qName = Q.get('q') || (() => { try { return localStorage.getItem('santa-q'); } catch { return null; } })() || (touch ? 'low' : 'high'); if (!PRESETS[qName]) qName = 'high'; const q = PRESETS[qName];

if (TEST) { const s = document.createElement('style'); s.textContent = '*{transition:none!important}'; document.head.append(s); }
const ui = new UI(), sound = new Sound();
const canvas = document.getElementById('view');
let renderer; try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }); } catch (e) { ui.fatal('This game needs WebGL 2. Try a current version of Chrome, Edge, Firefox or Safari with hardware acceleration on.'); throw e; }
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.info.autoReset = false; renderer.setClearColor(0x000000, 1);
renderer.sortObjects = true;

const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0x000000, 0); const camera = new THREE.PerspectiveCamera(50, 1, .12, 7000);
const S = window.__g = { THREE, scene, camera, renderer, G, state: 'load', time: 0, q, TEST };
const pause = () => new Promise(r => setTimeout(r, 0));

async function boot() {
  const T = {}; let done = 0; const names = [['planksH', 1], ['planksD', 1], ['planksV', 1], ['plaster', 1], ['stone', 1], ['rock', 1], ['snow', 0], ['snowroad', 1], ['bark', 1]]; const jobs = []; const j = (k, p) => jobs.push(p.then(t => { T[k] = t; ui.progress(.05 + .30 * ++done / 21); }));
  for (const [n, d] of names) { if (d) j(n + '_d', tex(n + '_d', { srgb: true })); j(n + '_n', tex(n + '_n')); } j('frond_d', tex('frond_d', { srgb: true, repeat: false })); j('frond_n', tex('frond_n', { repeat: false })); j('frond_a', tex('frond_a', { repeat: false }));
  let carBuf; jobs.push(fetch(globalThis.ASSET_URLS ? globalThis.ASSET_URLS['car'] : 'assets/car.bin').then(r => r.arrayBuffer()).then(b => carBuf = b)); await Promise.all(jobs); T.snow_d = null;
  G.uNoise.value = makeNoiseTexture(); T.trk = { value: null }; ui.progress(.38, 'Ploughing the roads'); await pause();

  const L = buildLayout(); SQUARE.y = L.roads[1].h[Math.round(L.roads[1].c.findIndex(p => p[1] < SQUARE.z))]; CHURCH.y = baseH(CHURCH.x, CHURCH.z) + 2.2; VIEW.y = L.roads[5].h[L.roads[5].h.length - 1]; for (const h of L.houses) { const r = L.roadDist(h.stop.x, h.stop.z, 30).hit; h.y = r ? lerp(baseH(h.x, h.z), r.h + .25, .55) : baseH(h.x, h.z); if (Math.hypot(h.x - SQUARE.x, h.z - SQUARE.z) < 42) h.y = SQUARE.y + .12; if (h.type === 'hut') h.y = VIEW.y + .15; } for (const b of L.bridges) { b.len = 17.5; }
  const ground = buildGround(L); ui.progress(.52, 'Raising the mountains'); await pause();
  const tracks = new Tracks(renderer); T.trk.value = tracks.rt.texture;
  const lf = new LightField(renderer, 2048); const terrain = buildTerrainMesh(ground, snowMaterial(T)); scene.add(terrain); const far = buildFarMesh(snowMaterial(T, { far: true })); scene.add(far); ui.progress(.62, 'Building the village'); await pause();
  const village = buildVillage(scene, L, ground, lf, T); ui.progress(.74, 'Planting the forest'); await pause();
  const forest = new Forest(renderer, T, ground, L, q); scene.add(forest.group); village.colliders.push(...forest.colliders); ui.progress(.86, 'Lighting the lamps'); await pause();
  const sky = makeSky(); scene.add(sky.dome, sky.stars); const lake = new Lake(renderer, T, q.refl); scene.add(lake.mesh); const river = makeRiver(L, T); scene.add(river);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(sky.envScene, .02, 1, 8000).texture; scene.environmentIntensity = 2.4;
  const smoke = makeSmoke(village.smoke), snowfall = makeSnowfall(q.snow), powder = new Powder(); scene.add(smoke, snowfall, powder.mesh);

  // moon
  const moon = new THREE.DirectionalLight(new THREE.Color(.45, .69, 1.0), 1.25); moon.castShadow = true; moon.shadow.mapSize.set(q.shadow, q.shadow); const sc = moon.shadow.camera; sc.left = sc.bottom = -62; sc.right = sc.top = 62; sc.near = 1; sc.far = 330; moon.shadow.bias = -.0004; moon.shadow.normalBias = .05; moon.shadow.radius = 2.2; scene.add(moon, moon.target);

  // car
  const cubeRT = new THREE.WebGLCubeRenderTarget(q.cube, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); const cubeCam = new THREE.CubeCamera(.4, 5000, cubeRT); scene.add(cubeCam);
  const car = await buildCar(T, cubeRT, carBuf); scene.add(car.car); const phys = new CarPhysics(ground, L, village.colliders);
  const head = new THREE.SpotLight(new THREE.Color(1, .80, .52), 340, 95, .66, .6, 1.2); head.castShadow = true; head.shadow.mapSize.set(1024, 1024); head.shadow.camera.near = .5; head.shadow.bias = -.0012; head.shadow.normalBias = .03; head.shadow.radius = 2; head.map = beamTexture(); car.body.add(head, head.target); head.position.set(0, .66, 1.72); head.target.position.set(0, .50, 9);
  const beam = makeBeams(); car.body.add(beam);

  const post = new Post(renderer, { samples: q.samples, ao: q.ao });
  Object.assign(S, { L, ground, lf, village, forest, sky, lake, moon, car, phys, tracks, post, terrain, snowfall, powder, cubeCam, cubeRT, head, sound, ui, smoke, far, river, beam });
  setupGame(S); resize(); addEventListener('resize', resize);
  ui.progress(.94, 'Warming the engine'); await pause(); toStart(); L.houses.forEach(h => setHouse(h, 2)); lf.update(); updateWorld(1 / 60, true); renderer.compile(scene, camera); for (let i = 0; i < 6; i++) { S.cubeFace = i; frameRender(1 / 60); } await pause();
  ui.progress(1); ui.ready(() => startGame()); S.state = 'title'; S.ready = true; if (!TEST) { last = performance.now(); requestAnimationFrame(loop); }
}

function beamTexture() { // low-beam pattern: flat cut-off, two hot spots, soft spill
  const n = 256, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = (i / n - .5) * 2, v = (.5 - j / n) * 2; const cut = smooth(.20 + Math.max(0, -u) * .10, .02, v); let a = 0; for (const s of [-1, 1]) { const du = (u - s * .20) / .34, dv = (v + .07) / .17; a += .75 * Math.exp(-du * du - dv * dv); } a += .055 * Math.exp(-((u / .62) ** 2) - ((v + .28) / .34) ** 2); a *= cut * smooth(1, .72, Math.hypot(u, v)); a = clamp(a * (1 + .06 * Math.sin(u * 60))); const g = Math.pow(a, 1 / 2.2) * 255; im.data.set([g, g, g, 255], (j * n + i) * 4); } x.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeBeams() { const g = new THREE.Group(); const L = 9; const geo = new THREE.CylinderGeometry(1.5, .09, L, 28, 12, true); geo.translate(0, L / 2, 0); geo.rotateX(Math.PI / 2); const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: G.uTime, uNoise: G.uNoise, uI: { value: 1 } }, vertexShader: `varying vec3 vN, vV, vW; varying float vZ; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = -mv.xyz; vZ = position.z / ${L.toFixed(1)}; vW = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * mv; }`, fragmentShader: `uniform sampler2D uNoise; uniform float uTime, uI; varying vec3 vN, vV, vW; varying float vZ; void main(){ float f = abs(dot(normalize(vN), normalize(vV))); float a = pow(f, 2.2) * pow(clamp(1. - vZ, 0., 1.), 2.4) * smoothstep(0., .03, vZ); float n = .6 + .8 * texture2D(uNoise, vW.xz * .06 + uTime * .02).r; gl_FragColor = vec4(vec3(1., .78, .50) * a * n * .085 * uI, 1.); }` }); for (const s of [-1, 1]) { const b = new THREE.Mesh(geo, m); b.position.set(s * .468, .636, 1.60); b.rotation.x = .045; b.renderOrder = 9; b.frustumCulled = false; g.add(b); } g.mat = m; return g; }

function resize() {
  const w = Math.max(2, innerWidth), h = Math.max(2, innerHeight); let pr = Math.min(devicePixelRatio || 1, q.pr) * (S.drs || 1); pr = Math.min(pr, Math.sqrt(q.maxPx / (w * h))); renderer.setPixelRatio(pr); renderer.setSize(w, h, false); const W = Math.floor(w * pr), H = Math.floor(h * pr); S.post.resize(W, H); S.lake.resize(W, H); camera.aspect = w / h; camera.updateProjectionMatrix(); S.pxH = H; S.sky.stars.material.uniforms.uPx.value = Math.max(1, H / 1080);
}

// ------------------------------------------------------------ input
const key = {}, inp = S.inp = { throttle: 0, steer: 0, hand: false }; const mouse = { yaw: 0, pitch: 0, t: 9 };
addEventListener('keydown', e => { if (e.repeat) return; key[e.code] = 1; if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault(); if (S.state === 'title' && S.ready && (e.code === 'Enter' || e.code === 'Space')) { startGame(); return; } if (e.code === 'KeyC') S.camMode = (S.camMode + 1) % 3; if (e.code === 'KeyM') { sound.mute(!sound.muted); ui.toast(sound.muted ? 'Sound off' : 'Sound on'); } if (e.code === 'KeyR' && S.state === 'play') rescue(); if (e.code === 'KeyH') sound.horn(true); if (e.code === 'Escape' || e.code === 'KeyP') togglePause(); if (e.code === 'Enter' && S.state === 'end') ui.again(); });
addEventListener('keyup', e => { key[e.code] = 0; if (e.code === 'KeyH') sound.horn(false); }); addEventListener('blur', () => { for (const k in key) key[k] = 0; if (S.state === 'play' && !TEST) togglePause(true); });
let drag = null; canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); } }); canvas.addEventListener('pointermove', e => { if (!drag) return; mouse.yaw -= (e.clientX - drag[0]) * .005; mouse.pitch = clamp(mouse.pitch + (e.clientY - drag[1]) * .003, -.25, .7); drag = [e.clientX, e.clientY]; mouse.t = 0; }); addEventListener('pointerup', () => drag = null);
function readInput(dt) {
  if (S.auto) { S.auto(inp, dt); return; } let t = (key.KeyW || key.ArrowUp ? 1 : 0) - (key.KeyS || key.ArrowDown ? 1 : 0), s = (key.KeyA || key.ArrowLeft ? 1 : 0) - (key.KeyD || key.ArrowRight ? 1 : 0), h = !!key.Space; const tc = ui.touch; if (tc.active) { t = t || tc.gas - tc.brake; s = s || tc.steer; h = h || tc.hand; }
  const gp = navigator.getGamepads && [...navigator.getGamepads()].find(g => g); if (gp) { const ax = Math.abs(gp.axes[0]) > .12 ? -gp.axes[0] : 0; s = s || ax; t = t || (gp.buttons[7]?.value || 0) - (gp.buttons[6]?.value || 0); h = h || gp.buttons[0]?.pressed; if (gp.buttons[3]?.pressed && !S.gpY) S.camMode = (S.camMode + 1) % 3; S.gpY = gp.buttons[3]?.pressed; }
  inp.throttle = t; inp.steer = damp(inp.steer, s, s === 0 ? 14 : 9, dt); inp.hand = h;
}

// ------------------------------------------------------------ game
const GAME_SECONDS = 300, CLOCK0 = 23 * 60 + 40;
function setupGame(S) {
  const L = S.L, R = rng(9), targets = []; const cand = L.houses.filter(h => h.type === 'chalet' || h.type === 'hut'); // spread twelve stops around the village
  const hut = cand.find(h => h.type === 'hut'); targets.push(hut); while (targets.length < 12) { let b = null, bd = -1; for (const h of cand) if (!targets.includes(h)) { const d = Math.min(...targets.map(t => Math.hypot(t.x - h.x, t.z - h.z))) + R() * 9 - Math.max(0, Math.hypot(h.x + 5, h.z) - 150) * .3; if (d > bd) { bd = d; b = h; } } targets.push(b); }
  { const seen = new Set(), spare = ['Hinterseer', 'Oberhauser', 'Tirolf', 'Unterberg', 'Schwaiger', 'Zeller']; for (const h of targets) { if (seen.has(h.name)) h.name = spare.shift(); seen.add(h.name); } }
  S.targets = targets; S.camMode = 0; S.anim = []; S.fire = []; const rg = new THREE.RingGeometry(.02, 2.72, 72, 9), n = rg.attributes.position; S.markers = targets.map(h => { const g = new THREE.Group(), geo = rg.clone(); const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const x = n.getX(i), z = n.getY(i); p.setXYZ(i, x, S.ground.surfaceAt(h.stop.x + x, h.stop.z + z) + .07, z); } const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: G.uTime, uA: { value: 1 } }, vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: `varying vec3 vP; uniform float uTime, uA; void main(){ float a = atan(vP.z, vP.x) + uTime * .5; float d = smoothstep(.16, .20, abs(fract(a * 1.9098593) - .5)); float r = length(vP.xz), rg = smoothstep(2.57, 2.59, r) * smoothstep(2.71, 2.69, r); gl_FragColor = vec4(vec3(1., .46, .14) * (rg * (.25 + .8 * d) + .15 * pow(max(1. - r / 2.6, 0.), 1.4)) * uA, 1.); }` }); const ring = new THREE.Mesh(geo, mat); g.add(ring); const bm = new THREE.Mesh(new THREE.CylinderGeometry(.55, .30, 15, 24, 1, true).translate(0, 7.5, 0), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uA: mat.uniforms.uA, uTime: G.uTime }, vertexShader: `varying vec3 vN, vV; varying float vY; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalMatrix * normal; vV = -mv.xyz; vY = position.y / 15.; gl_Position = projectionMatrix * mv; }`, fragmentShader: `varying vec3 vN, vV; varying float vY; uniform float uA, uTime; void main(){ float f = abs(dot(normalize(vN), normalize(vV))); float d = length(vV); gl_FragColor = vec4(vec3(1., .56, .22) * pow(f, 2.2) * pow(clamp(1. - vY, 0., 1.), 2.6) * smoothstep(0., .10, vY) * (.17 + .05 * sin(uTime * 1.6)) * uA * smoothstep(4., 14., d), 1.); }` })); bm.position.y = S.ground.surfaceAt(h.stop.x, h.stop.z); g.add(bm); g.position.set(h.stop.x, 0, h.stop.z); bm.renderOrder = ring.renderOrder = 7; const gift = S.car.makeGift(.62, .46, .54, targets.indexOf(h)); gift.position.set(0, bm.position.y + 1.9, 0); g.add(gift); scene.add(g); return { g, h, a: mat.uniforms.uA, gift, gy: gift.position.y }; }); reset();
}
function setHouse(h, v) { houseLit[h.idx] = v; for (const l of h.lights || []) l.k = clamp(v); for (const l of h.strings || []) l.k = smooth(1.2, 2, v); S.lf.dirty = true; }
function reset() { S.left = 12; S.tm = 0; S.gifts = []; houseLit.fill(1); S.village.carolers.groups.forEach(g => g.met = 0); S.L.houses.forEach((h, i) => { const t = S.targets.includes(h); h.done = false; h.target = t; setHouse(h, t ? 0 : 2); }); S.markers.forEach(m => { m.g.visible = true; m.a.value = 1; }); S.car.gifts.forEach(g => { g.visible = true; if (g.home) { g.position.copy(g.home); } else g.home = g.position.clone(); if (g.parent !== S.car.body.children.find(c => c === g.parent)) { } }); ui.gifts(12); }
function toStart() { S.phys.place(-39.0, 73.5, Math.PI - .16); S.mid = false; }
function rescue() { const p = S.phys.pos; let b = 1e9, hit = null; S.L.roads.forEach(r => r.c.forEach(([x, z], i) => { const d = Math.hypot(x - p.x, z - p.z); if (d < b) { b = d; const n = r.c[Math.min(i + 2, r.c.length - 1)], m = r.c[Math.max(0, i - 2)]; hit = [x, z, Math.atan2(n[0] - m[0], n[1] - m[1])]; } })); S.phys.place(...hit); ui.toast('Back on the road'); S.camInit = false; }
onFull((on, escaped) => { ui.full(on, () => setFull(!isFull()), desktop); if (escaped && S.state === 'play' && !TEST) togglePause(true); });
function startGame() { if (S.state === 'play') return; if (!TEST) enterFull(); sound.start(); reset(); toStart(); S.village.colliders.forEach(c => { if (c.dead) { c.dead = 0; S.village.group.children.forEach(m => { if (m.userData.cell === c.snowman) m.visible = true; }); } }); S.state = 'play'; S.intro = 0; ui.play(); S.introFrom = camera.position.clone(); S.introQ = camera.quaternion.clone(); ui.toast('Twelve houses are still dark. Pull up at each one.', 6); S.hintT = 0; sound.quiet = false; }
S.startGame = () => startGame();
function togglePause(force) { if (S.state === 'play' || (S.state === 'pause' && !force)) { S.state = S.state === 'play' ? 'pause' : 'play'; if (S.state === 'play' && !TEST) enterFull(); ui.pause(S.state === 'pause', () => togglePause()); sound.quiet = S.state === 'pause'; if (sound.on) S.state === 'pause' ? sound.ctx.suspend() : sound.ctx.resume(); } }
function deliver(m) {
  const h = m.h; h.done = true; const k = 12 - S.left; S.left--; ui.gifts(S.left); const gi = S.car.gifts[11 - k]; const from = gi.getWorldPosition(V3()); gi.visible = false; const f = S.car.makeGift(.32, .22, .30, 11 - k); f.position.copy(from); scene.add(f); const to = h.door.clone(); to.y = Math.max(S.ground.heightAt(to.x, to.z), h.y + .1) + .02; sound.toss(); S.anim.push({ t: 0, f: () => {}, tick(dt) { this.t += dt; const u = clamp(this.t / 1.05); f.position.lerpVectors(from, to, u); f.position.y = lerp(from.y, to.y, u) + 4 * u * (1 - u) * 2.6; f.rotation.set(u * 6.28, u * 3 + h.rot, 0); if (u >= 1 && !this.l) { this.l = 1; sound.deliver(k); for (let i = 0; i < 10; i++) S.powder.emit(to.x, to.y + .05, to.z, (Math.random() - .5) * 2, Math.random() * 1.2, (Math.random() - .5) * 2, .10, .6, .3); } if (u >= 1) { f.rotation.set(0, h.rot, 0); const w = clamp((this.t - 1.05) / 1.6); const fl = w < .35 ? (Math.sin(w * 90) > 0 ? .8 : .25) * w * 2.2 : 1; setHouse(h, w < .5 ? fl : lerp(1, 2, (w - .5) * 2)); if (w >= 1) return true; } } });
  S.anim.push({ t: 0, tick(dt) { this.t += dt; m.a.value = Math.max(0, 1 - this.t * 1.5) + Math.max(0, .25 - this.t) * 8; if (this.t > 1) { m.g.visible = false; return true; } } }); const nm = h.name === 'Lookout hut' || h.name === 'Schoolhouse' || h.name === 'Bakery' ? 'The ' + h.name.toLowerCase() : h.name === 'Clockmaker' ? "The clockmaker's" : h.name + ' house'; ui.delivered(nm, S.left); if (S.left === 0) S.anim.push({ t: 0, tick(dt) { this.t += dt; if (this.t > 4.2) { finish(); return true; } } });
}
function finish() { S.state = 'end'; S.endT = 0; const used = S.tm; sound.toll(4, 1.7); S.fw = 0; ui.end(12 - S.left, used, GAME_SECONDS, () => { S.state = 'title'; startGame(); }); }

// ------------------------------------------------------------ per-frame
const _v = V3(), camPos = V3(), camLook = V3(), camVel = V3(), prevCam = V3(); let shake = 0, fov = 52;
function clearView(from, to) { // stop the camera from sinking into walls or hillsides
  let best = 1; const n = 14; for (let i = 3; i <= n; i++) { const t = i / n, x = lerp(from.x, to.x, t), y = lerp(from.y, to.y, t), z = lerp(from.z, to.z, t); let hit = y < S.ground.surfaceAt(x, z) + .45; if (!hit) for (const b of S.village.occ) { const dx = x - b.x, dz = z - b.z; if (dx * dx + dz * dz > 260) continue; const c = Math.cos(b.rot), s = Math.sin(b.rot); if (Math.abs(dx * c - dz * s) < b.w / 2 + .5 && Math.abs(dx * s + dz * c) < b.d / 2 + .5 && y < b.top + 1) { hit = true; break; } } if (hit) { best = Math.max(.25, (i - 1) / n); break; } } return best;
}
let clr = 1;
function updateCamera(dt) {
  const p = S.phys, s = Math.sin(p.yaw), c = Math.cos(p.yaw), sp = Math.abs(p.vf); mouse.t += dt; if (mouse.t > 1.6 && !drag) { mouse.yaw = damp(mouse.yaw, 0, 2.2, dt); mouse.pitch = damp(mouse.pitch, 0, 2.2, dt); }
  if (S.freeCam) { S.freeCam(camera, dt); return; }
  if (S.state === 'title' || S.state === 'load' || S.state === 'end') { const t = S.time * .035 + .4; let r = 66, h = 27, cx = SQUARE.x + 4, cz = SQUARE.z - 6, look = 5; if (S.state === 'end') { S.endT += dt; r = 58; h = 25; look = 24; } const a = S.titleA ?? (t * 1.0); camPos.set(cx + Math.sin(a) * r, SQUARE.y + h + Math.sin(t * 1.7) * 3, cz + Math.cos(a) * r); camera.position.copy(camPos); camera.lookAt(cx, SQUARE.y + look, cz); camera.fov = S.state === 'end' ? 58 : 42; camera.updateProjectionMatrix(); S.camInit = false; return; }
  const rev = p.reversing && sp > 1 ? 1 : 0; const back = key.KeyB ? Math.PI : 0;
  if (S.camMode === 1) { S.car.car.updateMatrixWorld(); _v.set(0, 1.33, .52).applyMatrix4(S.car.body.matrixWorld); camera.position.copy(_v); _v.set(Math.sin(mouse.yaw + back) * 10, .30, Math.cos(mouse.yaw + back) * 10 + .8).applyMatrix4(S.car.body.matrixWorld); camera.up.set(0, 1, 0); camera.lookAt(_v); fov = damp(fov, 66 + sp * .4, 4, dt); camera.fov = fov; camera.updateProjectionMatrix(); return; }
  const D = S.camMode === 2 ? 9.2 : 5.35, Hh = S.camMode === 2 ? 4.0 : 1.95; const vd = sp > 2 ? Math.atan2(p.vx * Math.sign(p.vf), p.vz * Math.sign(p.vf)) : p.yaw; let da = Math.atan2(Math.sin(vd - p.yaw), Math.cos(vd - p.yaw)); const want = p.yaw + da * .45 + p.yr * -.04; if (!S.camInit) { S.cy = want; S.cd = D; S.ch = p.pos.y; S.camInit = true; clr = 1; } let dy = Math.atan2(Math.sin(want - S.cy), Math.cos(want - S.cy)); S.cy += dy * (1 - Math.exp(-dt * (3.4 + sp * .12))); S.ch = damp(S.ch, p.pos.y, 9, dt); S.cd = damp(S.cd, D + sp * .055 - Math.max(-1.2, Math.min(1.2, (p.acc || 0) * -.05)), 4, dt);
  const a = S.cy + mouse.yaw + back, el = mouse.pitch, dist = S.cd; const piv = V3(p.pos.x, S.ch + 1.15, p.pos.z); camPos.set(p.pos.x - Math.sin(a) * dist * Math.cos(el), S.ch + Hh + Math.sin(el) * dist, p.pos.z - Math.cos(a) * dist * Math.cos(el)); const k = clearView(piv, camPos); clr = damp(clr, k, k < clr ? 16 : 2.5, dt); const eye = piv.clone().lerp(camPos, clr); eye.y = Math.max(eye.y, S.ground.surfaceAt(eye.x, eye.z) + .5); shake = damp(shake, 0, 7, dt); if (shake > .001) { eye.x += (Math.random() - .5) * shake; eye.y += (Math.random() - .5) * shake; }
  camLook.set(p.pos.x + Math.sin(a) * 3.2, S.ch + 1.02 - Math.sin(el) * 1.2, p.pos.z + Math.cos(a) * 3.2); fov = damp(fov, 52 + Math.min(sp, 18) * .75, 3, dt); camera.position.copy(eye); camera.up.set(0, 1, 0); camera.lookAt(camLook); camera.fov = fov;
  if (S.intro < 1 && S.introFrom) { S.intro = Math.min(1, S.intro + dt / 2.6); const e = S.intro * S.intro * (3 - 2 * S.intro), ep = camera.position.clone(), eq = camera.quaternion.clone(); camera.position.lerpVectors(S.introFrom, ep, e); camera.position.y += Math.sin(e * Math.PI) * 5; camera.quaternion.slerpQuaternions(S.introQ, eq, e); camera.fov = lerp(42, fov, e); } camera.updateProjectionMatrix();
}
const prevW = [null, null, null, null]; let acc = 0;
function updateWorld(dt, force) {
  S.time += dt; G.uTime.value = S.time; const p = S.phys, playing = S.state === 'play';
  if (playing) { readInput(dt); acc += dt; const h = 1 / 120; let n = 0; while (acc >= h && n++ < 12) { p.step(h, inp); acc -= h; } S.tm += dt; } else if (S.state === 'end') { acc += dt; while (acc >= 1 / 120) { p.step(1 / 120, { throttle: 0, steer: 0, hand: true }); acc -= 1 / 120; } } else if (force) p.step(1 / 120, { throttle: 0, steer: 0, hand: true });
  for (const h of p.hits) { const soft = h.col.snow || h.col.snowman || h.col.tree || h.col.carol; if (playing) sound.hit(h.v, soft); shake = Math.min(.28, shake + h.v * .018); const y = p.pos.y; if (h.col.snowman) { S.village.group.children.forEach(m => { if (m.userData.cell === h.col.snowman) m.visible = false; }); for (let i = 0; i < 60; i++) S.powder.emit(h.x + (Math.random() - .5) * .6, y + Math.random() * 1.5, h.z + (Math.random() - .5) * .6, p.vx * .6 + (Math.random() - .5) * 5, 1 + Math.random() * 3.5, p.vz * .6 + (Math.random() - .5) * 5, .10 + Math.random() * .14, 1.1, .6); ui.toast('Sorry, Frosty'); } else if (h.col.carol) ui.toast('Mind the carol singers!', 2); else if (h.col.tree) for (let i = 0; i < 46; i++) { const a = Math.random() * 6.28, r = Math.random() * 1.9; S.powder.emit(h.col.x + Math.cos(a) * r, y + 2 + Math.random() * 2.6, h.col.z + Math.sin(a) * r, 0, -Math.random(), 0, .12 + Math.random() * .16, 1.4, .5); } else for (let i = 0; i < 14; i++) S.powder.emit(h.x - h.nx * .6, y + .3 + Math.random() * .5, h.z - h.nz * .6, h.nx * 2 + (Math.random() - .5) * 2, 1 + Math.random() * 1.5, h.nz * 2 + (Math.random() - .5) * 2, .1, .7, .4); } p.hits.length = 0;
  // pose
  const C = S.car, c = Math.cos(p.yaw), s = Math.sin(p.yaw); C.car.position.copy(p.pos); C.car.rotation.set(p.pitch, p.yaw, p.roll, 'YXZ'); C.body.position.y = clamp(p.by[0], -.05, .05); C.body.rotation.set(p.bp[0], 0, p.br[0]);
  for (let i = 0; i < 4; i++) { const w = C.wheels[i]; w.st.rotation.y = (w.front ? p.steer * 1.05 : 0) + (w.sx < 0 ? Math.PI : 0); w.sp.rotation.x = p.spin * (w.sx < 0 ? -1 : 1); const plane = p.pos.y + Math.sin(-p.pitch) * w.z + Math.sin(p.roll) * w.sx * WHEEL.x; w.st.position.y = WHEEL.r + clamp((p.wh[i] - plane) * .8, -.05, .07); }
  C.steering.rotation.z = -p.steer * 2.2 * -1; C.tailM.uniforms.uB.value = damp(C.tailM.uniforms.uB.value, p.braking && playing ? 1.6 : .42, 18, dt); C.tailM.uniforms.uR.value = p.reversing ? 1 : 0; S.powder.U.uTail.value.set(p.pos.x - s * 1.7, p.pos.y + .55, p.pos.z - c * 1.7, .05 + C.tailM.uniforms.uB.value * .12); G.uCarPos.value.copy(p.pos); G.uCarRot.value.set(s, c); C.car.position.y -= .028 * (1 - p.off * .3);
  // tracks and spray
  for (let i = 0; i < 4; i++) { const w = C.wheels[i], x = p.pos.x + w.sx * WHEEL.x * c + w.z * s, z = p.pos.z - w.sx * WHEEL.x * s + w.z * c, pv = prevW[i]; const br = S.ground.bridgeAt(x, z) > -100; if (pv && !force) { const d = Math.hypot(x - pv[0], z - pv[1]); if (d > .05 && d < 3) { S.tracks.add(pv[0], pv[1], x, z, pv[2], lerp(.62, 1, p.off), clamp(p.slip / 3 + (inp.hand ? .5 : 0))); prevW[i] = [x, z, pv[2] + d]; if (playing) { const e = p.off * Math.abs(p.vf) * .05 + clamp((p.slip - .8) / 4) * .9 + (inp.throttle > 0 && Math.abs(p.vf) < 5 && !w.front ? .22 : 0) + Math.abs(p.vf) * .012; if (Math.random() < e * dt * 90) { const y = p.wh[i] + .06; const k = .5 + clamp(p.slip / 5); S.powder.emit(x - s * .2, y, z - c * .2, p.vx * .35 - s * 1.0 + (Math.random() - .5) * 1.4 + c * p.vl * .5, .5 + Math.random() * 1.6 * k, p.vz * .35 - c * 1.0 + (Math.random() - .5) * 1.4 - s * p.vl * .5, .07 + Math.random() * .10, .45 + Math.random() * .5, .16 + .24 * k * Math.max(p.off, clamp(p.slip / 4))); } } } else if (d >= 3) prevW[i] = [x, z, 0]; } else prevW[i] = [x, z, 0]; }
  S.tracks.flush(p.pos.x, p.pos.z); S.powder.update(dt, S.ground.surfaceAt);
  // exhaust breath
  if (Math.random() < dt * (playing ? 16 : 0)) { _v.set(-.32, .235, -1.72).applyMatrix4(C.car.matrixWorld); S.powder.emit(_v.x, _v.y, _v.z, -s * 1.1 + p.vx * .5, .45, -c * 1.1 + p.vz * .5, .06, 1.1, .13); }
  if (playing && S.left > 0) { let nb = null, nd = 1e9; for (const m of S.markers) if (!m.h.done) { const d = Math.hypot(m.h.stop.x - p.pos.x, m.h.stop.z - p.pos.z); if (d < nd) { nd = d; nb = m; } if (d < 5.2 && Math.abs(p.vf) < 7.5) { deliver(m); break; } } S.near = nb; S.nearD = nd; }
  const minute = Math.min(CLOCK0 + S.tm / GAME_SECONDS * 20, 1440); if (playing) { if (Math.floor(minute) !== S.lastMin) { S.lastMin = Math.floor(minute); S.village.clock.draw(minute); } if (minute >= 1440 && !S.mid) { S.mid = true; sound.toll(12, 1.9); if (S.left) ui.toast(`Midnight. ${S.left} still to go, and Santa never leaves early.`, 6); } if (Math.abs(p.vf) > 7.5 && S.nearD < 6) { ui.hint('Slow down to deliver'); } }
  S.anim = S.anim.filter(a => !a.tick(dt)); S.markers.forEach((m, i) => { if (!m.g.visible) return; m.gift.rotation.y = S.time * .9 + i; m.gift.position.y = m.gy + Math.sin(S.time * 1.7 + i) * .12; m.gift.scale.setScalar(Math.min(1, m.a.value)); }); S.lf.update();
  if (S.state === 'end') { S.fw -= dt; if (S.fw < 0 && S.endT < 26) { S.fw = .35 + Math.random() * .9; firework(); if (Math.random() < .3) firework(); } } tickFire(dt);
  updateCamera(dt); camVel.copy(camera.position).sub(prevCam).divideScalar(Math.max(dt, 1e-3)); if (camVel.length() > 60) camVel.set(0, 0, 0); prevCam.copy(camera.position); S.snowfall.U.uCamV.value.lerp(camVel, .35);
  C.car.updateMatrixWorld(true); const sU = S.snowfall.U; sU.uHP.value.set(0, .64, 1.6).applyMatrix4(C.body.matrixWorld); sU.uHD.value.set(0, -.035, 1).transformDirection(C.body.matrixWorld); sU.uPxH.value = S.pxH / (2 * Math.tan(camera.fov * Math.PI / 360)); S.village.bulbs.material.uniforms.uH.value = S.village.glows.material.uniforms.uH.value = sU.uPxH.value;
  // moon shadow follows the view, snapped to texels
  const fx = V3(); camera.getWorldDirection(fx); const ctr = V3(camera.position.x + fx.x * 38, S.ground.surfaceAt(clamp(camera.position.x + fx.x * 38, -250, 250), clamp(camera.position.z + fx.z * 38, -310, 190)), camera.position.z + fx.z * 38); if (S.state !== 'play' && !S.freeCam) ctr.set(SQUARE.x, SQUARE.y, SQUARE.z); const m = S.moon, ps = 124 / m.shadow.mapSize.x; const rt = V3().crossVectors(V3(0, 1, 0), MOON_DIR).normalize(), up = V3().crossVectors(MOON_DIR, rt); const a = Math.round(ctr.dot(rt) / ps) * ps, b = Math.round(ctr.dot(up) / ps) * ps, d = ctr.dot(MOON_DIR); m.target.position.set(0, 0, 0).addScaledVector(rt, a).addScaledVector(up, b).addScaledVector(MOON_DIR, d); m.position.copy(m.target.position).addScaledVector(MOON_DIR, 170); m.target.updateMatrixWorld(); m.updateMatrixWorld();
  S.forest.update(camera.position, force); S.village.star.rotation.y = Math.atan2(camera.position.x - S.village.star.position.x, camera.position.z - S.village.star.position.z); S.terrain.userData.update(camera.position); if (playing || S.state === 'pause') ui.hud(S, minute); if (sound.on) sound.set(p.vf, inp.throttle, p.slip, p.off || 0, dt);
  { // the choirs: they sing, look round as Santa passes, wave, and wave harder at the horn
    const K = S.village.carolers; K.update(dt, p.pos, playing && !!sound.h, i => lips(CAROLS[i], sound.songTime(i, S.time)), (...a) => S.powder.emit(...a)); if (sound.on) { const e = camera.matrixWorld.elements; sound.choirs(K.groups.map(g => { const dx = g.x - camera.position.x, dz = g.z - camera.position.z, d = Math.hypot(dx, dz) || 1; return { song: g.song, d, pan: (dx * e[0] + dz * e[2]) / d, front: .5 - .5 * (dx * e[8] + dz * e[10]) / d }; })); }
    if (playing) for (const g of K.groups) if (g.d < 15 && !g.met && S.tm > 7) { g.met = 1; ui.toast(`\u266a ${CAROLS[g.song].title}`, 3); } }
}

// ------------------------------------------------------------ fireworks over the lake for a full round
function firework() { // sparks with trails; motion is solved in the vertex shader
  const n = 210, T = 12, u = SQUARE.x - camera.position.x, w = SQUARE.z - camera.position.z, a = Math.atan2(w, u) + (Math.random() - .5) * .95, r = 120 + Math.random() * 50;
  const c = V3(SQUARE.x + Math.cos(a) * r, SQUARE.y + 66 + Math.random() * 36, SQUARE.z + Math.sin(a) * r), pal = [[1, .55, .18], [1, .20, .10], [.30, 1, .34], [1, .80, .50], [.45, .62, 1]], c1 = pal[Math.random() * 5 | 0], c2 = Math.random() < .4 ? pal[Math.random() * 5 | 0] : c1, K = 34 + Math.random() * 12;
  const v = new Float32Array(n * T * 3), s = new Float32Array(n * T * 2), col = new Float32Array(n * T * 3); let q = 0;
  for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + .5) / n, t = i * 2.39996 + Math.random() * .3, m = Math.sqrt(1 - y * y), k = K * (i % 3 ? 1 : .55) * (.92 + Math.random() * .16), C = i % 3 ? c1 : c2, id = Math.random(); for (let j = 0; j < T; j++, q++) { v.set([m * Math.cos(t) * k, y * k, m * Math.sin(t) * k], q * 3); s.set([j / T, id], q * 2); col.set(C, q * 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(v, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 2)); g.setAttribute('aC', new THREE.BufferAttribute(col, 3));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { o: { value: c }, t: { value: 0 }, h: { value: S.pxH } }, vertexShader: `uniform vec3 o; uniform float t, h; attribute vec2 aS; attribute vec3 aC; varying vec3 vC; void main(){ float q = max(t - aS.x * .34 * min(1., .3 + t), 0.); float e = 1. - exp(-1.7 * q); vec3 p = o + position * e / 1.7 - vec3(0., 2.6 * q * q * .8, 0.); vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; float life = clamp(1. - t / (2.3 + aS.y * .8), 0., 1.); float tw = t > 1.2 ? .55 + .9 * step(.5, fract(aS.y * 17. + t * 9.)) : 1.; vC = mix(aC, vec3(1.,.95,.85), exp(-t * 5.)) * pow(life, 1.4) * pow(1. - aS.x, 2.2) * tw * (1. + 5. * exp(-t * 7.)); gl_PointSize = max(2., .62 * (1. - aS.x * .5) * h / -mv.z); }`, fragmentShader: `varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vC * exp(-r * r * 4.) * 5.5, 1.); }` }));
  m.frustumCulled = false; scene.add(m); S.fire.push({ m, t: 0 }); if (sound.on) sound.noise(.9, 260, .16);
}
function tickFire(dt) { S.fire = S.fire.filter(f => { f.t += dt; f.m.material.uniforms.t.value = f.t; if (f.t < 3.2) return true; scene.remove(f.m); f.m.geometry.dispose(); f.m.material.dispose(); return false; }); }

function frameRender(dt) {
  renderer.info.reset(); const C = S.car; // one face of the car's reflection cube per frame
  if (S.state !== 'title' || S.cubeFace < 6 || TEST) { S.cubeFace = ((S.cubeFace ?? 0) + 1) % 6; const cc = S.cubeCam; cc.position.copy(S.phys.pos); cc.position.y += 1.0; if (cc.coordinateSystem !== renderer.coordinateSystem) { cc.coordinateSystem = renderer.coordinateSystem; cc.updateCoordinateSystem(); } cc.updateMatrixWorld(true); const hide = [C.car, S.snowfall, S.powder.mesh, S.smoke, S.lake.mesh], vis = hide.map(o => o.visible); hide.forEach(o => o.visible = false); const au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; S.cubeRT.texture.generateMipmaps = S.cubeFace === 5 || S.cubeFace === 2; renderer.setRenderTarget(S.cubeRT, S.cubeFace); renderer.clear(); renderer.render(scene, cc.children[S.cubeFace]); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = au; hide.forEach((o, i) => o.visible = vis[i]); }
  S.lake.update(renderer, scene, camera, [S.snowfall, S.powder.mesh, S.lake.mesh, S.river, S.beam]); S.post.render(scene, camera, S.time);
}
let last = 0, ft = 16, slow = 0, fast = 0;
function loop(t) {
  requestAnimationFrame(loop); const raw = t - last; last = t; if (S.state === 'pause') { return; } const dt = clamp(raw / 1000, .001, .05); updateWorld(dt); frameRender(dt);
  // dynamic resolution keeps slower machines fluid
  if (raw < 200) { ft = lerp(ft, raw, .05); if (ft > 21) { slow += raw; fast = 0; } else if (ft < 12) { fast += raw; slow = 0; } else slow = fast = 0; if (slow > 1400 && (S.drs || 1) > .5) { S.drs = Math.max(.5, (S.drs || 1) - .125); slow = 0; resize(); } if (fast > 9000 && (S.drs || 1) < 1) { S.drs = Math.min(1, (S.drs || 1) + .125); fast = 0; resize(); } }
}
// test hooks: deterministic stepping for captures
S.step = (dt = 1 / 60, n = 1) => { for (let i = 0; i < n; i++) updateWorld(dt); frameRender(dt); }; S.render = frameRender; S.update = updateWorld; S.resize = resize; S.finish = finish; S.deliver = deliver; S.setHouse = setHouse; S.pauseToggle = togglePause;
// test autopilot: follows a list of [x, z] points
S.follow = (pts, vmax = 11) => { let k = S.autoK = 0; S.auto = (i) => { const p = S.phys.pos; while (k < pts.length - 1 && Math.hypot(pts[k][0] - p.x, pts[k][1] - p.z) < 5) k++; const a = Math.atan2(pts[k][0] - p.x, pts[k][1] - p.z), d = Math.atan2(Math.sin(a - S.phys.yaw), Math.cos(a - S.phys.yaw)); i.steer = clamp(d * 1.8, -1, 1); const v = vmax * (1 - .55 * Math.min(1, Math.abs(d))); i.throttle = S.phys.vf < v ? 1 : S.phys.vf > v + 2 ? -.6 : 0; i.hand = false; S.autoK = k; }; };
S.setQuality = n => { try { localStorage.setItem('santa-q', n); } catch { } location.reload(); }; ui.quality(qName, S.setQuality);
boot().catch(e => { console.error(e); ui.fatal('Something went wrong while loading: ' + e.message); });
