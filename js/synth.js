// Sunete construite din modele fizice simple: explozii de aer, lemn, metal și clopot lovite, coarde ciupite, pietriș, vânt.
// Funcții pure care întorc Float32Array la 44,1 kHz; nu depind de browser.
export const SR = 44100;
const PI2 = Math.PI * 2; let sd = 12345;
export const seed = n => { sd = n * 7919 + 17 | 0; };
const R = () => { sd = Math.imul(sd ^ sd >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; let t = Math.imul(sd ^ sd >>> 12, 0x297a2d39); return ((t ^ t >>> 15) >>> 0) / 4294967296; };
const rr = (a, b) => a + (b - a) * R(), buf = s => new Float32Array(Math.ceil(s * SR));
const mix = (o, a, at = 0, g = 1) => { const s = at * SR | 0; for (let i = 0; i < a.length && i + s < o.length; i++) o[i + s] += a[i] * g; return o; };
const white = s => { const o = buf(s); for (let i = 0; i < o.length; i++) o[i] = R() * 2 - 1; return o; };
const env = (a, f) => { for (let i = 0; i < a.length; i++) a[i] *= f(i / SR); return a; };
// filtru cu frecvență variabilă (state variable, stabil până aproape de Nyquist)
function svf(a, f, q = .7, mode = 'lp') { let l = 0, b = 0; const o = new Float32Array(a.length), k = 1 / q; let g = 0, d = 0; for (let i = 0; i < a.length; i++) { if (i % 16 === 0) { g = Math.tan(Math.PI * Math.min(.45, (typeof f === 'function' ? f(i / SR) : f) / SR)); d = 1 / (1 + g * (g + k)); } const h = (a[i] - (g + k) * b - l) * d, v1 = g * h, bp = v1 + b; b = bp + v1; const v2 = g * bp, lp = v2 + l; l = lp + v2; o[i] = mode === 'lp' ? lp : mode === 'bp' ? bp * k : h; } return o; }
const drive = (a, k) => { for (let i = 0; i < a.length; i++) a[i] = Math.tanh(a[i] * k); return a; };
export function norm(a, p = .9) { let m = 0, dc = 0; for (const v of a) dc += v; dc /= a.length; for (let i = 0; i < a.length; i++) { a[i] -= dc; m = Math.max(m, Math.abs(a[i])); } const f = Math.min(400, a.length); for (let i = 0; i < a.length; i++) a[i] *= p / (m || 1); for (let i = 0; i < f; i++) a[a.length - 1 - i] *= i / f; return a; }
// corp solid lovit: sumă de moduri proprii care se sting, cele înalte mai repede
function modal(s, modes, hit = .0015) { const o = buf(s); for (const [f, g, d] of modes) { const w = PI2 * f / SR, ph = R() * .6; for (let i = 0; i < o.length; i++) { const t = i / SR; if (t > d * 7) break; o[i] += Math.sin(w * i + ph) * g * Math.exp(-t / d) * Math.min(1, t / .0004); } } return mix(o, env(svf(white(.02), 5200, .7), t => Math.exp(-t / hit)), 0, .5); }
const wood = (f, d = .035) => modal(.3, [[f, 1, d], [f * 2.57 * rr(.98, 1.02), .5, d * .55], [f * 4.95 * rr(.98, 1.02), .28, d * .35], [f * 7.4, .12, d * .2]], .002);
const iron = (f, d = .14) => modal(.8, [[f, .8, d], [f * 1.51, .5, d * .8], [f * 2.76, .6, d * .6], [f * 4.07, .4, d * .45], [f * 5.4, .35, d * .35], [f * 7.9, .2, d * .2]], .001);
// boabe mărunte: nisip, pietriș, așchii
function grains(s, n, f0, f1, shape, len = .004) { const o = buf(s); for (let i = 0; i < n; i++) { const f = rr(f0, f1), g = R() ** 2.2, L = len * rr(.5, 2), at = shape(R()) * (s - .03) * SR | 0, w = PI2 * f / SR, m = L * 6 * SR | 0, p = R() * 6; for (let j = 0; j < m && at + j < o.length; j++) o[at + j] += (Math.sin(w * j + p) * .6 + (R() * 2 - 1) * .5) * g * Math.exp(-j / SR / L); } return o; }
// explozie de aer: front ascuțit, corp grav, coadă care se întunecă
function blast(s, { low = .5, mid = 2.6, crack, f0, f1, dark, body, bf, tail }) {
  const o = buf(s);
  mix(o, env(white(.004), t => Math.exp(-t / .0008)), 0, crack);
  mix(o, env(svf(white(s), t => f1 + (f0 - f1) * Math.exp(-t / dark), .6), t => (1 - Math.exp(-t / .0008)) * Math.exp(-t / body)), 0, 1.6);
  const p = buf(s); let ph = 0; for (let i = 0; i < p.length; i++) { const t = i / SR; ph += PI2 * (bf + bf * 1.6 * Math.exp(-t / .025)) / SR; p[i] = Math.sin(ph) * Math.exp(-t / (body * 1.3)) * (1 - Math.exp(-t / .002)); } mix(o, p, 0, low);
  mix(o, env(svf(white(s), f0 * .32, .8, 'bp'), t => (1 - Math.exp(-t / .001)) * (Math.exp(-t / (body * .45)) + .22 * Math.exp(-t / (body * 1.6)))), 0, mid); // mijlocul: ce se aude și în difuzoare mici
  // coada: ecouri difuze din teren deschis, cu amplitudine neregulată
  const n = svf(svf(white(s), t => 1500 * Math.exp(-t / (tail * .8)) + 110, .5), 60, .5, 'hp'); let a = 1; for (let i = 0; i < n.length; i++) { if (i % 900 === 0) a = rr(.45, 1.25); const t = i / SR; n[i] *= Math.exp(-t / tail) * (1 - Math.exp(-t / .03)); n[i] *= a = a * 1; } mix(o, svf(n, 2200), 0, 1.3);
  return drive(o, 1.3);
}
// foc de armă în teren deschis: unda directă, palma ei reflectată din pământ, închizătorul, apoi ecouri rare de la obstacole
function gun(s, b, { far = .22, mech = 0, mf = 2300, n = 1, gap = .08 } = {}) {
  const one = buf(s), d = blast(s, b); mix(one, d); mix(one, svf(d, 2600, .6), rr(.0035, .006), -.45); for (let i = 0; i < 4; i++) mix(one, svf(d, 1500 - i * 270, .6), .11 + i * rr(.07, .13), far * .75 ** i * rr(.6, 1.1));
  if (mech) { mix(one, iron(mf * rr(.95, 1.05), .009), .021, mech); mix(one, iron(mf * .71, .011), .047, mech * .8); } const o = buf(s); for (let i = 0; i < n; i++) mix(o, one, i * gap * rr(.95, 1.06), rr(.85, 1)); return o;
}
function pluck(m, s = 1.8, soft = .5) { // coardă ciupită (Karplus-Strong) cu cutie de lemn
  const f = 440 * 2 ** ((m - 69) / 12), P = SR / f - .5, n = P | 0, fr = P - n, d = new Float32Array(n + 1), o = buf(s); let lp = 0; for (let i = 0; i <= n; i++) { lp += (R() * 2 - 1 - lp) * (1 - soft * .75); d[i] = lp; } const pos = n * .18 | 0, e = d.slice(); for (let i = 0; i <= n; i++) d[i] = e[i] - e[(i + n - pos) % n] * .8;
  const loss = .5 ** (1 / (f * (m < 50 ? .9 : .42))); let k = 0, last = 0, ap = 0, pr = 0; for (let i = 0; i < o.length; i++) { const x = d[k]; const avg = (x + last) * .5; last = x; const y = pr + fr * (avg - ap) * .9; pr = avg; ap = y; d[k] = avg * loss; o[i] = y; k = (k + 1) % n; }
  const b = svf(o, 210, 3, 'bp'), c = svf(o, 430, 4, 'bp'); for (let i = 0; i < o.length; i++) o[i] = o[i] * .7 + b[i] * .5 + c[i] * .35; return norm(svf(o, 4200, .6), .8);
}
function bell(f, s = 2.6) { return env(modal(s, [[f * .5, .35, 1.1], [f, .7, .85], [f * 1.003, .5, .8], [f * 1.19, .45, .6], [f * 1.5, .3, .45], [f * 2, .55, .42], [f * 2.52, .25, .25], [f * 3.01, .3, .2], [f * 4.17, .2, .12], [f * 5.43, .16, .08]], .001), t => Math.min(1, (s - t) / .6)); }
const step = () => { const o = buf(.22); mix(o, env(svf(white(.1), 260, 1), t => Math.exp(-t / .022)), 0, 1.6); return mix(o, grains(.2, 45, 1400, 5200, x => x ** 1.6, .002), .004, .5); };

const N = { // nume -> [variante, volum de vârf, funcție]
  rifle: [6, .62, () => gun(.8, { crack: 1.9, f0: rr(5600, 7000), f1: 480, dark: .014, body: .019, bf: rr(135, 165), tail: .13, low: .6 }, { mech: .1 })],
  smg: [6, .6, () => gun(.7, { crack: 1.1, f0: rr(4200, 5200), f1: 520, dark: .012, body: .015, bf: rr(175, 210), tail: .09, low: .45 }, { mech: .16, mf: 2900, n: 3, gap: .072, far: .15 })],
  lmg: [6, .66, () => gun(.8, { crack: 1.6, f0: rr(4600, 5600), f1: 330, dark: .02, body: .027, bf: rr(105, 125), tail: .15, low: .8 }, { mech: .13, mf: 1700 })],
  hmg: [5, .78, () => gun(1, { crack: 1.7, f0: rr(3900, 4700), f1: 240, dark: .028, body: .042, bf: rr(76, 90), tail: .22, low: 1 }, { mech: .12, mf: 1150, far: .28 })],
  shell: [4, .95, () => { const o = gun(2.4, { crack: 1.8, f0: rr(3400, 4400), f1: 150, dark: .055, body: .095, bf: rr(46, 55), tail: .5, low: .8 }, { far: .34 }); mix(o, iron(rr(420, 520), .07), .13, .06); return mix(o, grains(.5, 60, 1800, 5200, x => x, .002), .5, .03); }],
  gun40: [4, .85, () => gun(1.5, { crack: 1.9, f0: rr(4200, 5200), f1: 230, dark: .032, body: .055, bf: rr(70, 82), tail: .3, low: .8 }, { mech: .1, mf: 760, far: .32 })],
  mortar: [3, .95, () => { const o = blast(1.5, { crack: .5, f0: 1500, f1: 130, dark: .05, body: .11, bf: rr(66, 76), tail: .34, mid: 1.4, low: .7 }), t = env(svf(white(.6), rr(118, 132), 9, 'bp'), x => Math.exp(-x / .11)); return mix(o, t, 0, 3); }],
  harpoon: [4, .75, () => { const o = buf(.7); mix(o, env(pluck(rr(38, 42), .5, .3), t => Math.exp(-t / .09)), 0, .7); mix(o, wood(rr(210, 260), .04), .002, 1); mix(o, env(svf(white(.38), t => 2600 * Math.exp(-t / .16) + 500, 2.2, 'bp'), t => Math.min(1, t / .02) * Math.exp(-t / .1)), .015, 1.1); return mix(o, grains(.3, 30, 1800, 4200, x => x, .002), .02, .12); }],
  hit: [4, .85, () => { const o = blast(1.1, { crack: .7, f0: 2400, f1: 140, dark: .04, body: .06, bf: rr(60, 75), tail: .2 }); return mix(o, grains(1, 150, 700, 3800, x => .04 + x ** 2 * .9, .003), .02, .35); }],
  boom: [4, .98, () => { const o = blast(3, { crack: 1.4, f0: 3000, f1: 75, dark: .13, body: .24, bf: rr(34, 42), tail: .75 }); for (let i = 0; i < 3; i++) mix(o, blast(1, { crack: .2, f0: 1300, f1: 110, dark: .06, body: .1, bf: rr(45, 70), tail: .25 }), rr(.05, .32), rr(.2, .45)); mix(o, grains(2.6, 420, 350, 3600, x => .08 + x ** 1.8 * .85, .005), .05, .3); for (let i = 0; i < 5; i++) mix(o, R() < .5 ? wood(rr(170, 420), .05) : iron(rr(300, 800), .09), rr(.35, 1.7), rr(.06, .16)); return drive(o, 1.15); }],
  click: [3, .4, () => mix(buf(.16), wood(rr(760, 860), .013))],
  order: [3, .42, () => mix(mix(buf(.3), wood(rr(420, 470), .02)), wood(rr(560, 620), .02), .085, .85)],
  no: [2, .5, () => mix(mix(buf(.4), wood(150, .045)), wood(140, .045), .13, .9)],
  place: [2, .75, () => { const o = buf(1.3); [0, .19, .37, .62].forEach((t, i) => { mix(o, wood(rr(230, 300), .05), t, .9); mix(o, iron(rr(900, 1050), .09), t + .002, i === 3 ? .4 : .22); }); return mix(o, grains(.7, 90, 600, 2600, x => x, .004), .5, .22); }],
  ready: [1, .5, () => mix(mix(buf(3.2), bell(784)), bell(784), .42, .9)],
  alarm: [1, .6, () => { const o = buf(3); for (let i = 0; i < 7; i++) mix(o, bell(622, 1.6), i * .15, .8 + R() * .3); return o; }],
  unit: [3, .4, () => { const o = buf(.85); for (let i = 0; i < 4; i++) mix(o, step(), i * .16 + rr(0, .02), rr(.7, 1)); return o; }],
  jet: [2, .55, () => { const S = 3.2, o = buf(S), a = svf(white(S), t => 500 + 2600 * Math.min(1, t / 1.3) * Math.exp(-Math.max(0, t - 1.3) / .8), .8, 'bp'), b = svf(white(S), t => 160 + 90 * t, .7); for (let i = 0; i < o.length; i++) { const t = i / SR; o[i] = (a[i] * .8 + b[i] * 1.5) * Math.min(1, t / .8) * Math.exp(-Math.max(0, t - 1.4) / .5); } return o; }],
  rotor: [2, .5, () => { const o = buf(2.6); let t = 0, p = .16; while (t < 2.3) { mix(o, env(svf(white(.12), rr(130, 170), 1.3), x => Math.exp(-x / .022)), t, .4 + .5 * Math.min(1, t)); mix(o, env(svf(white(.05), 1300, 1, 'bp'), x => Math.exp(-x / .01)), t + .006, .12); t += p; p = Math.max(.088, p * .93); } return o; }],
  motor: [2, .5, () => { const o = buf(1.4); let t = 0, p = .11; while (t < 1.2) { mix(o, env(svf(white(.09), rr(180, 260), 1.6), x => Math.exp(-x / .016)), t, .5 + t * .5); t += p; p = Math.max(.036, p * .88); } return mix(o, iron(300, .05), 0, .2); }],
  salt: [3, .4, () => { const o = grains(1.3, 900, 2200, 8200, x => .5 + (x - .5) * (.55 + .45 * R()), .0016); return mix(o, grains(1.2, 160, 900, 2400, x => x, .003), .05, .45); }],
  rocket: [3, .7, () => { const o = buf(1); mix(o, env(svf(white(.9), t => 700 + 3200 * Math.exp(-t / .22), 1.4, 'bp'), t => Math.min(1, t / .015) * Math.exp(-t / .24)), 0, 1.5); return mix(o, env(svf(white(.12), rr(260, 340), .8), t => Math.exp(-t / .03)), 0, 1.6); }],
  horn: [1, .8, () => { const S = 4, o = buf(S), n = svf(white(S), 300, .8); let a = 0, b = 0; for (let i = 0; i < o.length; i++) { const t = i / SR, f = 78 * (1 - .05 * Math.exp(-t / .12)) * (1 - .035 * Math.max(0, t - 2.3)) * (1 + .003 * Math.sin(t * 27)); a += f / SR; b += f * 1.498 / SR; const e = Math.min(1, t / .16) * (t > 2.4 ? Math.exp(-(t - 2.4) / .35) : 1), saw = (x, k) => { let s = 0; for (let h = 1; h < k; h++) s += Math.sin(PI2 * h * x) / h ** 1.15; return s; }; o[i] = e * (saw(a, 12) * .6 + saw(b, 7) * .22 + n[i] * .5); } return svf(o, 620, .9); }],
  win: [1, .7, () => { const o = buf(5); [0, .5, 1, 1.5].forEach((t, i) => mix(o, bell([523, 659, 784, 1047][i], 3), t)); return o; }],
  lose: [1, .7, () => { const o = buf(6); [0, 1.4, 2.8].forEach(t => mix(o, bell(196, 3.4), t)); return o; }],
  drum: [3, .8, () => mix(modal(.6, [[92, 1, .12], [147, .5, .07], [197, .35, .05], [268, .2, .035]], .003), grains(.12, 25, 900, 2600, x => x, .002), 0, .1)],
};
export const names = Object.keys(N);
export function make(k, v) { seed(v * 101 + k.length * 13 + k.charCodeAt(0)); return norm(N[k][2](v), N[k][1]); }
export const variants = k => N[k][0];
export const string = (m, soft) => { seed(m); return pluck(m, m < 50 ? 2.4 : 1.7, soft); };
export function loop(a, x = .5) { const n = x * SR | 0, L = a.length - n, o = a.slice(0, L); for (let i = 0; i < n; i++) { const t = i / n; o[i] = a[i] * Math.sqrt(t) + a[L + i] * Math.sqrt(1 - t); } return o; }
export function wind() { // 12 s de vânt cu rafale lente, plus nisip purtat
  seed(77); const S = 12.5, g = t => .55 + .25 * Math.sin(t * .83) + .2 * Math.sin(t * 1.91 + 1), o = buf(S); const a = svf(white(S), t => 260 + 340 * g(t), .9, 'bp'), b = svf(white(S), t => 700 + 700 * g(t + .3), 2.2, 'bp'), c = svf(white(S), 5200, .7, 'bp'), d = svf(white(S), 140, .6);
  for (let i = 0; i < o.length; i++) { const t = i / SR, e = g(t); o[i] = a[i] * e + b[i] * e * e * .3 + c[i] * e ** 4 * .1 + d[i] * .8; } return norm(loop(o), .6);
}
export function engine() { // diesel la relanti: aprinderi neregulate și zumzet de șenile
  seed(9); const o = buf(2.5); for (let t = 0, i = 0; t < 2.45; i++) { mix(o, env(svf(white(.06), rr(150, 230), 2), x => Math.exp(-x / .011)), t, i % 4 ? .8 : 1.15); if (i % 3 === 0) mix(o, iron(rr(700, 1100), .012), t + .008, .05); t += .0417 * rr(.97, 1.03); } mix(o, svf(white(2.5), 330, .8), 0, .12); return norm(loop(o, .4), .6);
}
export function space(s = 1.5) { // răspunsul locului: câteva ecouri rare de la recife, apoi o coadă moale
  const L = buf(s); seed(5); for (let i = 0; i < 14; i++) { const t = .012 + R() ** 1.6 * .3; L[t * SR | 0] += (R() < .5 ? -1 : 1) * .7 * Math.exp(-t / .16); } mix(L, env(white(s), t => .1 * Math.exp(-t / .32) * Math.min(1, t / .05))); return svf(L, t => 3800 * Math.exp(-t / .5) + 400, .6);
}
