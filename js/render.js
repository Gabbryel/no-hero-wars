// Desenul jocului: sprite-uri 2D, afișate la o mărime care cade exact pe pixelii ecranului. Citește simularea, nu o modifică niciodată.
import { condOf, N, BUILDINGS, UNITS } from './data.js';
import { idx } from './sim.js';
import { A, CAMEO } from './atlas.js';
import { CW, CH, TW, TH, LANDS, hash, noise, ground, groundWorld, pad } from './sol.js';

export { CW, CH };
export const UP = 31; // înălțimea unei unități pe verticală, în pixeli de joc
const HALF = 25, TAU = Math.PI * 2, TEAM = ['b', 'r', 'g', 'v'], FULL = 262143, DIM = 87381; // FULL, DIM: codurile de ceață „totul văzut” și „totul doar explorat”
let MW, MH, GX, GY;
export const BSPR = { far: 'comandament', moara: 'centrala', salina: 'rafinarie', cazarma: 'cazarma', santier: 'uzina', turn: 'tunb', aa: 'aab', radar: 'radb', aerodrom: 'aerodrom' };
const CAM = { moara: 'centrala', salina: 'rafinarie', cazarma: 'cazarma', santier: 'uzina', turn: 'tun', aa: 'aa', radar: 'radar', aerodrom: 'aerodrom', scafandru: 'pus', asalt: 'asa', harponier: 'rac', mitralior: 'mit', comando: 'com', salupa: 'blindata', cuirasat: 'tanc', transportor: 'transp', mortar: 'obuzier', atelier: 'atelier', elicopter: 'elicopter', vanator: 'vanator', bombardier: 'bombardier', radmob: 'radmob', culegator: 'camion' };
const FLY = { elicopter: 'eli', vanator: 'van', bombardier: 'bom' }, PAINT = { g: [.66, .36, .02], v: [.27, .06, .36] }, BLUE = [.15, .23, .44], RED = [.43, .05, .03];
const COARSE = matchMedia('(pointer: coarse)').matches, CAP = COARSE ? 170 : 430; // câte bucăți de sol clasice ținem în memorie
export const canFine = !COARSE; // pe telefoane canvasul are limite mici de memorie: rămân pe varianta clasică
const TUR = { cuirasat: 'tanc', salupa: 'blin', transportor: 'tra' }; // vehicule cu turelă separată
const load = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const face = (a, n) => ((Math.round(-a / TAU * n) % n) + n) % n;

const JAG = new Float32Array(65536); for (let i = 0; i < 65536; i++) JAG[i] = (noise(i & 255, i >> 8, 13, 41) - .5) * .42 + (noise(i & 255, i >> 8, 5, 42) - .5) * .2; // marginea zimțată a zonei neexplorate
const BLD = new Set(Object.values(BSPR));
export class View {
  constructor(cv) {
    this.cv = cv; this.c = cv.getContext('2d', { alpha: false }); this.look = { x: 32, y: 32 }; this.dist = 25; this.shake = 0; this.time = 0; this.w = this.h = 100; this.W = this.H = 50;
    this.sh = canvas(8, 8); this.sc = this.sh.getContext('2d'); this.atl = []; this.fx = []; this.bolts = []; this.wreck = []; this.marks = []; this.tracks = []; this.last = new Map(); this.tiles = new Map(); this.want = new Set(); this.scars = new Map(); this.sheets = []; this.fine = false; this.q = 1; this.job = 0; this.crew = null;
    this.ready = Promise.all([load('img/atlas.webp'), load('img/panou.webp')]).then(([a, p]) => { this.atlas = canvas(a.width, a.height); this.atlas.getContext('2d').drawImage(a, 0, 0); this.panou = p; for (const k of Object.keys(A)) if (k.endsWith('_r')) for (const t in PAINT) A[k.slice(0, -1) + t] = [...A[k], TEAM.indexOf(t)]; });
    cv.addEventListener('contextrestored', () => { if (this.simw) this.world(this.simw); });
  }

  // ---------- rezoluția: „clasică” (un pixel de joc pe pixel de imagine) sau „fină” (doi) ----------
  async setFine(on) {
    on = on && canFine; if (on && !this.F) { const [m, ...im] = await Promise.all([import('./atlas-fin.js'), load('img/fin0.webp'), load('img/fin1.webp')]); this.sheets = im.map(i => { const c = canvas(i.width, i.height); c.getContext('2d').drawImage(i, 0, 0); return c; }); this.F = m.default; for (const k of Object.keys(this.F)) if (k.endsWith('_r')) for (const t in PAINT) this.F[k.slice(0, -1) + t] = [...this.F[k].slice(0, 6), TEAM.indexOf(t)]; }
    if (!on && this.F && this.fine) { this.F = null; this.sheets = []; } this.fine = on; this.scars.clear(); this.fitted = 0; this.tiles.clear(); this.want.clear(); if (this.simw) { this.world(this.simw); this.fogAt = -99; } return this.fine;
  }
  hire() { // doi lucrători fac solul fin în fundal; dacă browserul nu îi permite, îl facem pe rând, aici
    if (this.crew) return; this.crew = []; try { for (let i = 0; i < 2; i++) { const w = new Worker(new URL('./sol-lucrator.js', import.meta.url), { type: 'module' }); w.busy = 0; w.onmessage = ({ data: d }) => { w.busy = Math.max(0, w.busy - 1); if (d.id === this.job) this.keep(d.x, d.y, d.s, d.D); }; w.onerror = e => { e.preventDefault?.(); this.crew = []; this.want.clear(); }; this.crew.push(w); } } catch { this.crew = []; }
  }
  keep(x, y, s, D) { const t = canvas(TW * s, TH * s); t.getContext('2d').putImageData(new ImageData(D, TW * s, TH * s), 0, 0); const k = (y * 64 + x) * 4 + s; this.want.delete(k); this.tiles.set(k, t); const cap = s > 1 ? this.capF || 170 : CAP; let n = 0; for (const q of this.tiles.keys()) if (q % 4 === s) n++; if (n > cap) for (const q of this.tiles.keys()) if (q % 4 === s) { this.tiles.delete(q); break; } return t; }

