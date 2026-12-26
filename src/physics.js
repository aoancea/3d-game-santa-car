import * as THREE from 'three';
import { clamp, lerp, damp, AREA } from './core.js';
import { shoreT } from './layout.js';
import { WHEEL } from './carModel.js';

export class CarPhysics {
  constructor(ground, L, colliders) { this.g = ground; this.L = L; this.pos = new THREE.Vector3(); this.yaw = 0; this.vx = this.vz = 0; this.yr = 0; this.steer = 0; this.pitch = this.roll = 0; this.bp = [0, 0]; this.br = [0, 0]; this.by = [0, 0]; this.vf = this.vl = 0; this.spin = 0; this.hits = []; this.rear = 0; this.wh = [0, 0, 0, 0]; this.up = new THREE.Vector3(0, 1, 0); this.grid = new Map(); this.vy = 0; this.cOff = [.86, -.86, 0]; this.cR = .73; const C = 16; colliders.forEach(c => { const r = (c.R || c.r || 1) + 2; for (let i = Math.floor((c.x - r) / C); i <= Math.floor((c.x + r) / C); i++) for (let j = Math.floor((c.z - r) / C); j <= Math.floor((c.z + r) / C); j++) { const k = i * 1000 + j; (this.grid.get(k) || this.grid.set(k, []).get(k)).push(c); } }); }
  place(x, z, yaw) { this.pos.set(x, this.g.surfaceAt(x, z), z); this.yaw = yaw; this.vx = this.vz = this.yr = this.vy = 0; this.steer = 0; this.settle = 1; }
  step(dt, inp) {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw); let vf = this.vx * s + this.vz * c, vl = this.vx * c - this.vz * s; const rd = this.g.bridgeAt(this.pos.x, this.pos.z) > -100 ? -2 : this.g.roadAt(this.pos.x, this.pos.z); const off = clamp((rd - .3) / 1.6); this.off = off;
    const vmax = lerp(18.5, 9.5, off), grip = lerp(inp.hand ? 1.5 : 5.2, inp.hand ? 1.4 : 3.4, off);
    // engine, brakes, reverse
    let a = 0; const th = inp.throttle; if (th > 0) a = vf < -.3 ? 11 * th : th * 7.4 * Math.max(0, 1 - Math.pow(Math.max(vf, 0) / vmax, 1.6)); else if (th < 0) a = vf > .4 ? 10.5 * th : 5 * th * Math.max(0, 1 - Math.abs(vf) / 5); this.braking = (th < 0 && vf > .4) || inp.hand; this.reversing = vf < -.2 && th < 0;
    a -= vf * (.16 + off * .42) + Math.sign(vf) * Math.min(Math.abs(vf) * 4, inp.hand ? 3.4 : .55 + off * .9); a -= Math.sin(this.pitch) * -9.81 * .55 * -1 * 0; a += -this.slope(s, c) * 5.2;
    vf += a * dt;
    // front wheels steer less at speed; yaw follows with a little slide
    const maxS = lerp(.62, .20, clamp(Math.abs(vf) / 17)); this.steer = damp(this.steer, inp.steer * maxS, 9, dt); let yt = vf * Math.tan(this.steer) / 1.98; const lim = (inp.hand ? 13 : 8.8) / Math.max(Math.abs(vf), 3); yt = clamp(yt, -lim, lim); if (inp.hand && Math.abs(vf) > 3) yt *= 1.45; this.yr = damp(this.yr, yt, inp.hand ? 5 : 8, dt); this.yaw += this.yr * dt;
    const before = vl; vl *= Math.exp(-grip * dt); vf += Math.min(Math.abs(before - vl) * .22, .1) * Math.sign(vf) * (inp.hand ? 0 : 1);
    // rotate velocity frame: heading changed, momentum did not
    this.vx = vf * s + vl * c; this.vz = vf * c - vl * s; this.vf = vf; this.vl = vl; this.slip = Math.abs(vl); this.acc = a;
    this.pos.x += this.vx * dt; this.pos.z += this.vz * dt; this.collide();
    // suspension: four height samples, body rides on damped springs
    const s2 = Math.sin(this.yaw), c2 = Math.cos(this.yaw), H = []; for (const [sx, z] of [[1, WHEEL.zf], [-1, WHEEL.zf], [1, WHEEL.zr], [-1, WHEEL.zr]]) { const x = sx * WHEEL.x; H.push(this.g.surfaceAt(this.pos.x + x * c2 + z * s2, this.pos.z - x * s2 + z * c2) - .035 * off); } const gy = (H[0] + H[1] + H[2] + H[3]) / 4, k = this.settle ? 1e3 : 26; for (let i = 0; i < 4; i++) this.wh[i] = damp(this.wh[i], H[i], this.settle ? 1e4 : 40, dt); if (gy < this.pos.y - .03 && !this.settle) { this.vy = Math.max(this.vy - 9.81 * dt, (gy - this.pos.y) * 22); this.pos.y = Math.max(gy, this.pos.y + this.vy * dt); if (this.pos.y <= gy) { if (this.vy < -2.4) this.by[1] += this.vy * .16; this.vy = 0; } } else { const ny = damp(this.pos.y, gy, k, dt); this.vy = clamp((ny - this.pos.y) / dt, -3, 3); this.pos.y = ny; }
    this.pitch = damp(this.pitch, Math.atan2((H[2] + H[3] - H[0] - H[1]) / 2, WHEEL.zf - WHEEL.zr), k * .55, dt); this.roll = damp(this.roll, Math.atan2((H[0] + H[2] - H[1] - H[3]) / 2, WHEEL.x * 2), k * .55, dt); this.settle = 0;
    const spr = (q, tgt, w, z) => { q[1] += ((tgt - q[0]) * w * w - 2 * z * w * q[1]) * dt; q[0] += q[1] * dt; }; spr(this.bp, clamp(-a * .0062, -.075, .075), 11, .42); spr(this.br, clamp(this.yr * vf * .0095 + vl * .012, -.11, .11), 10, .40); spr(this.by, 0, 14, .32);
    if (Math.abs(vf) > 2) this.by[1] += (Math.random() - .5) * .010 * Math.min(Math.abs(vf), 14) * (1 + off * 1.6); this.spin += (inp.hand && Math.abs(vf) > 1 ? 0 : vf / WHEEL.r) * dt + (th > 0 && Math.abs(vf) < 4 ? th * 5 * dt : 0);
  }
  slope(s, c) { const g = this.g.surfaceAt, x = this.pos.x, z = this.pos.z; return clamp((g(x + s * .8, z + c * .8) - g(x - s * .8, z - c * .8)) / 1.6, -.5, .5); }
  push(nx, nz, d, col) { this.pos.x += nx * d; this.pos.z += nz * d; const vn = this.vx * nx + this.vz * nz; if (vn < 0) { const e = 1.28; this.vx -= nx * vn * e; this.vz -= nz * vn * e; this.vx *= .985; this.vz *= .985; if (vn < -1.2) this.hits.push({ v: -vn, x: this.cx, z: this.cz, nx, nz, col }); } }
  collide() {
    for (const o of this.cOff) { const s = Math.sin(this.yaw), c = Math.cos(this.yaw); let x = this.cx = this.pos.x + s * o, z = this.cz = this.pos.z + c * o; const r = this.cR; const l = this.grid.get(Math.floor(x / 16) * 1000 + Math.floor(z / 16)); const kick = (nx, nz, d, col) => { this.push(nx, nz, d, col); this.yr += (nx * c - nz * s) * Math.sign(o) * d * 9; };
      if (l) for (const k of l) { if (k.dead) continue; if (k.box) { const cc = Math.cos(k.rot), ss = Math.sin(k.rot), dx = x - k.x, dz = z - k.z, lx = dx * cc - dz * ss, lz = dx * ss + dz * cc, qx = clamp(lx, -k.hw, k.hw), qz = clamp(lz, -k.hd, k.hd); let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez); if (d > r) continue; if (d < 1e-4) { const px = k.hw - Math.abs(lx), pz = k.hd - Math.abs(lz); if (px < pz) { ex = Math.sign(lx) || 1; ez = 0; d = -px; } else { ex = 0; ez = Math.sign(lz) || 1; d = -pz; } } else { ex /= d; ez /= d; } kick(ex * cc + ez * ss, -ex * ss + ez * cc, r - d, k); } else { let px = k.x, pz = k.z; if (k.seg) { const ax = k.a[0], az = k.a[1], ux = k.b[0] - ax, uz = k.b[1] - az, t = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz)); px = ax + ux * t; pz = az + uz * t; } const dx = x - px, dz = z - pz, d = Math.hypot(dx, dz), m = r + k.r; if (d < m) { if (k.snowman) { k.dead = 1; this.hits.push({ v: Math.hypot(this.vx, this.vz), x: k.x, z: k.z, nx: 0, nz: 0, col: k }); this.vx *= .82; this.vz *= .82; } else kick(dx / (d || 1), dz / (d || 1), m - d, k); } } x = this.pos.x + s * o; z = this.pos.z + c * o; }
      // lake shore, river banks, valley sides
      const e = .5, t = shoreT(x, z); if (t < 2.2) { const gx = shoreT(x + e, z) - shoreT(x - e, z), gz = shoreT(x, z + e) - shoreT(x, z - e), l2 = Math.hypot(gx, gz) || 1; kick(gx / l2, gz / l2, Math.min(2.2 - t, .3), { snow: 1 }); }
      if (this.g.bridgeAt(x, z) < -100) { const f = (a, b) => { const i = Math.round((a - AREA.x0) * 2), j = Math.round((b - AREA.z0) * 2); return i < 1 || j < 1 || i > 1023 || j > 1023 ? 40 : this.g.VD[j * 1025 + i]; }; const v = f(x, z); if (v < 2.6) { const gx = f(x + 1, z) - f(x - 1, z), gz = f(x, z + 1) - f(x, z - 1), l2 = Math.hypot(gx, gz) || 1; kick(gx / l2, gz / l2, Math.min(2.6 - v, .3), { snow: 1 }); } }
      const lx = clamp(x, -228, 222), lz = clamp(z, -290, 180); if (lx !== x || lz !== z) { const d = Math.hypot(lx - x, lz - z); kick((lx - x) / d, (lz - z) / d, Math.min(d, .3), { snow: 1 }); } }
  }
}
