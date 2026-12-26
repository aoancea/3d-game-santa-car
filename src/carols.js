// The carols and the choir that sings them. All four melodies are in the public domain.
// Voices are synthesised: a buzzing source through vowel resonances, four parts, three singers each, following the vowels of the real words.
import { clamp, lerp } from './core.js';

// notes: name+octave:beats/vowel ("-" holds the vowel before), "r" rests. Chords: one per beat from the first full bar. pick = beats before that bar.
const SONGS = [
  { title: 'O, ce veste minunată', bpm: 92, key: 2, pick: 1, // Romanian traditional
    notes: 'c4:.5/o c4:.5/e f4:1/e f4:1/e g4:.5/i a4:.5/- bb4:1/u a4:1/a f4:.5/- a4:.5/- g4:1/@ c4:.5/i c4:.5/e f4:1/e f4:1/e g4:.5/i a4:.5/- bb4:1/a a4:1/a f4:.5/- a4:.5/- g4:2/@ ' + ['a4:4/i', 'f4:2/i r:1'].map(e => 'c5:1.5/a a4:.5/i bb4:.5/a a4:.5/@ g4:1/u a4:1.5/e bb4:.5/a a4:.5/e g4:.5/e f4:1/u e4:.5/u f4:.5/a g4:.5/u a4:.5/o g4:1.5/o f4:.5/- ' + e).join(' '),
    chords: 'F F C Bb F F C C F F C Bb F F C C ' + 'F F Bb C F F C F C C C C F F F F F F Bb C F F C F C C C C F F F F' },
  { title: 'O, brad frumos', bpm: 88, key: -2, pick: .5, // "O Tannenbaum", German folk melody
    notes: (a => a + ' ' + 'd5:.5/u d5:.5/e b4:.5/o e5:1.5/a d5:.5/u d5:.5/e c5:.5/i c5:1.5/o c5:.5/e c5:.5/u a4:.5/a d5:1.5/u c5:.5/o c5:.5/a b4:.5/@ b4:1/@ r:.5 ' + a)('d4:.5/o g4:.75/a g4:.25/u g4:1/o a4:1/o b4:.75/a b4:.25/u b4:1.5/o b4:.5/u a4:.5/e b4:.5/i c5:1/a f#4:1/o a4:1/e g4:1/e r:.5'),
    chords: 'G G D G G Em Am Am D D G G G C C D D D D D D G G G G G D G G Em Am Am D D G G' },
  { title: 'Clopoței', bpm: 176, key: 0, pick: 0, // "Jingle Bells", J. L. Pierpont, 1857
    notes: 'g4:1/a e5:1/i d5:1/u c5:1/e g4:3/o g4:.5/i g4:.5/a g4:1/a e5:1/o d5:1/o c5:1/e a4:4/e a4:1/o f5:1/e e5:1/i d5:1/i b4:4/o g5:1/a g5:1/i f5:1/o d5:1/e e5:4/e g4:1/e e5:1/o d5:1/o c5:1/e g4:4/i g4:1/e e5:1/i d5:1/i c5:1/i a4:3/a a4:1/a a4:1/a f5:1/i e5:1/i d5:1/u g5:1/a g5:1/a g5:1.5/i g5:.5/a a5:1/e g5:1/i f5:1/o d5:1/u c5:2/a g5:2/e ' + 'e5:1/i e5:1/@ e5:2/e e5:1/i e5:1/@ e5:2/e e5:1/i g5:1/@ c5:1.5/o d5:.5/@ e5:4/e f5:1/o f5:1/a f5:1.5/a f5:.5/i f5:1/i e5:1/u e5:1/a e5:.5/i e5:.5/@ e5:1/a d5:1/o d5:1/o e5:1/e d5:2/e g5:2/e e5:1/i e5:1/@ e5:2/e e5:1/i e5:1/@ e5:2/e e5:1/i g5:1/@ c5:1.5/o d5:.5/@ e5:4/e f5:1/o f5:1/a f5:1.5/a f5:.5/i f5:1/i e5:1/u e5:1/a e5:.5/i e5:.5/@ g5:1/a g5:1/o f5:1/o d5:1/e c5:4/e',
    chords: 'C C C C C C C C C C C C F F F F F F Dm Dm G G G G G G G G C C C C C C C C C C C C C C C C F F F F F F Dm Dm G G G G G G G G C C G G C C C C C C C C C C C C C C C C F F F F C C C C D D G C G G G G C C C C C C C C C C C C C C C C F F F F C C C C G G G G C C C C' },
  { title: 'Noapte de vis', bpm: 108, key: -1, pick: 0, half: 1, // "Stille Nacht", F. X. Gruber, 1818; counted in eighths
    notes: 'g4:3/o a4:1/a g4:2/e e4:6/i g4:3/o a4:1/a g4:2/e e4:6/i d5:4/o d5:2/e b4:6/u c5:4/o c5:2/i g4:6/o a4:4/a a4:2/i c5:3/a b4:1/- a4:2/i g4:3/o a4:1/a g4:2/u e4:6/a a4:4/a a4:2/i c5:3/a b4:1/- a4:2/i g4:3/o a4:1/a g4:2/u e4:6/a d5:4/o d5:2/i f5:3/e d5:1/- b4:2/e c5:6/i e5:6/i c5:3/o g4:1/- e4:2/e g4:3/i f4:1/- d4:2/e c4:12/i',
    chords: 'C C C C C C C C C C C C C C C C C C C C C C C C G G G G G G G G G G G G C C C C C C C C C C C C F F F F F F F F F F F F C C C C C C C C C C C C F F F F F F F F F F F F C C C C C C C C C C C C G G G G G G G G G G G G C C C C C C C C C C C C C C C C C C G G G G G G C C C C C C C C C C C C' },
];
const PC = { c: 0, 'c#': 1, d: 2, eb: 3, e: 4, f: 5, 'f#': 6, g: 7, a: 9, bb: 10, b: 11 };
const CH = { C: [0, 4, 7], D: [2, 6, 9, 0], Dm: [2, 5, 9], Em: [4, 7, 11], F: [5, 9, 0], G: [7, 11, 2], Am: [9, 0, 4], Bb: [10, 2, 5] };
// vowel resonances (Hz) and how each one shapes the lips: [open, wide]
const VOW = { a: [780, 1250, 2750, 3500], e: [480, 1850, 2600, 3500], i: [310, 2200, 2950, 3600], o: [500, 880, 2650, 3400], u: [350, 760, 2500, 3300], '@': [580, 1380, 2600, 3450] };
const LIP = { a: [1, 1], e: [.62, 1.12], i: [.38, 1.18], o: [.85, .74], u: [.45, .58], '@': [.66, .98] };

