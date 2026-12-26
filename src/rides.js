// Santa's three ways round the village: the car (CarPhysics), on foot, and the flying sleigh. One object, so that camera, map and deliveries need not care.
import { clamp, lerp, damp, smooth } from './core.js';
import { CarPhysics } from './physics.js';

export const RIDES = ['car', 'foot', 'sleigh'];
export const SANTA_R = .36, CEILING = 48;

export class Rider extends CarPhysics {
  /** posts: tall things the sleigh goes round, [{ x, z, r, top }] */
  constructor(ground, L, colliders, occ, posts) {
    super(ground, L, colliders); this.mode = 'car'; this.posts = posts; this.grounded = true; this.alt = 0; this.low = false; this.run = 0; this.phase = 0; this.air = 0; this.cam = 0; this.vup = 0;
    // height of everything the sleigh may have to clear, in a coarse grid
    this.og = new Map(); const C = 12, put = (o, R) => { for (let i = Math.floor((o.x - R) / C); i <= Math.floor((o.x + R) / C); i++) for (let j = Math.floor((o.z - R) / C); j <= Math.floor((o.z + R) / C); j++) { const k = i * 1000 + j; (this.og.get(k) || this.og.set(k, []).get(k)).push(o); } };
    for (const b of occ) if (b.ridge) put({ x: b.x, z: b.z, c: Math.cos(b.rot), s: Math.sin(b.rot), hw: b.w / 2 + 1.5, hd: b.d / 2 + 1.7, ridge: b.ridge, tan: b.tan, chim: b.chim }, Math.hypot(b.w, b.d) / 2 + 2);
    for (const c of colliders) { const y = ground.heightAt(c.x, c.z); if (c.tree === 1) { const s = (c.r - .1) / .28; put({ x: c.x, z: c.z, cone: 2.5 * s, top: y + 12 * s, y }, 2.5 * s + 1); } else if (c.lamp) put({ x: c.x, z: c.z, r: .6, flat: y + 4.6 }, 2); else if (c.box && c.R < 4 && !c.carol) put({ x: c.x, z: c.z, r: 2.1, flat: y + 3.1 }, 3); else if (c.carol) put({ x: c.x, z: c.z, r: 2.3, flat: y + 2.6 }, 3); else if (c.seg) put({ x: c.x, z: c.z, c, r: .5, flat: (c.fence ? y : ground.surfaceAt(c.x, c.z)) + 1.5 }, c.R); else if (c.snowman) put({ x: c.x, z: c.z, r: .9, flat: y + 2.3 }, 2); }
  }
  get wide() { return this.mode === 'car' ? 1.6 : .8; }
  setMode(m) { this.mode = m; this.cOff = m === 'car' ? [.86, -.86, 0] : [0]; this.cR = m === 'car' ? .73 : SANTA_R; this.off = 0; this.slip = this.acc = this.yr = this.steer = 0; this.braking = this.reversing = false; this.pitch = this.roll = 0; this.jumped = true; }
  /** the lowest height at which the sleigh can pass over a point */
  top(x, z) {
    let h = Math.max(this.g.surfaceAt(x, z), .25); const l = this.og.get(Math.floor(x / 12) * 1000 + Math.floor(z / 12)); if (l) for (const o of l) { const dx = x - o.x, dz = z - o.z;
      if (o.ridge) { const lx = Math.abs(dx * o.c - dz * o.s), lz = Math.abs(dx * o.s + dz * o.c); if (lx < o.hw && lz < o.hd) h = Math.max(h, o.ridge - lx * o.tan + .55); if (o.chim && Math.hypot(x - o.chim.x, z - o.chim.z) < 1.3) h = Math.max(h, o.chim.y + .7); }
      else if (o.cone) { const d = Math.hypot(dx, dz) - .5; if (d < o.cone) h = Math.max(h, lerp(o.top, o.y + 1.5, Math.max(0, d) / o.cone)); }
      else if (o.c) { const ax = o.c.a[0], az = o.c.a[1], ux = o.c.b[0] - ax, uz = o.c.b[1] - az, t = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz)); if (Math.hypot(x - ax - ux * t, z - az - uz * t) < o.r) h = Math.max(h, o.flat); }
      else if (Math.hypot(dx, dz) < o.r) h = Math.max(h, o.flat); } return h;
  }
  /** height needed now to clear what lies ahead of the team */
  need(reach = 1) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw), v = Math.max(0, this.vf), far = 9.5 + v * 1.7 * reach; let n = -1e3; for (let d = -1.4; d < far; d += 1.4) for (const o of [-.95, 0, .95]) { const h = this.top(this.pos.x + s * d + c * o, this.pos.z + c * d - s * o) - Math.max(0, d - 9) * .62; if (h > n) n = h; } return n; }
  /** can Santa or the car stand here? */
  free(x, z) {
    if (this.mode === 'car' && this.g.roadAt(x, z) > 1) return false; const p = this.pos.clone(), v = [this.vx, this.vz, this.yr]; this.pos.x = x; this.pos.z = z; this.vx = this.vz = 0; const n = this.hits.length, r = this.cR; this.cR = r + .15; this.collide(); this.cR = r; const d = Math.hypot(this.pos.x - x, this.pos.z - z); this.pos.copy(p); [this.vx, this.vz, this.yr] = v; this.hits.length = n; return d < .01;
  }
  place(x, z, yaw) { super.place(x, z, yaw); this.vf = this.vl = this.run = this.air = this.vup = 0; this.grounded = this.mode !== 'sleigh'; this.fresh = true; if (this.mode === 'sleigh') { this.alt = 5; this.low = false; this.gs = this.pos.y; this.pos.y = this.need(0); } }
  step(dt, inp) { this.mode === 'car' ? super.step(dt, inp) : this.mode === 'foot' ? this.walk(dt, inp) : this.fly(dt, inp); }

  // ---- on foot: walk towards where the stick points as seen from the camera; a brisk walk becomes a run
  walk(dt, inp) {
    const t = inp.throttle, q = inp.steer, m = Math.min(1, Math.hypot(t, q)), go = m > .08; if (go) { const a = this.cam + Math.atan2(q, t), d = Math.atan2(Math.sin(a - this.yaw), Math.cos(a - this.yaw)); this.yr = clamp(d * 9, -8, 8); this.yaw += this.yr * dt; this.run = Math.min(4, this.run + dt * (Math.abs(d) > 1.2 ? -3 : 1)); this.run = Math.max(0, this.run); } else { this.run = Math.max(0, this.run - dt * 5); this.yr = 0; }
    const rd = this.g.bridgeAt(this.pos.x, this.pos.z) > -100 ? -2 : this.g.roadAt(this.pos.x, this.pos.z); this.off = clamp((rd - .3) / 1.6); const want = go ? m * lerp(3.4, 8.4, smooth(.25, 1.9, this.run)) * (1 - this.off * .10) : 0; let v = damp(Math.max(0, this.vf), want, this.grounded ? (go ? 6 : 10) : 1.5, dt);
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw); this.vx = s * v; this.vz = c * v; this.pos.x += this.vx * dt; this.pos.z += this.vz * dt; this.collide(); v = this.vx * s + this.vz * c; this.vf = Math.max(0, v); this.vl = 0; this.acc = 0;
    const g = this.g.surfaceAt(this.pos.x, this.pos.z) - .045 * this.off; if (this.grounded) { if (inp.hand && !this.jumped) { this.grounded = false; this.vup = 4.7; } else this.pos.y = this.fresh ? g : damp(this.pos.y, g, 20, dt); } else { this.vup -= 12.5 * dt; this.pos.y += this.vup * dt; if (this.pos.y <= g && this.vup < 0) { this.pos.y = g; this.grounded = true; this.landed = true; } } this.jumped = !!inp.hand; this.fresh = false;
    if (this.grounded) this.phase += v * dt * Math.PI / lerp(.62, 1.75, clamp(v / 8.4));
  }

  // ---- the sleigh: holds its height by itself, and lifts over anything in the way
  fly(dt, inp) {
    const g = Math.max(this.g.surfaceAt(this.pos.x, this.pos.z), .25), th = inp.throttle, up = inp.up || 0; let v = this.vf; const onSnow = this.pos.y < g + .15 && this.alt < .6;
    let a = th > 0 ? (v < 0 ? 12 : 8.5 * Math.max(0, 1 - Math.pow(Math.max(v, 0) / 21, 1.7))) * th : th < 0 ? (v > .3 ? 13 : 4 * Math.max(0, 1 - Math.abs(v) / 4)) * th : 0; a -= v * (onSnow ? .30 : .13) + Math.sign(v) * Math.min(Math.abs(v) * 3, onSnow ? .8 : .35); v += a * dt; this.acc = a; this.braking = th < 0 && v > .4; this.reversing = v < -.2 && th < 0;
    this.steer = inp.steer; this.yr = damp(this.yr, inp.steer * lerp(1.0, 1.28, clamp(Math.abs(v) / 9)) * lerp(1, .80, clamp((v - 10) / 12)), 3.6, dt); this.yaw += this.yr * dt; const s = Math.sin(this.yaw), c = Math.cos(this.yaw); // the sleigh swings out a little before it follows the reindeer
    const k = 1 - Math.exp(-3.4 * dt); this.vx = lerp(this.vx, s * v, k * 1.6 > 1 ? 1 : k * 1.6); this.vz = lerp(this.vz, c * v, k * 1.6 > 1 ? 1 : k * 1.6); this.vf = v; this.vl = this.vx * c - this.vz * s; this.slip = onSnow ? Math.abs(this.vl) : 0; this.pos.x += this.vx * dt; this.pos.z += this.vz * dt;
    // tall things: go round
    for (const p of this.posts) if (this.pos.y < p.top) for (const o of [0, 4, 7.6]) { const dx = this.pos.x + s * o - p.x, dz = this.pos.z + c * o - p.z, d = Math.hypot(dx, dz) || 1; if (d < p.r) { const nx = dx / d, nz = dz / d, e = Math.min(p.r - d, 14 * dt); this.pos.x += nx * e; this.pos.z += nz * e; this.yr += clamp(nx * c - nz * s, -1, 1) * (o ? 7 : 0) * dt; this.vf = Math.min(this.vf, Math.max(7, this.vf - 26 * dt)); } }
    this.pos.x = clamp(this.pos.x, -226, 220); this.pos.z = clamp(this.pos.z, -288, 178);
    // height
    this.gs = damp(this.gs ?? g, g, 1.6, dt); if (up) { this.alt = clamp(this.alt + up * lerp(7, 11, clamp(this.alt / 20)) * dt, 0, CEILING); this.low = up < 0 && this.alt < 2.5; } else if (!this.low && this.alt < 5 && v > 4) this.alt = Math.min(5, this.alt + 4 * dt);
    this.tick = (this.tick || 0) + 1; if (this.tick % 2 || this.nd === undefined || this.fresh) this.nd = this.need(); this.fresh = false; const want = Math.max((this.alt < .6 ? g : this.gs) + this.alt, this.nd + (this.alt > .6 ? .5 : 0)), vy = clamp((want - this.pos.y) * 2.6, -9, 17); this.vup = damp(this.vup, vy, vy > this.vup ? 9 : 4, dt); this.pos.y += this.vup * dt;
    const lo = this.top(this.pos.x, this.pos.z); if (this.pos.y < lo) { this.pos.y = damp(this.pos.y, lo, 24, dt); if (this.pos.y < g) this.pos.y = g; this.vup = Math.max(this.vup, 0); } this.grounded = this.pos.y < g + .15; this.off = this.grounded ? clamp((this.g.roadAt(this.pos.x, this.pos.z) - .3) / 1.6) : 0;
    const sl = this.grounded ? -Math.atan(this.slope(s, c)) : -Math.atan2(this.vup, Math.max(Math.abs(v), 7)) * .75; this.pitch = damp(this.pitch, sl + (this.grounded ? 0 : clamp(-a * .010, -.08, .10)), 4.5, dt); this.roll = damp(this.roll, this.grounded ? 0 : clamp(-this.yr * (4 + Math.abs(v)) * .024, -.55, .55), 4, dt);
  }
}