  // culorile adversarilor 2 și 3: diferența dintre varianta albastră și cea roșie spune exact cât din fiecare pixel e vopsea
  paint(t) {
    const T = TEAM.indexOf(t); if (!this.atl[T]) this.atl[T] = this.dye(t, A, this.atlas, this.atlas); if (this.fine && !this.sheets[T]) this.sheets[T] = this.dye(t, this.F, this.sheets[1], this.sheets[0]);
  }
  dye(t, A, red, blue) {
    const { width: W, height: H } = red, V = blue.width, read = i => { const c = canvas(i.width, i.height), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0); return x.getImageData(0, 0, c.width, c.height).data; }, src = read(red), ref = red === blue ? src : read(blue), /* citim din copii, ca foile să rămână pe placa grafică */ c = canvas(W, H), x = c.getContext('2d'), out = x.createImageData(W, H), O = out.data, N1 = PAINT[t], dif = RED.map((v, i) => v - BLUE[i]), q = dif.reduce((a, v) => a + v * v, 0), lin = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 1.62), gam = Uint8Array.from({ length: 1025 }, (_, i) => Math.round((i / 1024) ** (1 / 1.62) * 255));
    for (const k in A) if (k.endsWith('_r')) { const a = A[k], b = A[k.slice(0, -1) + 'b']; for (let j = 0; j < a[3]; j++) for (let i = 0; i < a[2]; i++) { const m = ((a[1] + j) * W + a[0] + i) * 4; if (!src[m + 3]) continue; const u = i - a[4] + b[4], v = j - a[5] + b[5], own = u >= 0 && v >= 0 && u < b[2] && v < b[3], n = own ? ((b[1] + v) * V + b[0] + u) * 4 : m, B = own ? ref : src; let L = 0; for (let h = 0; h < 3; h++) L += (lin[src[m + h]] - lin[B[n + h]]) * dif[h]; L = Math.max(0, L / q); for (let h = 0; h < 3; h++) O[m + h] = gam[Math.max(0, Math.min(1024, (lin[src[m + h]] + L * (N1[h] - RED[h])) * 1024 | 0))]; O[m + 3] = src[m + 3]; } }
    x.putImageData(out, 0, 0); return c;
  }

  // ---------- mărimea și poziția imaginii ----------
  // trepte de zoom în care un pixel de joc cade pe un număr întreg de pixeli ai ecranului, plus 0,5 pentru vedere largă
  get levels() { const d = window.devicePixelRatio || 1; if (this.lvD !== d) { this.lvD = d; const L = [.5]; for (let k = 1; k <= 2 * d + .01; k++) if (k / d > .55) L.push(k / d); this.lv = L; } return this.lv; }
  zoomOf(d) { let b = 1, m = 9; for (const l of this.levels) { const e = Math.abs(Math.log(l * d / HALF)); if (e < m) { m = e; b = l; } } return b; }
  get z() { return this.zoomOf(this.dist); }
  size(w, h) { this.w = w; this.h = h; this.fitted = 0; }
  fit() { // în varianta fină imaginea are exact pixelii ecranului: `q` pixeli de imagine pe pixel de joc
    const z = this.z; if (this.fitted === z) return false; this.fitted = z; this.W = Math.ceil(this.w / z); this.H = Math.ceil(this.h / z); const k = z * (window.devicePixelRatio || 1), q = this.q = this.fine ? Math.max(.5, Math.round(k * 2) / 2) : 1;
    this.cv.width = Math.round(this.W * q); this.cv.height = Math.round(this.H * q); this.sh.width = this.W; this.sh.height = this.H; this.cv.style.width = this.W * z + 'px'; this.cv.style.height = this.H * z + 'px'; this.crisp = Math.abs(k - Math.round(k)) < .01 && k > .9 ? 'pixelated' : 'auto'; this.cv.style.imageRendering = this.fine ? 'auto' : this.crisp;
    this.c.imageSmoothingEnabled = this.fine; this.capF = Math.max(170, Math.ceil(this.w / TW + 2) * Math.ceil(this.h / TH + 2) * 1.6 | 0); return true;
  }
  clamp(o) { const x = Math.max(0, this.w / this.z / 2 / CW - 1.5), y = Math.max(0, this.h / this.z / 2 / CH - 2), f = (v, m) => m * 2 >= N ? N / 2 : Math.max(m, Math.min(N - m, v)); o.x = f(o.x, x); o.y = f(o.y, y); }
  get cx() { return Math.round((this.look.x * CW - this.w / this.z / 2) * this.q) / this.q; }
  get cy() { return Math.round((this.look.y * CH - this.h / this.z / 2) * this.q) / this.q; }
  ground(px, py) { const z = this.z; return { x: (px / z + this.cx) / CW, y: (py / z + this.cy) / CH }; }
  screen(x, y, h = 0) { const z = this.z; return { x: (x * CW - this.cx) * z, y: (y * CH - h * UP - this.cy) * z }; }

  // ---------- terenul ----------
  world(sim) {
    this.simw = sim; this.scars.clear(); const s = sim.s; MW = N * CW; MH = N * CH; GX = MW / TW; GY = MH / TH; this.tiles.clear(); this.want.clear(); this.pads = {}; this.job++; this.land = LANDS[s.land] ? s.land : 'iarna'; this.code = new Int32Array(N * N); this.veil = Array.from({ length: GX * GY }, () => ({ codes: null, c: null, stale: 1 })); this.fresh = 2; this.next = 0; if (this.atlas) for (let o = 2; o < s.p.length; o++) this.paint(TEAM[o]); this.fx = []; this.bolts = []; this.wreck = []; this.marks = []; this.tracks = []; this.last.clear(); this.fogAt = -99;
    const old = [[[12, 52], [19, 47], [27, 43], [32, 32]], [[12, 52], [10, 40], [13, 30], [15, 15]], [[12, 52], [22, 53], [33, 50], [49, 49]]]; // salvările vechi nu au drumuri
    this.roads = []; for (const p of s.roads || [...old, ...old.map(r => r.map(([x, y]) => [64 - x, 64 - y]))]) for (let i = 1; i < p.length; i++) this.roads.push([...p[i - 1], ...p[i]].map((v, k) => v * (k % 2 ? CH : CW)));
    this.G = groundWorld(N, s.terr, this.roads, this.land); if (this.fine) { this.hire(); for (const w of this.crew) { w.busy = 0; w.postMessage({ W: this.G, id: this.job }); } }
    // obiecte fixe: plante, stânci, trenul deraiat
    const Q = LANDS[this.land], plant = v => { const n = Q.plante.length / 2, i = Math.min(n - 1, v * n | 0); return Q.plante[i * 2] + ((v * 997 | 0) % Q.plante[i * 2 + 1]); }, stone = v => Q.pietre[0] + (v * Q.pietre[1] | 0);
    this.fixed = []; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = idx(x, y), h = hash(x + 5, y + 11), g = hash(y + 31, x + 3); if (s.terr[i] === 1) { if (h > Q.piatra) this.fixed.push([x + .5, y + .55, stone(g)]); else { this.fixed.push([x + .2 + g * .4, y + .35 + h * .3, plant(h / Q.piatra)]); if (g > .3) this.fixed.push([x + .55 + h * .4, y + .75 + g * .2, plant((g - .3) / .7)]); } }
      else if (!s.terr[i] && !s.saltMax[i] && h > Q.rar) this.fixed.push([x + .5, y + .5, g > .55 ? stone((g - .55) / .45) : plant(g / .55), 1]);
    }
    for (const [x, y, k] of s.city || []) { this.fixed.push([x, y, k]); if (k[0] === 'b' && hash(x | 0, y | 0) > .6) this.fixed.push([x + (hash(y | 0, 3) > .5 ? 1.12 : -1.12), y + 1.1, 'fel0']); }
    for (const [x, y] of s.wrecks || [[21.5, 27.5], [42.5, 36.5]]) for (const k of [-1, 0, 1]) this.fixed.push([x + k * 2.25, y + k * 1.7 + (k ? .1 : 0), 'vag' + (k + 1)]);
    this.ores = []; for (let i = 0; i < N * N; i++) if (s.saltMax[i]) this.ores.push(i);
  }
  tile(x, y, s) { return this.keep(x, y, s, ground(this.G, x, y, s)); }
  // bucata potrivită pentru zoomul curent; până vine cea fină, o arătăm pe cea clasică
  soil(x, y, may) {
    const k = (y * 64 + x) * 4, s = this.fine && this.q > 1 ? 2 : 1; let T = this.tiles.get(k + s); if (T) { this.tiles.delete(k + s); this.tiles.set(k + s, T); return T; }
    if (s === 2) { if (!this.want.has(k + 2)) this.ask(x, y); T = this.tiles.get(k + 1) || this.tiles.get(k + 3); if (T) return T; }
    if (this.fresh || may()) return this.tile(x, y, 1); return null;
  }
  ask(x, y) { const w = this.crew.length && this.crew.reduce((a, b) => b.busy < a.busy ? b : a); if (!w) { this.slow ||= []; if (this.slow.length < 3) this.slow.push([x, y]); return; } if (w.busy > 3) return; w.busy++; this.want.add((y * 64 + x) * 4 + 2); w.postMessage({ x, y, s: 2, id: this.job }); }
  patch(w) { // pata de sub clădiri, în culorile peisajului
    const s = this.fine ? 2 : 1, k = w * 4 + s; if (!this.pads[k]) { const p = pad(this.land, w, s), c = canvas(p.w, p.h); c.getContext('2d').putImageData(new ImageData(p.D, p.w, p.h), 0, 0); this.pads[k] = { c, w: p.w / s, h: p.h / s }; } return this.pads[k];
  }
  fog(sim) { // starea fiecărei celule și a vecinelor ei; bucățile schimbate se redesenează abia când se văd
    const seen = sim.s.p[0].seen, vis = sim.vis[0], all = this.all, code = this.code, st = (x, y) => { const i = (y < 0 ? 0 : y >= N ? N - 1 : y) * N + (x < 0 ? 0 : x >= N ? N - 1 : x); return seen[i] ? vis[i] ? 3 : 1 : 0; };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let c = 0; if (all) c = FULL; else for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) c = c * 4 + st(x + i, y + j); const i = y * N + x; if (code[i] === c) continue; code[i] = c;
      for (let b = y * CH / TH | 0; b <= ((y + 1) * CH - 1) / TH; b++) for (let a = x * CW / TW | 0; a <= ((x + 1) * CW - 1) / TW; a++) this.veil[b * GX + a].stale = 1;
    }
  }
  shade(tx, ty) { // negru peste ce n-ai explorat, umbră peste ce nu vezi acum; întoarce o imagine, o culoare sau nimic
    const V = this.veil[ty * GX + tx]; if (!V.stale) return V.c; V.stale = 0;
    const x0 = tx * TW, y0 = ty * TH, a0 = x0 / CW | 0, a1 = (x0 + TW - 1) / CW | 0, b0 = y0 / CH | 0, b1 = (y0 + TH - 1) / CH | 0, now = []; for (let y = b0; y <= b1; y++) for (let x = a0; x <= a1; x++) now.push(this.code[y * N + x]);
    if (now.every(c => c === now[0]) && (now[0] === 0 || now[0] === FULL || now[0] === DIM)) { V.codes = null; return V.c = now[0] === 0 ? '#000' : now[0] === FULL ? null : 'rgba(0,0,0,.345)'; }
    if (!V.codes) { V.c = canvas(TW, TH); V.im = V.c.getContext('2d').createImageData(TW, TH); } const D = V.im.data, v = new Array(9); let n = 0;
    for (let y = b0; y <= b1; y++) for (let x = a0; x <= a1; x++, n++) {
      let c = now[n]; if (V.codes && V.codes[n] === c) continue; const flat = c === FULL ? 0 : c === 0 ? 255 : -1; for (let k = 8; k >= 0; k--) { v[k] = c & 3; c >>= 2; }
      for (let q = Math.max(0, y0 - y * CH); q < CH && y * CH + q < y0 + TH; q++) for (let p = Math.max(0, x0 - x * CW); p < CW && x * CW + p < x0 + TW; p++) {
        const gx = x * CW + p, gy = y * CH + q, o = ((gy - y0) * TW + gx - x0) * 4 + 3; if (flat >= 0) { D[o] = flat; continue; }
        const u = (p + .5) / CW - .5, w = (q + .5) / CH - .5, a = u < 0 ? 0 : 1, b = w < 0 ? 0 : 1, f = u < 0 ? u + 1 : u, g = w < 0 ? w + 1 : w, k = b * 3 + a, A0 = v[k], A1 = v[k + 1], A2 = v[k + 3], A3 = v[k + 4], w0 = (1 - f) * (1 - g), w1 = f * (1 - g), w2 = (1 - f) * g, w3 = f * g, s = (A0 && w0) + (A1 && w1) + (A2 && w2) + (A3 && w3), t = (A0 === 3 && w0) + (A1 === 3 && w1) + (A2 === 3 && w2) + (A3 === 3 && w3);
        const jag = JAG[(gy & 256 ? 255 - (gy & 255) : gy & 255) << 8 | (gx & 256 ? 255 - (gx & 255) : gx & 255)]; D[o] = Math.max(Math.max(0, Math.min(1, (.6 + jag - s) * 9)) * 255, Math.max(0, Math.min(1, (.62 + jag * .6 - t) * 5)) * 88);
      }
    }
    V.codes = now; V.c.getContext('2d').putImageData(V.im, 0, 0); return V.c;
  }

  // ---------- efecte ----------
  puff(k, n, x, y, z, T, o) { if (this.fx.length < 500) this.fx.push({ k, n, x, y, z, T, t: 0, vx: 0, vy: 0, vz: 0, ...o }); }
  crater(x, y, k) { this.marks.push({ x, y, k, t: 90 }); if (this.marks.length > 90) this.marks.shift(); }
  event(e, sim) {
    const cell = (x, y) => idx(Math.min(N - 1, Math.max(0, x | 0)), Math.min(N - 1, Math.max(0, y | 0))), vis = (x, y) => this.all || sim.vis[0][cell(x, y)], rnd = Math.random, wet = (x, y) => sim.s.terr[cell(x, y)] === 2;
    const ez = (e.z || 0); if (e.k === 'fire' && vis(e.x, e.y)) {
      if (e.g === 'bomb') return;
      if (e.g === 'charge') { this.last.set(e.id, { ...this.last.get(e.id), kick: 1 }); return; } const inf = UNITS[e.type]?.armor === 'inf', r = inf ? .55 : e.type === 'cuirasat' ? .95 : e.type === 'salupa' || ez ? .4 : .85, z = ez + (inf ? .45 : e.type === 'mortar' ? .95 : e.type === 'turn' || e.type === 'aa' ? .75 : ez ? .2 : .58), x = e.x + Math.cos(e.a) * r, y = e.y + Math.sin(e.a) * r; this.last.set(e.id, { ...this.last.get(e.id), kick: 1 });
      if (e.g === 'mg') { this.puff('flash', 1, x, y, z, .06); this.bolts.push({ x0: x, y0: y - z * UP / CH, x1: e.tx + (rnd() - .5) * .3, y1: e.ty + (rnd() - .5) * .3 - (e.tz || 0) * UP / CH, t: 0 }); }
      else { this.puff('exs', 4, x, y, z, .16); this.puff('sl', 7, x, y, z, .6, { vx: Math.cos(e.a) * .5, vy: Math.sin(e.a) * .5, vz: .3 }); if (e.type === 'harponier') this.puff('sl', 7, e.x - Math.cos(e.a) * .5, e.y - Math.sin(e.a) * .5, .5, .7, { vx: -Math.cos(e.a), vy: -Math.sin(e.a) }); }
    } else if (e.k === 'impact' && vis(e.x, e.y)) {
      const big = e.g === 'mortar' || e.g === 'charge' || e.g === 'bomb'; if (ez > .3) { this.puff('exm', 10, e.x, e.y, ez + .2, .5); return; } if (e.g === 'charge') { this.shake = .6; for (let i = 0; i < 4; i++) this.puff('exb', 14, e.x + (rnd() - .5) * 1.4, e.y + (rnd() - .5) * 1.2, .3, .9, { t: -i * .08 }); } this.puff(big ? 'exb' : 'exm', big ? 14 : 10, e.x, e.y, .15, big ? .9 : .6); if (big && !wet(e.x, e.y)) this.crater(e.x, e.y, 'cr' + (2 + rnd() * 2 | 0)); else if (rnd() < .4 && !wet(e.x, e.y)) this.crater(e.x, e.y, 'cr' + (rnd() * 2 | 0));
    } else if (e.k === 'die' && vis(e.x, e.y)) {
      const w = e.b ? BUILDINGS[e.type].w : 0; if (w) { this.crater(e.x, e.y, 'cr4'); for (let i = 0; i < w * 3; i++) this.puff('exb', 14, e.x + (rnd() - .5) * w * .8, e.y + (rnd() - .5) * w * .8, rnd() * .6, .8 + rnd() * .5, { t: -i * .07 }); this.shake = 1; for (let i = 0; i < w * 5; i++) this.puff('sd', 7, e.x + (rnd() - .5) * w, e.y + (rnd() - .5) * w, .3, 1.5 + rnd() * 2, { vz: .8, vx: .3, t: -rnd() }); }
      else if (UNITS[e.type].armor === 'inf') this.marks.push({ x: e.x, y: e.y, k: `${CAM[e.type]}31_${face(this.last.get(e.id)?.f ?? 0, 16)}_${TEAM[e.o]}`, f: `${CAM[e.type]}30_${face(this.last.get(e.id)?.f ?? 0, 16)}_${TEAM[e.o]}`, t: 9 });
      else if (ez > .3) { // aparat doborât: cade arzând și explodează la sol
        this.puff('exb', 14, e.x, e.y, ez, .8); this.wreck.push({ k: `${FLY[e.type]}${face(this.last.get(e.id)?.f ?? 0, 32)}_${TEAM[e.o]}`, x: e.x, y: e.y, z: ez, vz: 0, a: this.last.get(e.id)?.f ?? 0, v: UNITS[e.type].plane ? 3 : .8 });
      } else { this.puff('exb', 14, e.x, e.y, .3, .9); this.crater(e.x, e.y, 'cr3'); for (let i = 0; i < 5; i++) this.puff('sd', 7, e.x, e.y, .4, 1.4 + rnd(), { vz: .9, vx: .3, t: -i * .22 }); }
    } else if (e.k === 'level' && e.b && vis(e.x, e.y)) { const w = BUILDINGS[e.type].w; for (let i = 0; i < 10; i++) this.puff('star', 1, e.x + (rnd() - .5) * w, e.y + (rnd() - .3) * w * .7, .2 + rnd(), .8 + rnd() * .6, { vz: .9, t: -rnd() * .4 });
    } else if (e.k === 'hit' && e.g === 'fire') this.puff('exs', 4, e.x + (rnd() - .5) * .8, e.y + (rnd() - .5) * .6, .3 + rnd() * .4, .5, { vz: .6 }); else if (e.k === 'hit' && e.g === 'mg' && rnd() < .5 && vis(e.x, e.y)) this.puff('flash', 1, e.x + (rnd() - .5) * .4, e.y + (rnd() - .5) * .3, .3, .07);
    else if (e.k === 'place' && vis(e.x, e.y)) { const w = BUILDINGS[e.type].w; for (let i = 0; i < 14; i++) { const a = i / 14 * TAU; this.puff('du', 7, e.x + Math.cos(a) * w * .5, e.y + Math.sin(a) * w * .5, .1, .8, { vx: Math.cos(a), vy: Math.sin(a) }); } }
  }

  // ---------- cadrul: `a` interpolează între doi pași de simulare ----------
  // desene lovite: clădirile capătă găuri și fum negru pe pereți, vehiculele se afumă. Se fac o dată și se țin minte.
  scar(im, s, k, n, m) {
    const key = k + n + (m < 1 ? 'f' : ''); let o = this.scars.get(key); if (o) return o; if (this.scars.size > 260) this.scars.delete(this.scars.keys().next().value);
    const w = s[2], h = s[3], z = 1 / m; o = canvas(w, h); const x = o.getContext('2d', { willReadFrequently: true }); x.drawImage(im, s[0], s[1], w, h, 0, 0, w, h); const D = BLD.has(k.slice(0, -2)) ? x.getImageData(0, 0, w, h).data : null; x.globalCompositeOperation = 'source-atop';
    x.fillStyle = n > 1 ? 'rgba(18,14,12,.42)' : 'rgba(24,18,14,.2)'; x.fillRect(0, 0, w, h); if (D) {
      let q = 0; const R = () => hash(k.charCodeAt(0) * 7 + k.charCodeAt(2), 31 + q++), want = n > 1 ? 9 : 4; for (let i = 0, tries = 0; i < want && tries < 90; tries++) {
        const X = (.12 + R() * .76) * w, Y = (.15 + R() * .7) * h, r = (5 + R() * 8) * z * (n > 1 ? 1.15 : .9); if (D[((Y | 0) * w + (X | 0)) * 4 + 3] < 200 || D[((Math.min(h - 1, Y + r) | 0) * w + (X | 0)) * 4 + 3] < 200) continue; i++;
        const g = x.createRadialGradient(X, Y, r * .4, X, Y, r * 2.6); g.addColorStop(0, 'rgba(12,9,8,.75)'); g.addColorStop(1, 'rgba(12,9,8,0)'); x.fillStyle = g; x.fillRect(X - r * 3, Y - r * 3, r * 6, r * 6);
        const P = Array.from({ length: 9 }, (_, j) => { const a = j / 9 * TAU, u = r * (.55 + R() * .6); return [Math.cos(a) * u, Math.sin(a) * u * .8]; }), path = (dx, dy) => { x.beginPath(); P.forEach(([a, b], j) => j ? x.lineTo(X + a + dx, Y + b + dy) : x.moveTo(X + a + dx, Y + b + dy)); x.closePath(); x.fill(); };
        x.fillStyle = '#8a8478'; path(0, 1.6 * z); x.fillStyle = '#0c0a0a'; path(0, 0); x.strokeStyle = 'rgba(10,8,8,.8)'; x.lineWidth = z; x.beginPath(); for (let j = 0; j < 3; j++) { let a = R() * TAU, u = X, v = Y; x.moveTo(u, v); for (let l = 0; l < 3; l++) { a += (R() - .5) * 1.1; u += Math.cos(a) * r * .8; v += Math.sin(a) * r * .6; x.lineTo(u, v); } } x.stroke();
      }
    } this.scars.set(key, o); return o;
  }
  spr(c, k, x, y, part = 1, hurt = 0) {
    const f = this.fine && c === this.c && this.F[k], s = f || A[k]; if (!s) return; const im = f ? this.sheets[f[6]] : this.atl[s[6]] || this.atlas, m = f ? .5 : 1, n = part === 1 ? s[3] : Math.max(1, s[3] * part | 0); if (hurt) return c.drawImage(this.scar(im, s, k, hurt, m), x - s[4] * m, y - s[5] * m, s[2] * m, s[3] * m);
    c.drawImage(im, s[0], s[1] + s[3] - n, s[2], n, x - s[4] * m, y + (s[3] - n - s[5]) * m, s[2] * m, n * m);
  }
  draw(sim, prev, a, dt) {
    this.time += dt; this.shake = Math.max(0, this.shake - dt * 2.5); this.fit(); const s = sim.s, t = this.time, c = this.c, S = this.sc, { W, H } = this, q = this.shake * 10, K = this.q, ox = -this.cx + Math.round((Math.random() - .5) * q), oy = -this.cy + Math.round((Math.random() - .5) * q), LAND = LANDS[this.land]; c.setTransform(K, 0, 0, K, 0, 0);
    const on = (x, y, m = 110) => x > -m && y > -m && x < W + m && y < H + m, X = x => Math.round(x * CW * K) / K + ox, Y = (y, z = 0) => Math.round((y * CH - z * UP) * K) / K + oy;
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H); if (s.tick - this.fogAt >= 5 || s.tick < this.fogAt || this.fogAll !== this.all) { this.fogAt = s.tick; this.fogAll = this.all; this.fog(sim); }
    const tx0 = Math.max(0, Math.floor(-ox / TW)), ty0 = Math.max(0, Math.floor(-oy / TH)), tx1 = Math.min(GX - 1, Math.floor((W - ox) / TW)), ty1 = Math.min(GY - 1, Math.floor((H - oy) / TH)), start = performance.now(); let busy = 0; // solul nou se face în cel mult 10 ms pe cadru
    const may = () => performance.now() - start < 10, bare = `rgb(${LAND.sol})`; for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) { if (this.shade(x, y) === '#000') continue; const T = this.soil(x, y, may); if (T) c.drawImage(T, x * TW + ox, y * TH + oy, TW, TH); else { busy = 1; c.fillStyle = bare; c.fillRect(x * TW + ox, y * TH + oy, TW, TH); } }
    if (this.slow?.length) { const [x, y] = this.slow.shift(); this.slow.length = 0; if (this.fine) this.tile(x, y, 2); busy = 1; }
    if (this.fresh) this.fresh--; else if (!busy && !(this.fine && K > 1) && this.tiles.size < Math.min(CAP, GX * GY)) for (let n = 0; n < GX * GY; n++) { const i = this.next = (this.next + 1) % (GX * GY); if (!this.tiles.has(((i / GX | 0) * 64 + i % GX) * 4 + 1) && this.shade(i % GX, i / GX | 0) !== '#000') { this.tile(i % GX, i / GX | 0, 1); break; } } // restul solului explorat, câte o bucată pe cadru
    for (const i of this.ores) { const f = s.salt[i] / 420; if (f < .04) continue; const x = X(i % N + .5), y = Y((i / N | 0) + .5); if (on(x, y, 40)) this.spr(c, `ore${Math.min(3, f * 4 | 0)}_${hash(i, 7) * 4 | 0}`, x, y); }
    // urme și cratere
    c.fillStyle = 'rgba(70,56,52,.2)'; for (const k of this.tracks) { const x = X(k.x), y = Y(k.y); if (on(x, y, 20)) for (const g of [-1, 1]) c.fillRect(x + Math.round(-Math.sin(k.a) * 14 * g) - 2, y + Math.round(Math.cos(k.a) * 10.5 * g) - 1, 4, 3); }
    const live = []; for (const e of s.ents) if (e.o === 0 || this.all || (e.b ? e.kn & 1 : sim.sees(0, e))) live.push(e);
    for (const e of live) if (e.b) { const x = X(e.x), y = Y(e.y); if (on(x, y, 190)) { const p = this.patch(BUILDINGS[e.type].w); c.drawImage(p.c, x - p.w / 2, y - p.h / 2, p.w, p.h); } }
    this.marks = this.marks.filter(m => (m.t -= dt) > 0); for (const m of this.marks) this.spr(c, m.f && m.t > 8.8 ? m.f : m.k, X(m.x), Y(m.y));
    // întâi toate umbrele, într-un singur strat, apoi obiectele de la nord la sud
    S.clearRect(0, 0, W, H); const L = []; let hurt = 0; const dark = (k, x, y) => this.spr(S, (k[k.length - 2] === '_' && TEAM.includes(k[k.length - 1]) ? k.slice(0, -2) : k) + '~', x, y), put = (k, x, y, key, shade = 1, dx = 0, dy = 0) => { L.push([key, k, x + dx, y + dy, undefined, hurt]); if (shade) dark(k, x + dx, y + dy); };
    for (const [x, y, k, lone] of this.fixed) { const px = X(x), py = Y(y); if (on(px, py, 150) && !(lone && sim.bld[idx(x | 0, y | 0)])) put(k, px, py, y); }
    for (const e of live) {
      hurt = !e.b && UNITS[e.type].armor === 'inf' ? 0 : condOf(e.hp / sim.d(e).hp); const p = prev.get(e.id), lerp = k => p ? p[k] + (e[k] - p[k]) * a : e[k], la = k => { if (!p) return e[k]; let d = e[k] - p[k]; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return p[k] + d * a; }, x = lerp('x'), y = lerp('y'), px = X(x), py = Y(y), T = TEAM[e.o]; let m = this.last.get(e.id); if (!m) this.last.set(e.id, m = {}); m.kick = Math.max(0, (m.kick || 0) - dt * 7);
      if (e.b) {
        const D = BUILDINGS[e.type], f = e.hp / sim.d(e).hp, w = D.w, low = sim.lowPower(e.o); if (on(px, py, 190)) {
          const up = e.born ? Math.min(1, (s.tick - e.born + 1) / 16) : 1, k = `${BSPR[e.type]}_${T}`; if (up < 1) L.push([y, k, px, py, up]); else put(k, px, py, y);
          if (e.type === 'turn' && up === 1) { const ta = la('ta'); put(`tunt${face(ta, 32)}_${T}`, px, py, y + .01, 1, -Math.round(Math.cos(ta) * m.kick * 4), -Math.round(Math.sin(ta) * m.kick * 4) + (low ? 4 : 0)); }
          if (e.type === 'radar' && up === 1) { if (!low) m.spin = (m.spin || 0) + dt * 1.1; put(`radt${face(m.spin || 0, 32)}_${T}`, px, py, y + .01); }
          if (e.type === 'aa' && up === 1) put(`aat${face(la('ta'), 32)}_${T}`, px, py + (low ? 3 : 0), y + .01);
          if (e.type === 'moara' && !low && Math.random() < dt * 5) { const i = Math.random() < .5 ? 0 : 1; this.puff('sl', 7, x - .42 + i * .46, y - .12 - i * .1, 1.75, 2.2, { vz: .7, vx: .45 }); }
        }
        if (f < .6) { const n = f < .3 ? 3 : 1; for (let i = 0; i < n; i++) { const X0 = x + (hash(e.id, i) - .5) * w * .6, Y0 = y + (hash(i, e.id) - .4) * w * .5; if (on(px, py)) L.push([y + .02, 'fl' + ((t * 9 + i * 2 + e.id) % 6 | 0), X(X0), Y(Y0, .45)]); if (Math.random() < dt * 3) this.puff('sd', 7, X0, Y0, .8, 1.8, { vz: .9, vx: .4 }); } }
        continue;
      }
      const d = UNITS[e.type], mv = p && Math.hypot(e.x - p.x, e.y - p.y) > .01, ang = la('a'), i = face(ang, 32); m.f = ang; if (!on(px, py, d.air ? 220 : 110)) continue;
      if (d.air) { // umbra rămâne pe sol, deplasată după soare; elicea e desenată din cod
        const z = lerp('z'), k = `${FLY[e.type]}${i}_${T}`, bob = d.plane ? 0 : Math.sin(t * 2.2 + e.id) * .04 * Math.min(1, z), Z = z + bob; dark(k, X(x + z * .62), Y(y - z * .28)); L.push([e.gnd ? y + .8 : y + 60, k, px, Y(y, Z), undefined, hurt]); if (e.type === 'elicopter') L.push([y + 60.01, '*h', X(x - Math.cos(ang) * .02), Y(y - Math.sin(ang) * .02, Z + .64), t * 31 + e.id]);
        if (e.hp < sim.d(e).hp * .45 && Math.random() < dt * 9) this.puff('sd', 7, x, y, Z + .3, 1.1); if (!d.plane && z < 1 && Math.random() < dt * 12) this.puff('du', 6, x + Math.random() - .5, y + Math.random() - .5, .05, .6, { vx: Math.random() - .5 }); continue;
      }
      if (d.armor === 'inf') { // cadrul alergării ține de drumul făcut, ca tălpile să nu alunece
        if (mv) m.run = (m.run || 0) + Math.min(.2, Math.hypot(x - (m.px ?? x), y - (m.py ?? y))) * 9; m.px = x; m.py = y; if (m.kick > 0) m.aim = t + .7; const aim = m.aim > t || (e.tgt && !mv), k = `${CAM[e.type]}${mv ? 1 + (m.run | 0) % 8 : aim ? 20 : 0}_${face(ang, 16)}_${T}`;
        if (d.stealth && !e.spot && e.o === 0) { c.globalAlpha = 1; L.push([y, k, px, py, -.55]); } else put(k, px, py, y, 1, m.kick > .5 ? -Math.round(Math.cos(ang) * 2) : 0, 0); continue;
      }
      const jig = mv && (t * 12 + e.id) % 4 < 1 ? -1 : 0, ta = la('ta'), kx = -Math.round(Math.cos(ta) * m.kick * 4), ky = -Math.round(Math.sin(ta) * m.kick * 4), n = TUR[e.type];
      if (n) { put(`${n}b${i}_${T}`, px, py, y); put(`${n}t${face(ta, 32)}_${T}`, px, py, y + .01, 1, e.type === 'cuirasat' ? kx : 0, (e.type === 'cuirasat' ? ky : 0) + jig); }
      else if (e.type === 'mortar') put(`obuz${i}_${T}`, px, py, y, 1, kx, ky); else if (e.type === 'radmob') { const o = .245; put(`rmob${i}_${T}`, px, py + jig, y); put(`rmot${face(t * 1.6 + e.id, 32)}_${T}`, px, py, y + .01, 1, Math.round(o * (1 - Math.cos(ang)) * CW), Math.round(-o * Math.sin(ang) * CH) + jig); } else if (e.type === 'atelier') put(`ate${i}_${T}`, px, py + jig, y); else put(`cam${(e.load || 0) > d.cap * .15 ? 1 : 0}${i}_${T}`, px, py + jig, y);
      if (mv) { if (Math.hypot(x - (m.tx ?? -9), y - (m.ty ?? -9)) > .22) { m.tx = x; m.ty = y; this.tracks.push({ x: x - Math.cos(ang) * .35, y: y - Math.sin(ang) * .35, a: ang }); if (this.tracks.length > 900) this.tracks.splice(0, 100); } if (Math.random() < dt * 3) this.puff('du', 5, x - Math.cos(ang) * .6, y - Math.sin(ang) * .6, .1, .6, { vz: .2 }); }
      if (e.hp < sim.d(e).hp * .4 && Math.random() < dt * 4) this.puff('sd', 7, x, y, .6, 1.3, { vz: .9, vx: .3 }); if (e.hs === 'dig' && s.tick - (e.dig || 0) < 5 && Math.random() < dt * 6) this.puff('du', 6, x + Math.cos(ang) * .8, y + Math.sin(ang) * .8, .1, .5, { vz: .4 });
    }
    for (const e of live) if (s.tick - (e.healT ?? -99) < 12 && Math.random() < dt * 3) this.puff('plus', 1, e.x + (Math.random() - .5) * .5, e.y, .7, .7, { vz: .7 });
    if (this.last.size > 400) for (const k of this.last.keys()) if (!sim.byId.has(k)) this.last.delete(k);
    for (const p of s.shots) { if (!this.all && !sim.vis[0][idx(Math.min(N - 1, Math.max(0, p.x | 0)), Math.min(N - 1, Math.max(0, p.y | 0)))]) continue; const f = Math.min(1, (p.t + a) / p.T), big = p.g === 'mortar' || p.g === 'bomb', x = p.sx + (p.tx - p.sx) * f, y = p.sy + (p.ty - p.sy) * f, z = p.g === 'bomb' ? (p.sz + .1) * (1 - f * f) : .55 + (p.sz || 0) * (1 - f) + (p.tz || 0) * f + Math.sin(f * Math.PI) * (big ? 4.2 : .12), r = p.rk || p.type === 'harponier'; L.push([y + (p.sz || p.tz ? 61 : 9), r ? '*r' : big ? '*m' : '*s', X(x), Y(y, z), Math.atan2(p.ty - p.sy + ((p.sz || 0) - (p.tz || 0)) * .8, p.tx - p.sx)]); S.fillStyle = '#000'; S.fillRect(X(x) - 2, Y(y), big ? 6 : 4, 3); if (r && Math.random() < dt * 40) this.puff('sl', 5, x, y, z, .5); }
    this.wreck = this.wreck.filter(w => { w.vz -= dt * 3.2; w.z += w.vz * dt; w.x += Math.cos(w.a) * w.v * dt; w.y += Math.sin(w.a) * w.v * dt; if (Math.random() < dt * 30) this.puff(Math.random() < .3 ? 'exs' : 'sd', Math.random() < .3 ? 4 : 7, w.x, w.y, w.z + .2, .8); if (w.z > 0) { L.push([w.y + 60, w.k, X(w.x), Y(w.y, w.z)]); return true; } this.puff('exb', 14, w.x, w.y, .2, .9); if (sim.s.terr[idx(Math.min(N - 1, Math.max(0, w.x | 0)), Math.min(N - 1, Math.max(0, w.y | 0)))] !== 2) this.crater(w.x, w.y, 'cr3'); for (let i = 0; i < 4; i++) this.puff('sd', 7, w.x, w.y, .3, 1.5, { vz: .9, vx: .3, t: -i * .2 }); return false; });
    c.globalAlpha = .44; c.drawImage(this.sh, 0, 0, W, H); c.globalAlpha = 1; L.sort((p, r) => p[0] - r[0]);
    for (const [, k, x, y, v, q] of L) {
      if (k[0] === '*') { const dx = Math.cos(v), dy = Math.sin(v) * .8;
        if (k === '*h') { c.fillStyle = 'rgba(40,42,48,.16)'; c.beginPath(); c.ellipse(x, y, 45, 34, 0, 0, 7); c.fill(); c.strokeStyle = 'rgba(28,28,32,.8)'; c.lineWidth = 3; c.lineCap = 'butt'; c.beginPath(); for (const q of [0, Math.PI / 2]) { const u = Math.cos(v + q) * 45, w = Math.sin(v + q) * 34; c.moveTo(x - u, y - w); c.lineTo(x + u, y + w); } c.stroke(); c.fillStyle = '#70747a'; c.fillRect(x - 3, y - 2, 6, 4); }
        else if (k === '*m') { c.fillStyle = '#17171b'; c.beginPath(); c.arc(x, y, 4.5, 0, 7); c.fill(); c.fillStyle = '#9a9aa2'; c.fillRect(x - 2, y - 3, 3, 2); }
        else { const n = k === '*r' ? 15 : 7; c.lineCap = 'round'; c.lineWidth = k === '*r' ? 4 : 5; c.strokeStyle = k === '*r' ? '#e8e4dc' : '#c87018'; c.beginPath(); c.moveTo(x - dx * n / 2, y - dy * n / 2); c.lineTo(x + dx * n / 2, y + dy * n / 2); c.stroke(); c.fillStyle = k === '*r' ? '#fcb030' : '#fff6c8'; c.beginPath(); c.arc(x - (k === '*r' ? dx * 9 : 0), y - (k === '*r' ? dy * 9 : 0), 3, 0, 7); c.fill(); if (k === '*r') { c.fillStyle = '#403c40'; c.beginPath(); c.arc(x + dx * 8, y + dy * 8, 2.6, 0, 7); c.fill(); } } }
      else if (v < 0) { c.globalAlpha = -v; this.spr(c, k, x, y); c.globalAlpha = 1; } else if (v !== undefined) this.spr(c, k, x, y, v); else this.spr(c, k, x, y, 1, q);
    }
    // trasoare, explozii, fum
    this.bolts = this.bolts.filter(b => (b.t += dt * 9) < 1); for (const b of this.bolts) { const dx = (b.x1 - b.x0) * CW, dy = (b.y1 - b.y0) * CH, n = Math.hypot(dx, dy) || 1, o = b.t * n * .85; c.strokeStyle = '#fcec9c'; c.lineWidth = 2; c.beginPath(); c.moveTo(b.x0 * CW + dx * o / n + ox, b.y0 * CH + dy * o / n + oy); c.lineTo(b.x0 * CW + dx * (o + 14) / n + ox, b.y0 * CH + dy * (o + 14) / n + oy); c.stroke(); }
    const keep = []; for (const p of this.fx) { p.t += dt; if (p.t >= p.T) continue; keep.push(p); if (p.t < 0) continue; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const x = X(p.x), y = Y(p.y, p.z); if (!on(x, y)) continue; if (p.k === 'flash') { for (const [q, w] of [['#f0801c', 7], ['#fccc50', 5], ['#fffbe0', 2.5]]) { c.fillStyle = q; c.beginPath(); c.arc(x, y, w, 0, 7); c.fill(); } } else if (p.k === 'star') { c.fillStyle = '#7a5410'; c.fillRect(x - 5, y - 1, 11, 3); c.fillRect(x - 1, y - 5, 3, 11); c.fillStyle = '#fce070'; c.fillRect(x - 4, y, 9, 1); c.fillRect(x, y - 4, 1, 9); c.fillRect(x - 1, y - 1, 3, 3); } else if (p.k === 'plus') { c.fillStyle = '#0a2a0a'; c.fillRect(x - 2, y - 6, 5, 13); c.fillRect(x - 6, y - 2, 13, 5); c.fillStyle = '#4cf04c'; c.fillRect(x - 1, y - 5, 3, 11); c.fillRect(x - 5, y - 1, 11, 3); } else this.spr(c, p.k + (p.t / p.T * p.n | 0), x, y); } this.fx = keep;
    for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) { const v = this.shade(x, y); if (!v) continue; if (typeof v === 'string') { c.fillStyle = v; c.fillRect(x * TW + ox, y * TH + oy, TW, TH); } else c.drawImage(v, x * TW + ox, y * TH + oy); }
  }

  icon(ty) { const c = canvas(256, 192), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; if (!CAM[ty]) { const k = A[BSPR[ty] + '_b'], z = Math.min(248 / k[2], 184 / k[3]); x.fillStyle = '#3c3a24'; x.fillRect(0, 0, 256, 192); x.drawImage(this.atlas, k[0], k[1], k[2], k[3], 128 - k[2] * z / 2, 96 - k[3] * z / 2, k[2] * z, k[3] * z); } else x.drawImage(this.panou, CAMEO.indexOf(CAM[ty]) * 256, 0, 256, 192, 0, 0, 256, 192); return c.toDataURL(); }
}