function parse(S) {
  if (S.ev) return S; const beat = 60 / S.bpm / (S.half ? 1.6 : 1), ch = S.chords.split(' '), ev = []; let b = 0, v = 'a', prev = [0, 0, 0];
  for (const tok of S.notes.trim().split(/\s+/)) {
    const [nt, r] = tok.split(':'), [len, vw] = r.split('/'), d = +len; if (nt === 'r') { b += d; continue; } const held = vw === '-'; if (!held) v = vw;
    const m = nt.match(/^([a-g](?:#|b(?=\d))?)(\d)$/), mel = PC[m[1]] + (+m[2] + 1) * 12, C = CH[ch[clamp(Math.floor(b - S.pick + 1e-6), 0, ch.length - 1)]];
    // simple four-part setting: nearest chord notes below the tune, root in the bass, moving as little as possible
    const under = (top, lo, was, avoid) => { let best = top - 3, bs = 1e9; for (let q = top - 1; q >= Math.max(lo, top - 12); q--) if (C.includes(q % 12)) { const s = Math.abs(q - (was || top - 4)) + (q % 12 === avoid ? 3 : 0); if (s < bs) { bs = s; best = q; } } return best; };
    const al = under(mel, 53, prev[0], mel % 12), te = under(Math.min(al, 67), 46, prev[1], al % 12); let ba = 36 + C[0]; while (ba < 40) ba += 12; while (ba >= te) ba -= 12; if (prev[2] && Math.abs(ba + 12 - prev[2]) < Math.abs(ba - prev[2]) && ba + 12 < te && ba + 12 < 55) ba += 12; prev = [al, te, ba];
    ev.push({ t: b * beat, d: d * beat, v, held, p: [mel, al, te, ba].map(q => q + S.key) }); b += d;
  }
  ev.forEach((e, i) => { const n = ev[i + 1]; e.last = !n || n.t > e.t + e.d + .01 || e.d >= beat * (S.half ? 5.9 : 1.9); }); S.beat = beat; S.ev = ev; S.len = b * beat + 2.6; return S;
}
export const CAROLS = SONGS.map(parse);

/** mouth shape at time t of a song */
export function lips(S, t) {
  t = ((t % S.len) + S.len) % S.len; const beat = t / S.beat * (S.half ? .5 : 1), E = S.ev; let lo = 0, hi = E.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (E[m].t <= t) lo = m; else hi = m - 1; } const e = E[lo], u = t - e.t, [o, w] = LIP[e.v];
  if (t < e.t || u > e.d) return { open: 0, wide: 1, beat }; const k = clamp((e.held ? 1 : .15) + u / .09) * clamp((e.d - u) / (e.last ? .16 : .06), e.last ? 0 : .25); return { open: o * k, wide: w, beat };
}

/** Renders one song to a mono buffer, away from the audio thread. */
export async function renderCarol(S, kids = false, sr = 24000) {
  const c = new OfflineAudioContext(1, Math.ceil(S.len * sr), sr), master = c.createGain(); master.gain.value = .5; const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 95; master.connect(hp); hp.connect(c.destination); let sd = 7; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const nb = c.createBuffer(1, sr * 2, sr), nd = nb.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = rnd() * 2 - 1; const hz = m => 440 * 2 ** ((m - 69) / 12);
  // glottal source: softer than a sawtooth
  const H = 40, re = new Float32Array(H), im = new Float32Array(H); for (let i = 1; i < H; i++) im[i] = 1 / i ** 1.35 * (1 + .15 * rnd()); const wave = c.createPeriodicWave(re, im);
  [[1.14, .95, 3], [1.10, .52, 3], [1.0, .50, 2], [.95, .62, 2]].forEach(([tract, vol, nv], part) => {
    const T = kids && part < 2 ? tract * 1.10 : tract, src = c.createGain(), env = c.createGain(), out = c.createGain(); src.gain.value = 1 / Math.sqrt(nv); out.gain.value = vol; env.gain.value = 0; env.connect(out); out.connect(master);
    const F = [0, 1, 2, 3].map(k => { const f = c.createBiquadFilter(), g = c.createGain(); f.type = 'bandpass'; f.Q.value = [4.2, 7, 9, 9][k]; g.gain.value = [1, .62, .30, .16][k]; src.connect(f); f.connect(g); g.connect(env); return f; }); const body = c.createBiquadFilter(), bg = c.createGain(); body.type = 'lowpass'; body.frequency.value = 420; bg.gain.value = .16; src.connect(body); body.connect(bg); bg.connect(env);
    const ns = c.createBufferSource(), ng = c.createGain(); ns.buffer = nb; ns.loop = true; ng.gain.value = .045; ns.connect(ng); ng.connect(src); ns.start();
    for (let s = 0; s < nv; s++) {
      const o = c.createOscillator(); o.setPeriodicWave(wave); o.detune.value = (s - (nv - 1) / 2) * 9 + rnd() * 4; const vb = c.createOscillator(), vg = c.createGain(); vb.frequency.value = 4.9 + rnd() * .9; vg.gain.value = 0; vb.connect(vg); vg.connect(o.detune); const dr = c.createOscillator(), dg = c.createGain(); dr.frequency.value = .31 + rnd() * .5; dg.gain.value = 5; dr.connect(dg); dg.connect(o.detune); o.connect(src); const lag = s * .012 + rnd() * .012;
      S.ev.forEach((e, i) => { const f = hz(e.p[part]), t = e.t + lag; if (i === 0) o.frequency.setValueAtTime(f, 0); else o.frequency.setTargetAtTime(f, t, e.held ? .035 : .018); vg.gain.setTargetAtTime(3, t, .03); if (e.d > .45) vg.gain.setTargetAtTime(17, t + .22, .18); }); for (const q of [o, vb, dr]) q.start();
    }
    // how loud a vowel comes out at a given pitch; singers even this out by ear, so the envelope does too
    const res = (fr, V) => { let p = 0; for (let h = 1; h < H && h * fr < sr / 2; h++) { let a = .16 / (1 + (h * fr / 420) ** 2); V.forEach((q, k) => { const x = h * fr / q - q / (h * fr); a += [1, .62, .30, .16][k] / Math.sqrt(1 + ([4.2, 7, 9, 9][k] * x) ** 2); }); p += (im[h] * a) ** 2; } return Math.sqrt(p); };
    S.ev.forEach((e, i) => {
      const f0 = hz(e.p[part]), V = VOW[e.v].map((q, k) => Math.max(q * T, k === 0 ? f0 * 1.02 : k === 1 ? f0 * 1.9 : 0)), ev = clamp((.42 / res(f0, V)) ** .85, .35, 2.6); F.forEach((f, k) => { const q = V[k]; i ? f.frequency.setTargetAtTime(q, e.t - .02, .028) : f.frequency.setValueAtTime(q, 0); });
      const g = env.gain, a = Math.min(.05, e.d * .2), pk = ev * (e.d > .3 ? 1 : .88); if (e.held) g.setTargetAtTime(pk, e.t, .04); else { g.setTargetAtTime(.30 * ev, Math.max(0, e.t - .035), .014); g.setTargetAtTime(pk, e.t + .012, a); if (e.d > .6) g.setTargetAtTime(.84 * ev, e.t + e.d * .45, .3); } if (e.last) g.setTargetAtTime(0, e.t + e.d - .15, .055);
    });
  });
  const b = await c.startRendering(), d = b.getChannelData(0); let pk = 0; for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i])); for (let i = 0; i < d.length; i++) d[i] *= .8 / pk; return b;
}
