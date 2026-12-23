// Redarea: sunetele din synth.js, așezate în spațiu după poziția pe ecran, plus vânt, motoare și muzică pe coarde.
import * as syn from './synth.js';
let ac, out, wet, music, eng, level = 0; const raw = {}, bufs = {}, last = {}, prev = {}; // level: 0 tot, 1 fără muzică, 2 mut
// pregătite pe rând, cât timp e deschis meniul, ca jocul să nu se oprească la primul foc
const todo = [...syn.names.flatMap(k => Array.from({ length: syn.variants(k) }, (_, v) => [k + v, () => syn.make(k, v)])), ['wind', syn.wind], ['engine', syn.engine], ['ir', syn.space]];
const job = ([k, f]) => raw[k] || (raw[k] = f());
(function prep() { const j = todo.shift(); if (j) { job(j); setTimeout(prep, 8); } })();
// ConvolverNode cere exact frecvența plăcii de sunet (pe Mac de obicei 48 kHz), deci ecoul se recalculează la ea
function echo() { const a = raw.ir || (raw.ir = syn.space()), q = syn.SR / ac.sampleRate, b = ac.createBuffer(1, Math.floor((a.length - 1) / q), ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) { const x = i * q, j = x | 0; d[i] = (a[j] + ((a[j + 1] ?? 0) - a[j]) * (x - j)) * q; } return b; }
function get(k, f) { if (bufs[k]) return bufs[k]; const a = raw[k] || (raw[k] = f()), b = ac.createBuffer(1, a.length, syn.SR); b.getChannelData(0).set(a); return bufs[k] = b; }
// înregistrări reale (sunete/arme.mp3, tăiate după sunete/arme.json); până se încarcă, sau dacă lipsesc, rămân cele din synth.js
const real = {}, U = f => new URL('../sunete/' + f, import.meta.url), pack = Promise.all([fetch(U('arme.json')).then(r => r.ok ? r.json() : null), fetch(U('arme.mp3')).then(r => r.ok ? r.arrayBuffer() : null)]).catch(() => [null, null]);
async function records() { const [m, d] = await pack; if (!m || !d) return; try { const b = await ac.decodeAudioData(d), x = b.getChannelData(0), q = b.sampleRate; for (const k in m) { const L = m[k].map(([at, len]) => { const n = Math.round(len * q), o = ac.createBuffer(1, n, q), i = Math.round(at * q); o.getChannelData(0).set(x.subarray(i, i + n)); return o; }); real[k] = L; } } catch (e) { console.warn(e); } }
const MASTER = .8;
// sunetul nu are voie să oprească jocul: orice eroare de aici îl lasă doar fără sunet
let dead = false; const safe = f => (...a) => { if (!dead) try { return f(...a); } catch (e) { console.error(e); if (!music) dead = true; } };
export const start = safe(() => {
  if (ac) { if (ac.state !== 'running') ac.resume(); return; } const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
  ac = new A(); out = ac.createGain(); out.gain.value = level === 2 ? 0 : MASTER; const c = ac.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 5; c.attack.value = .004; c.release.value = .2; out.connect(c); c.connect(ac.destination);
  const rv = ac.createConvolver(); rv.buffer = echo(); wet = ac.createGain(); wet.gain.value = .5; wet.connect(rv); rv.connect(out);
  music = ac.createGain(); music.gain.value = level ? 0 : .3; music.connect(out); const ms = ac.createGain(); ms.gain.value = .5; music.connect(ms); ms.connect(wet);
  const lp = (k, f, v) => { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = get(k, f); s.loop = true; g.gain.value = v; s.connect(g); g.connect(out); s.start(); return { s, g }; }; lp('wind', syn.wind, .1); eng = lp('engine', syn.engine, 0);
  records(); next = ac.currentTime + 2.5; setInterval(safe(tune), 250);
});
export function toggle() { level = (level + 1) % 3; if (music) { const t = ac.currentTime; out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(level === 2 ? 0 : MASTER, t, .05); music.gain.setTargetAtTime(level ? 0 : .3, t, .1); } return ['Sunet', 'Fără muzică', 'Mut'][level]; }
export function pause(p) { if (music) p ? ac.suspend() : ac.resume(); }
function voice(b, v, pan, far, to = out, rate = 1, t = ac.currentTime) {
  const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = v; let n = s;
  if (far > .02) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 14000 * (1 - far) ** 2.2 + 500; n.connect(f); n = f; } // aerul înghite înaltele la distanță
  n.connect(g); let e = g; if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan; g.connect(p); e = p; } e.connect(to); if (to === out) { const w = ac.createGain(); w.gain.value = .25 + far * .6; e.connect(w); w.connect(wet); } s.start(t);
}
const gap = { rifle: .06, smg: .09, lmg: .05, hmg: .06, gun40: .07, jet: .8, rotor: .8, shell: .07, harpoon: .07, rocket: .07, mortar: .08, hit: .07, boom: .1, salt: 1.2, alarm: 6, unit: .5, motor: .5 }, dry = { click: 1, order: 1, no: 1 };
// v: 1 lângă centrul ecranului, 0 departe; pan: -1 stânga, 1 dreapta
export const play = safe((k, v = 1, pan = 0) => {
  if (!ac || level === 2 || v < .04 || ac.state !== 'running') return; const t = ac.currentTime; if (t - (last[k] ?? -9) < (gap[k] || 0)) return; last[k] = t;
  const n = real[k]?.length || syn.variants(k); let i = Math.random() * n | 0; if (n > 1 && i === prev[k]) i = (i + 1) % n; prev[k] = i; const world = !dry[k] && gap[k] && k !== 'alarm';
  voice(real[k]?.[i] || get(k + i, () => syn.make(k, i)), world ? v ** 1.4 : v, Math.max(-.8, Math.min(.8, pan)), world ? 1 - v : 0, out, world ? .94 + Math.random() * .12 : 1);
});
export function engines(v) { if (eng) { eng.g.gain.setTargetAtTime(Math.min(.3, v * .07), ac.currentTime, .25); eng.s.playbackRate.setTargetAtTime(.92 + Math.min(.3, v * .04), ac.currentTime, .4); } }
// muzica: bas și o melodie rară, ambele pe coarde ciupite; în luptă intră toba
let next = 0, beat = 0, heat = 0, deg = 4; const SC = [0, 2, 3, 5, 7, 10, 12, 14, 15], RT = [40, 40, 36, 38, 40, 43, 36, 35];
export function fight() { heat = Math.min(1, heat + .02); }
const note = (m, v, t, soft) => voice(get('s' + m, () => syn.string(m, soft)), v * (.85 + Math.random() * .3), 0, 0, music, 1, t + Math.random() * .012);
function tune() {
  if (level || ac.state !== 'running') return; if (next < ac.currentTime) next = ac.currentTime + .05; heat = Math.max(0, heat - .012);
  while (next < ac.currentTime + .6) {
    const bar = beat >> 3, root = RT[(bar >> 1) % 8], b = beat % 8, rest = (bar >> 2) % 4 === 3; // din când în când melodia tace
    if (b === 0 || b === 3 || (b === 6 && heat > .1)) note(root, .8, next, .75); if (b === 4) note(root + 7, .4, next, .7);
    if (!rest && Math.random() < (b % 2 ? .16 : .42) + heat * .2) { deg = Math.max(0, Math.min(8, deg + Math.round((Math.random() - .5) * 4))); note(57 + SC[deg] + (root === 36 && SC[deg] === 2 ? 1 : 0), .5, next, .45); }
    if (heat > .15 && (b === 0 || b === 3 || b === 6)) voice(get('drum' + b % 3, () => syn.make('drum', b % 3)), .9 * heat, 0, 0, music, 1, next);
    beat++; next += .33 - heat * .06;
  }
}
export const recorded = () => Object.keys(real);
export const muted = () => !ac || level === 2 || ac.state !== 'running';
// vocile: fișiere încărcate la nevoie; cât vorbește cineva, restul se aude ceva mai încet
export const fetchSound = u => fetch(u).then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => ac.decodeAudioData(b)).catch(() => null);
export const talk = (b, at, len) => { try { const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime; s.buffer = b; g.gain.value = 1.15; s.connect(g); g.connect(ac.destination); s.start(t, at, len); if (level < 2) { out.gain.setTargetAtTime(MASTER * .6, t, .04); out.gain.setTargetAtTime(MASTER, t + len, .15); } return true; } catch (e) { console.error(e); return false; } };
