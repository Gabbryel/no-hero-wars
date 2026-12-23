// Simularea jocului: fără grafică, fără DOM, pas fix și RNG propriu.
// Aceeași stare + aceleași comenzi => același rezultat (bază pentru multiplayer și reluări).
import { N, resize, TPS, BUILDINGS, UNITS, LEVELS, MAXLV, eff, upCost, upTime, condOf, WORK } from './data.js';
import { think } from './ai.js';
import { startMission, runMission } from './misiuni.js';

export const idx = (x, y) => y * N + x;
export const inMap = (x, y) => x >= 0 && y >= 0 && x < N && y < N;
const DT = 1 / TPS;
export const def = e => e.b ? BUILDINGS[e.type] : UNITS[e.type];
export const qOf = t => BUILDINGS[t] ? 'bld' : { cazarma: 'inf', santier: 'veh', aerodrom: 'air' }[UNITS[t].at]; // coada în care intră
export const arm = e => e.b ? 'bld' : UNITS[e.type].air && e.gnd ? 'light' : UNITS[e.type].armor; // avioanele parcate se lovesc ca vehiculele
export const canHit = (g, e) => g.vs[arm(e)] > 0;
const wrap = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class Sim {
  constructor(seed = 1, level = 'normal', bots = [1], n = 64, players = 2, land = 'iarna', mis = '') {
    resize(n); const all = Array.from({ length: players }, (_, o) => o);
    this.s = {
      v: 3, n, land, seed, rng: seed >>> 0, level, bots, tick: 0, nextId: 1, over: -1, ents: [], shots: [],
      terr: new Array(N * N).fill(0), salt: new Array(N * N).fill(0), saltMax: new Array(N * N).fill(0),
      p: all.map(o => ({ salt: 3000, gen: 0, use: 0, eco: bots.includes(o) && o > 0 ? LEVELS[level].eco : 1,
        q: { bld: newQ(), inf: newQ(), veh: newQ(), air: newQ() }, seen: new Array(N * N).fill(0), det: {}, lv: {}, up: {},
        stats: { mined: 0, made: 0, lost: 0, kills: 0 }, ai: bots.includes(o) ? { wave: LEVELS[level].wave, waves: 0 } : null })),
      start: [[11, N - 12], [N - 12, 11], [11, 11], [N - 12, N - 12]].slice(0, players), wrecks: [], roads: [], scans: [],
    };
    this.events = [];
    this.makeMap();
    this.init(); if (mis) { this.s.m = { id: mis }; startMission(this); this.vision(); return; }
    for (const o of all) {
      const [x, y] = this.s.start[o], i = Math.sign(N / 2 - x), j = Math.sign(N / 2 - y);
      this.addBuilding('far', o, x - 1, y - 1);
      this.addUnit('salupa', o, x + 3.5 * i, y + 2.5 * j);
      for (let k = 0; k < 3; k++) this.addUnit('scafandru', o, x + (2.5 + k * .6) * i, y + 3.6 * j);
    }
    this.afterBuildings(); this.vision();
  }

  static load(json) {
    const g = Object.create(Sim.prototype);
    g.s = typeof json === 'string' ? JSON.parse(json) : json;
    if (g.s.v === 1) { // partide salvate înainte de hărți și adversari la alegere
      g.s.v = 2; g.s.n = 64; for (const p of g.s.p) { p.q.air = newQ(); p.det = {}; } for (const e of g.s.ents) if (e.b && e.kn) e.kn = 1 << 1 - e.o;
    }
    if (g.s.v === 2) { g.s.v = 3; g.s.scans = []; for (const p of g.s.p) { p.lv = {}; p.up = {}; } } // înainte de îmbunătățiri și radare
    g.s.land ||= 'iarna'; // înainte de peisaje
    if (g.s.v !== 3) throw new Error('versiune de salvare necunoscută');
    resize(g.s.n);
    g.events = []; g.init(); g.afterBuildings(); g.vision();
    return g;
  }
  save() { return JSON.stringify(this.s, (k, v) => typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1e4) / 1e4 : v); }

  init() {
    this.blk = new Uint8Array(N * N); this.bld = new Int32Array(N * N);
    this.all = this.s.p.map((_, o) => o); this.vis = this.all.map(() => new Uint8Array(N * N)); this.rad = this.all.map(() => new Set());
    this.byId = new Map(this.s.ents.map(e => [e.id, e]));
    this.gCost = new Float32Array(N * N); this.from = new Int32Array(N * N); this.mark = new Int32Array(N * N); this.stamp = 0;
    this.heap = new Int32Array(N * N * 9); this.hk = new Float32Array(N * N * 9);
  }

  rnd() { // mulberry32, cu starea în salvare
    let t = this.s.rng = (this.s.rng + 0x6D2B79F5) >>> 0;
    t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }

  // ---------- harta: simetrică prin rotație (de 2 ori la doi jucători, de 4 ori la mai mulți), deci egală pentru toți ----------
  makeMap() {
    const s = this.s, four = s.p.length > 2, K = N / 64, M = N - 1, rnd = () => this.rnd(), flip = b => M - b; // b: distanța de la marginea de jos
    const turns = (x, y) => four ? [[x, y], [M - y, x], [M - x, M - y], [y, M - x]] : [[x, y], [M - x, M - y]];
    const put = (a, x, y, v) => { for (let [X, Y] of turns(x, y)) { X = Math.round(X); Y = Math.round(Y); if (inMap(X, Y)) a[idx(X, Y)] = v; } };
    const blob = (a, cx, cy, r, v) => { const ph = rnd() * 6, R = Math.ceil(r); for (let y = -R - 2; y <= R + 2; y++) for (let x = -R - 2; x <= R + 2; x++) {
      const an = Math.atan2(y, x); if (Math.hypot(x, y) < r * (1 + .22 * Math.sin(an * 3 + ph) + .12 * Math.sin(an * 5 - ph))) put(a, cx + x, cy + y, v); } };
    // apa care desparte taberele, cu treceri: în diagonală la doi jucători, în cruce la mai mulți
    if (!four) { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const t = Math.abs(x + y - M) / Math.SQRT2, d = (x - y) / Math.SQRT2 + 2.4 * Math.sin((x + y - M) / Math.SQRT2 * .17);
      if (Math.abs(d) < 2.1 && t >= 5 && Math.abs(t - 25 * K) >= 4 && !(K > 1 && Math.abs(t - 48 * (K - .5)) < 4)) s.terr[idx(x, y)] = 2;
    } } else for (let y = 0; y < N / 2; y++) for (let x = 0; x < N; x++) {
      const t = M / 2 - y; if (Math.abs(x - M / 2 + 1.6 * Math.sin(t * .21)) < 1.9 && t > 5 + 2 * K && Math.abs(t - N * .28) >= 3.5 && !(K > 1 && Math.abs(t - N * .42) < 3.5)) put(s.terr, x, y, 2);
    }
    // peisajul schimbă și harta: deșertul are creste de stâncă în loc de o parte din apă, coasta are marea la margini
    if (s.land === 'desert') for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = idx(x, y); if (s.terr[i] === 2 && Math.sin(Math.hypot(x - M / 2, y - M / 2) * .3) > -.25) s.terr[i] = 1; }
    if (s.land === 'coasta') { const w = (a, k) => 1 + .16 * Math.sin(a * 5 + k) + .1 * Math.sin(a * 11 - k), k = rnd() * 6; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (!four) { if (Math.hypot(x, y) < 13.5 * K * w(Math.atan2(y, x), k)) put(s.terr, x, y, 2); } else if (y < Math.min(N * .1, 7) * w(x / 9, k) * Math.sqrt(Math.max(0, 1 - ((x - M / 2) / (N * .24)) ** 2))) put(s.terr, x, y, 2);
    } }
    // câmpurile de minereu: acasă, rezervă, apoi cele disputate; hărțile mari primesc mai multe
    const fields = [[19, flip(11.5), 3], [7, flip(19), 2.4]]; if (four) { fields.push([N / 2 - 7, flip(N / 2 - 7), 2.2]); if (K >= 1) fields.push([N / 2 - 6.5, flip(9), 2]); }
    else fields.push([31 * K, 48 * K, 2.6], [12 * K, 18 * K, 3], [28 * K, 35 * K, 2]);
    const mine = (x, y) => four ? x < N / 2 - 4 && y > N / 2 + 3 : y - x > 7, far = (x, y, r, list) => list.every(([a, b, q]) => Math.hypot(a - x, b - y) > r + q);
    const roam = (r, gap) => { for (let i = 0; i < 40; i++) { const x = 3 + rnd() * (N - 6), y = 3 + rnd() * (N - 6); if (mine(x, y) && Math.hypot(x - 11, y - N + 12) > 12 && far(x, y, r + gap, fields)) return [x, y, r]; } return null; };
    for (let i = Math.round((K * K - 1) * (four ? 1.6 : 3)); i > 0; i--) { const f = roam(2 + rnd(), 7); if (f) fields.push(f); }
    // pâlcuri de brazi
    for (const [x, y, r] of [[22, 58, 2], [24, 45, 2.6], [5, 38, 2.2], [15, 34, 2.4], [27, 52, 1.5], [37, 58, 2], [9, 25, 1.8], [44, 60, 1.6], [3, 14, 1.7], [30, 40, 1.4]]) if (!four && s.land !== 'oras') blob(s.terr, x * K + rnd() * 2 - 1, y * K + rnd() * 2 - 1, r * Math.min(1, K), 1);
    for (let i = Math.round((four ? 5 * K * K : (K * K - 1) * 9) + (s.land === 'padure' ? 7 * K * K : 0)); i > 0 && s.land !== 'oras'; i--) { const f = roam(1.2 + rnd() * 1.5, .5); if (f) blob(s.terr, f[0], f[1], f[2], 1); }
    // trenul deraiat: un dreptunghi oblic pe lângă drum
    if (K >= 1 && s.land !== 'oras') for (const [x, y] of turns(...(four ? [Math.round(.41 * N), Math.round(flip(.27 * N))] : [Math.round(21 * K), Math.round(27 * K)]))) { s.wrecks.push([x + .5, y + .5]); for (let i = -4; i <= 4; i += .4) for (let j = -.9; j <= .9; j += .45) { const X = Math.round(x + i * .8 - j * .6), Y = Math.round(y + i * .6 + j * .8); if (inMap(X, Y)) s.terr[idx(X, Y)] = 3; } }
    for (const [cx, cy, r] of fields) for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) {
      const d = Math.hypot(x, y); if (d > r + rnd() * .9) continue;
      const X = Math.round(cx + x), Y = Math.round(cy + y);
      if (!inMap(X, Y) || s.terr[idx(X, Y)]) continue;
      const v = Math.round(420 - d * 55 + rnd() * 60); put(s.salt, X, Y, v); put(s.saltMax, X, Y, v);
    }
    if (s.land === 'oras') this.makeCity(turns, put);
    // zona de start rămâne liberă
    for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) { put(s.terr, 11 + x, N - 12 + y, 0); if (Math.hypot(x, y) < 5) { put(s.salt, 11 + x, N - 12 + y, 0); put(s.saltMax, 11 + x, N - 12 + y, 0); } }
    // drumurile: doar desen, dar tot ele devin trecere dacă o bază ar rămâne închisă
    const S = [12, N - 12], road = (...p) => { const T = p.map(([x, y]) => turns(x, y)); for (let k = 0; k < T[0].length; k++) s.roads.push(T.map(t => t[k])); };
    if (four) { road(S, [.24 * N, flip(.3 * N)], [.38 * N, flip(.36 * N)], [M / 2, M / 2]); road(S, [9, flip(.36 * N)], [11, M / 2]); road(S, [.3 * N, flip(12)], [M / 2, flip(11)]); }
    else { road(S, [19 * K, 47 * K], [27 * K, 43 * K], [M / 2, M / 2]); road(S, [10 * K, 40 * K], [13 * K, 30 * K], [15 * K, 15 * K]); road(S, [22 * K, 53 * K], [33 * K, 50 * K], [49 * K, 49 * K]); }
    const open = () => { const seen = new Uint8Array(N * N), st = [idx(11, N - 12)]; seen[st[0]] = 1; while (st.length) { const c = st.pop(), x = c % N, y = c / N | 0; for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (inMap(x + i, y + j)) { const k = idx(x + i, y + j); if (!seen[k] && !s.terr[k]) { seen[k] = 1; st.push(k); } } } return s.start.every(([x, y]) => seen[idx(x, y)]); };
    if (!open()) for (const r of s.roads) for (let i = 1; i < r.length; i++) for (let t = 0; t <= 1; t += .01) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) { const X = Math.round(r[i - 1][0] + (r[i][0] - r[i - 1][0]) * t) + k, Y = Math.round(r[i - 1][1] + (r[i][1] - r[i - 1][1]) * t) + j; if (inMap(X, Y)) s.terr[idx(X, Y)] = 0; }
  }

  // orașul: străzi late de 2 celule din 10 în 10, simetrice față de centru; între ele curți cu clădiri de 2 × 2
  makeCity(turns, put) {
    const s = this.s, rnd = () => this.rnd(), c = N / 2, st = v => ((v - c + 1) % 10 + 10) % 10 < 2, bridge = v => { const k = Math.floor((v - c + 1) / 10); return st(v) && k % 2 === 0; }, done = new Set(); s.city = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (s.terr[idx(x, y)] === 2 && (bridge(x) || bridge(y))) s.terr[idx(x, y)] = 0;
    const ok = (x, y, w) => { for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const X = x + i, Y = y + j; if (!inMap(X, Y) || s.terr[idx(X, Y)] || s.salt[idx(X, Y)] || st(X) || st(Y)) return false; } return s.start.every(([a, b]) => Math.max(Math.abs(x + w / 2 - a), Math.abs(y + w / 2 - b)) > 8.5); };
    const place = (x, y, w, k) => { turns(x + (w - 1) / 2, y + (w - 1) / 2).forEach(([X, Y], q) => { const a = Math.round(X - (w - 1) / 2), b = Math.round(Y - (w - 1) / 2); for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) if (inMap(a + i, b + j)) s.terr[idx(a + i, b + j)] = 3; s.city.push([X + .5, Y + .5, k[(q + (x + y >> 1)) % k.length] + '']); }); };
    const lot0 = ((c + 1) % 10), n = v => 'blo' + (v * 6 | 0);
    for (let Y = lot0 - 10; Y < N; Y += 10) for (let X = lot0 - 10; X < N; X += 10) { // un cvartal are 8 × 8 celule
      const key = turns(X + 3.5, Y + 3.5).map(p => p.map(Math.round).join()).sort()[0]; if (done.has(key)) continue; done.add(key); const kind = rnd();
      if (kind < .14) { if (ok(X + 3, Y + 3, 2)) place(X + 3, Y + 3, 2, ['fan0']); for (let i = 0; i < 9; i++) { const x = X + (rnd() * 8 | 0), y = Y + (rnd() * 8 | 0); if (ok(x, y, 1) && Math.max(Math.abs(x - X - 3.5), Math.abs(y - Y - 3.5)) > 1.6) put(s.terr, x, y, 1); } continue; } // parc
      const homes = kind < .42; for (const [i, j] of [[1, 0], [3, 0], [5, 0], [1, 5], [3, 5], [5, 5]]) { const x = X + i, y = Y + j + (j ? 1 : 0), v = rnd(); if (v < .12 || !ok(x, y, 2)) continue; place(x, y, 2, v < .34 ? homes ? ['car0', 'car1'] : ['blr' + (rnd() * 4 | 0)] : v > .97 ? ['tur0'] : homes ? ['cas' + (rnd() * 4 | 0)] : [n(rnd()), n(rnd())]); }
      for (let i = 0; i < 4; i++) { const x = X + 1 + (rnd() * 6 | 0), y = Y + 3 + (rnd() * 2 | 0); if (rnd() < .6 && ok(x, y, 1)) place(x, y, 1, ['mas' + (rnd() * 6 | 0), 'mas' + (rnd() * 6 | 0)]); }
    }
  }

  // ---------- entități ----------
  add(e) { e.id = this.s.nextId++; this.s.ents.push(e); this.byId.set(e.id, e); return e; }
  lvl(e) { return (e.b ? e.lv : this.s.p[e.o].lv[e.type]) || 1; }
  d(e) { const l = this.lvl(e), b = eff(e.type, l), f = e.hp / b.hp; return f > .6 ? b : eff(e.type, l, condOf(f)); } // cifrele unei entități la nivelul și în starea ei
  cond(e) { return condOf(e.hp / eff(e.type, this.lvl(e)).hp); }
  amps() { for (const p of this.s.p) p.gen = p.use = 0; for (const e of this.s.ents) if (e.b) { const w = this.d(e).power, p = this.s.p[e.o]; if (w > 0) p.gen += Math.round(w); else p.use -= w; } } // curentul, după starea centralelor
  toMid(o) { const [x, y] = this.s.start[o]; return Math.atan2(N / 2 - y, N / 2 - x); }
  addUnit(type, o, x, y) {
    const d = eff(type, this.s.p[o].lv[type]), a = this.toMid(o), u = this.add({ type, o, x, y, a, ta: a, hp: d.hp, cd: 0, ord: 'idle', gx: x, gy: y, tgt: 0, path: [], stuck: 0, lx: x, ly: y });
    if (d.air) u.z = 0; if (d.ammo) u.ammo = d.ammo; if (d.cargo) u.cargo = d.cargo;
    if (type === 'culegator') { u.ord = 'harvest'; u.load = 0; u.hs = 'seek'; u.hc = -1; }
    return u;
  }
  addBuilding(type, o, cx, cy) {
    const w = BUILDINGS[type].w;
    return this.add({ b: 1, type, o, cx, cy, x: cx + w / 2, y: cy + w / 2, hp: BUILDINGS[type].hp, ta: this.toMid(o), cd: 0, tgt: 0, born: this.s.tick });
  }
  afterBuildings() {
    this.bld.fill(0);
    for (let i = 0; i < N * N; i++) this.blk[i] = this.s.terr[i] ? 1 : 0;
    this.amps();
    for (const e of this.s.ents) if (e.b) {
      const d = this.d(e);
      for (let y = 0; y < d.w; y++) for (let x = 0; x < d.w; x++) { this.blk[idx(e.cx + x, e.cy + y)] = 1; this.bld[idx(e.cx + x, e.cy + y)] = e.id; }
    }
  }
  list(o, type) { return this.s.ents.filter(e => e.o === o && e.type === type); }
  has(o, type) { return this.s.ents.some(e => e.o === o && e.type === type); }
  missing(o, type) { const d = BUILDINGS[type] || UNITS[type]; return (d.needs ? ['far', ...d.needs] : [d.at, d.tech]).find(t => t && !this.has(o, t)); }
  lowPower(o) { return this.s.p[o].use > this.s.p[o].gen; }
  free(x, y) { x = Math.floor(x); y = Math.floor(y); return inMap(x, y) && !this.blk[idx(x, y)]; }
  dist(a, b) { // de la unitatea a la marginea lui b
    if (!b.b) return Math.hypot(a.x - b.x, a.y - b.y);
    const h = BUILDINGS[b.type].w / 2; return Math.hypot(Math.max(0, Math.abs(a.x - b.x) - h), Math.max(0, Math.abs(a.y - b.y) - h));
  }
  sees(o, e) {
    if (e.o === o) return true;
    if (!e.b) return !(UNITS[e.type].stealth && !e.spot) && !!this.vis[o][idx(Math.floor(e.x), Math.floor(e.y))];
    const w = BUILDINGS[e.type].w;
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) if (this.vis[o][idx(e.cx + x, e.cy + y)]) return true;
    return false;
  }

  canPlace(o, type, cx, cy) {
    const w = BUILDINGS[type].w; let near = false;
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      const X = cx + x, Y = cy + y; if (!inMap(X, Y) || this.blk[idx(X, Y)] || this.s.salt[idx(X, Y)] > 0 || !this.s.p[o].seen[idx(X, Y)]) return false;
    }
    for (const e of this.s.ents) {
      if (e.b) { if (e.o !== o) continue; const v = BUILDINGS[e.type].w, gx = Math.max(cx - e.cx - v, e.cx - cx - w), gy = Math.max(cy - e.cy - v, e.cy - cy - w); if (Math.max(gx, gy) <= 4) near = true; }
      else if (!UNITS[e.type].air && e.x > cx - .3 && e.y > cy - .3 && e.x < cx + w + .3 && e.y < cy + w + .3 && e.o !== o) return false;
    }
    return near;
  }

  // ---------- comenzi ----------
  cmd(o, c) {
    const s = this.s, p = s.p[o]; if (s.over >= 0) return false;
    const mine = (c.ids || []).map(i => this.byId.get(i)).filter(e => e && e.o === o && !e.b);
    switch (c.t) {
      case 'move': case 'amove': this.march(mine, c); return true;
      case 'attack': { const t = this.byId.get(c.target); if (!t || t.o === o) return false;
        for (const u of mine) { if (c.q && this.queued(u, { t: 'attack', target: t.id })) continue; this.fresh(u); const g = this.d(u).gun;
          if (g && canHit(g, t)) { u.ord = 'attack'; u.tgt = t.id; u.path = []; u.rp = 0; } else if (def(u).heal || g) { u.ord = 'amove'; u.gx = t.x; u.gy = t.y; this.go(u, t.x, t.y); } } return true; }
      case 'patrol': { // rond între locul de plecare și punctele date; `add` mai pune un punct
        const L = mine.filter(u => u.type !== 'culegator'), S = this.slots(c.x, c.y, L.length, L.every(u => def(u).air));
        L.forEach((u, i) => { if (c.add && u.pat) { if (u.pat.length < 8) u.pat.push(S[i]); return; } const p0 = [u.x, u.y]; this.fresh(u); u.pat = [p0, S[i]]; u.pi = 1; u.ord = def(u).gun || def(u).heal ? 'amove' : 'move'; u.tgt = 0; [u.gx, u.gy] = S[i]; this.go(u, u.gx, u.gy); }); return L.length > 0; }
      case 'guard': { const w = this.byId.get(c.target); if (!w || w.o !== o) return false; for (const u of mine) if (u !== w && u.type !== 'culegator') { this.fresh(u); u.ward = w.id; u.tgt = 0; u.path = []; u.ord = def(u).plane ? 'amove' : 'idle'; u.gx = w.x; u.gy = w.y; } return true; }
      case 'retreat': this.retreat(mine); return true;
      case 'scatter': { let X = 0, Y = 0; for (const u of mine) { X += u.x / mine.length; Y += u.y / mine.length; }
        for (const u of mine) if (!def(u).plane && u.type !== 'culegator') { this.fresh(u); const a = mine.length > 1 ? Math.atan2(u.y - Y, u.x - X) + this.rnd() - .5 : this.rnd() * 6.283, r = 2 + this.rnd() * 1.8, [x, y] = this.nearFree(this.in(u.x + Math.cos(a) * r), this.in(u.y + Math.sin(a) * r), u.x, u.y); u.ord = 'move'; u.tgt = 0; u.gx = x; u.gy = y; this.go(u, x, y); } return true; }
      case 'tact': for (const u of mine) { if (c.st !== undefined) { u.st = c.st; if (c.st > 1 && u.ord !== 'attack') u.tgt = 0; } if (c.fm !== undefined) u.fm = c.fm; if (c.rt !== undefined) u.rt = c.rt ? 1 : 0; } return true;
      case 'lvl': { const e = this.byId.get(c.id); if (!e || !e.b || e.o !== o) return false; if (e.up) { p.salt += Math.round(e.up.paid); e.up = undefined; return true; } if (this.upMissing(o, e)) return false; e.up = { prog: 0, paid: 0 }; return true; }
      case 'research': { const l = qOf(c.type), q = p.up[l]; if (q && q.type === c.type) { p.salt += Math.round(q.paid); p.up[l] = null; return true; } if (q || this.researchMissing(o, c.type)) return false; p.up[l] = { type: c.type, prog: 0, paid: 0 }; return true; }
      case 'scan': { const R = this.scanner(o); if (!R || s.tick < (p.scanAt || 0)) return false; p.scanAt = s.tick + this.d(R).cool * TPS; s.scans.push({ o, x: this.in(c.x), y: this.in(c.y), r: this.d(R).scan || 7, t: s.tick + 10 * TPS }); this.vision(); return true; }
      case 'harvest': for (const u of mine) if (u.type === 'culegator') { this.fresh(u); u.ord = 'harvest'; u.hs = 'seek'; u.hc = -1; if (c.x !== undefined) { u.hx = c.x; u.hy = c.y; } } return true;
      case 'dock': for (const u of mine) if (u.type === 'culegator') { u.ord = 'harvest'; u.hs = 'return'; u.path = []; u.rp = 0; } return true;
      case 'det': { // detașament: n de la 1 la 9; fără unități se desființează
        if (!(c.n >= 1 && c.n <= 9)) return false; if (c.name !== undefined && p.det[c.n]) { p.det[c.n].name = String(c.name).slice(0, 24) || p.det[c.n].name; return true; }
        if (!c.add) for (const e of s.ents) if (e.o === o && e.det === c.n) e.det = 0; for (const u of mine) u.det = c.n;
        if (mine.length) p.det[c.n] = p.det[c.n] || { name: `Detașamentul ${c.n}` }; else delete p.det[c.n]; return true;
      }
      case 'stop': for (const u of mine) if (this.fresh(u), def(u).plane) { u.ord = 'idle'; u.tgt = 0; } else { u.ord = 'idle'; u.path = []; u.tgt = 0; u.gx = u.x; u.gy = u.y; } return true;
      case 'queue': {
        const isB = !!BUILDINGS[c.type], q = p.q[qOf(c.type)];
        if (p.ban?.includes(c.type) || this.missing(o, c.type) || (isB ? q.items.length : q.items.length >= 12) || (UNITS[c.type]?.plane && this.pads(o) <= q.items.filter(t => UNITS[t].plane).length)) return false;
        q.items.push(c.type); return true;
      }
      case 'cancel': {
        const q = p.q[qOf(c.type)], i = q.items.lastIndexOf(c.type); if (i < 0) return false;
        if (i === 0) { p.salt += Math.round(q.paid); q.paid = q.prog = 0; q.ready = false; } q.items.splice(i, 1); return true;
      }
      case 'place': {
        const q = p.q.bld, type = q.items[0]; if (!q.ready || type !== c.type || !this.canPlace(o, type, c.x, c.y) || !this.has(o, 'far')) return false;
        const e = this.addBuilding(type, o, c.x, c.y); q.items.shift(); q.ready = false; q.prog = q.paid = 0; p.stats.made++;
        this.afterBuildings(); this.evict(e); if (type === 'salina') this.spawn(o, 'culegator', e);
        this.ev('place', e); return true;
      }
      case 'repair': { const e = this.byId.get(c.id); if (!e || !e.b || e.o !== o) return false; e.rep = !e.rep && e.hp < this.d(e).hp; return true; }
      case 'sell': { const e = this.byId.get(c.id); if (!e || !e.b || e.o !== o || e.type === 'far') return false;
        p.salt += Math.round(BUILDINGS[e.type].cost * .5 * e.hp / this.d(e).hp) + Math.round(e.up?.paid || 0); this.ev('sell', e); this.remove(e); return true; }
      case 'rally': { const e = this.byId.get(c.id); if (!e || e.o !== o || !e.b) return false; e.rx = c.x; e.ry = c.y; return true; }
    }
    return false;
  }
  in(v) { return Math.max(.5, Math.min(N - .5, v)); }
  fresh(u) { u.pat = u.ward = u.oq = u.back = u.fa = undefined; u.pace = u.lo = 0; } // un ordin nou le șterge pe cele vechi
  queued(u, q) { if (u.ord === 'idle' && !u.oq?.length) return false; (u.oq = u.oq || []).push(q); if (u.oq.length > 12) u.oq.shift(); return true; } // Shift: ordinul așteaptă la rând
  march(mine, c) { // un detașament sau o formație merge la pasul celui mai lent
    const fm = mine.length > 2 && mine.every(u => u.fm === mine[0].fm && !def(u).plane) ? mine[0].fm || 0 : 0, det = mine.length > 1 && mine[0].det, pace = fm || (det && mine.every(u => u.det === det)) ? Math.min(...mine.filter(u => !def(u).plane).map(u => this.d(u).speed)) : 0;
    const give = (u, x, y, fa) => { if (c.q && this.queued(u, { t: c.t, x, y, pace, fa })) return; this.fresh(u); u.pace = pace; u.fa = fa; u.ord = c.t === 'amove' && (def(u).gun || def(u).heal) ? 'amove' : 'move'; u.tgt = 0; u.gx = x; u.gy = y; this.go(u, x, y); };
    if (fm) { for (const [u, x, y, fa] of this.formation(mine, c.x, c.y, fm)) give(u, x, y, fa); return; }
    const near = (a, b) => Math.hypot(a.x - c.x, a.y - c.y) - Math.hypot(b.x - c.x, b.y - c.y), ground = mine.filter(u => !def(u).air).sort(near), air = mine.filter(u => def(u).air).sort(near), S = [...this.slots(c.x, c.y, ground.length), ...this.slots(c.x, c.y, air.length, 1)];
    [...ground, ...air].forEach((u, i) => give(u, S[i][0], S[i][1]));
  }
  formation(mine, x, y, fm) { // 1 linie, 2 pană, 3 cerc: cei rezistenți în față, sprijinul în spate
    let X = 0, Y = 0; for (const u of mine) { X += u.x / mine.length; Y += u.y / mine.length; } const a = Math.hypot(x - X, y - Y) > .5 ? Math.atan2(y - Y, x - X) : mine[0].a, ca = Math.cos(a), sa = Math.sin(a), side = u => -(u.x - X) * sa + (u.y - Y) * ca;
    const role = u => def(u).heal || !def(u).gun || u.type === 'mortar' ? 2 : def(u).armor === 'heavy' || u.type === 'asalt' || u.type === 'transportor' ? 0 : 1, L = [...mine].sort((p, q) => role(p) - role(q) || p.id - q.id), n = L.length, S = mine.some(u => def(u).armor !== 'inf') ? 1.3 : .85, out = [];
    const put = (u, f, s, fa = a) => { let px = this.in(x + ca * f - sa * s), py = this.in(y + sa * f + ca * s); if (!def(u).air && !this.free(px, py)) [px, py] = this.nearFree(px, py, x, y); out.push([u, px, py, fa]); };
    if (fm === 1) { const W = Math.ceil(Math.sqrt(n * 2.6)); for (let k = 0; k * W < n; k++) L.slice(k * W, k * W + W).sort((p, q) => side(p) - side(q)).forEach((u, i, row) => put(u, -k * S, (i - (row.length - 1) / 2) * S)); }
    else if (fm === 2) L.forEach((u, i) => { const m = i % 11, k = Math.ceil(m / 2); put(u, -k * S * .8 - (i / 11 | 0) * S * 1.5, (m % 2 ? 1 : -1) * k * S * .85); });
    else { const inn = n > 5 ? L.filter(u => role(u) === 2) : [], ring = L.filter(u => !inn.includes(u)), rr = Math.max(.9, ring.length * S / 6.283); ring.forEach((u, i) => { const q = i / ring.length * 6.283; put(u, Math.cos(q) * rr, Math.sin(q) * rr, wrap(a + q)); }); inn.forEach((u, i) => { const q = i / inn.length * 6.283, r = inn.length > 1 ? rr * .45 : 0; put(u, Math.cos(q) * r, Math.sin(q) * r); }); }
    return out;
  }
  retreat(mine, auto) { // la cea mai apropiată clădire care repară; retragerea automată se întoarce singură după reparație
    for (const u of mine) {
      if (def(u).plane) { this.fresh(u); u.ord = 'idle'; u.tgt = 0; continue; } const at = def(u).at, har = u.type === 'culegator'; let b = null, bd = 1e9; for (const e of this.s.ents) if (e.b && e.o === u.o && (e.type === at || e.type === 'far')) { const r = this.dist(u, e) + (e.type === 'far' ? 500 : 0); if (r < bd) { bd = r; b = e; } } if (!b) continue;
      const w = BUILDINGS[b.type].w, S = def(u).air ? [b.x + (this.rnd() - .5) * 3, b.y + 1] : this.slots(b.x, b.y + w / 2 + 1, 9)[this.rnd() * 9 | 0], back = { x: u.x, y: u.y, ret: auto ? 1 : 0, har: har ? 1 : 0 }; this.fresh(u); u.back = back; u.ord = 'move'; u.tgt = 0; [u.gx, u.gy] = S; this.go(u, S[0], S[1]);
    }
  }
  arrive(u) { // a ajuns: următorul punct din rond, altfel stă
    if (u.pat) { u.pi = (u.pi + 1) % u.pat.length; [u.gx, u.gy] = u.pat[u.pi]; this.go(u, u.gx, u.gy); return; }
    u.ord = 'idle'; u.gx = u.x; u.gy = u.y;
  }
  between(u) { // ce urmează când unitatea nu mai are ordin; true dacă a primit unul
    const b = u.back; if (b && u.hp >= this.d(u).hp) { u.back = undefined; if (b.har) { u.ord = 'harvest'; u.hs = 'seek'; return true; } if (b.ret) { u.ord = 'amove'; u.gx = b.x; u.gy = b.y; this.go(u, b.x, b.y); return true; } }
    while (u.oq?.length) { const q = u.oq.shift(), rest = u.oq; if (q.t === 'attack') { if (!this.byId.has(q.target)) continue; this.cmd(u.o, { t: 'attack', ids: [u.id], target: q.target }); } else { this.fresh(u); u.pace = q.pace; u.fa = q.fa; u.ord = q.t === 'amove' && (def(u).gun || def(u).heal) ? 'amove' : 'move'; u.tgt = 0; u.gx = q.x; u.gy = q.y; this.go(u, q.x, q.y); } u.oq = rest.length ? rest : undefined; return true; }
    return false;
  }
  scanner(o) { return this.lowPower(o) ? null : this.list(o, 'radar').sort((a, b) => this.lvl(b) - this.lvl(a))[0]; }
  // de ce nu se poate îmbunătăți: text scurt pentru interfață, sau gol
  upMissing(o, e) { const l = (e.lv || 1) + 1; return l > MAXLV ? 'nivel maxim' : l === 3 && e.type !== 'far' && !this.list(o, 'far').some(f => (f.lv || 1) > 1) ? 'cere Comandament nivel 2' : ''; }
  researchMissing(o, type) { const l = (this.s.p[o].lv[type] || 1) + 1, at = UNITS[type].at, b = this.list(o, at); return l > MAXLV ? 'nivel maxim' : !b.length ? `cere ${BUILDINGS[at].name}` : !b.some(e => (e.lv || 1) >= l) ? `cere ${BUILDINGS[at].name} nivel ${l}` : ''; }
  ev(k, e, x) { this.events.push({ k, id: e.id, o: e.o, type: e.type, x: e.x, y: e.y, ...x }); }

  slots(x, y, n, air) { // celule libere în spirală în jurul țintei, ca unitățile să nu se bată pe un punct
    const out = [], cx = Math.floor(x), cy = Math.floor(y);
    const ok = air ? inMap : (i, j) => this.free(i, j); if (n === 1 && ok(cx, cy)) return [[x, y]];
    for (let r = 0; r < 14 && out.length < n; r++) {
      const ring = [];
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.max(Math.abs(i), Math.abs(j)) === r && ok(cx + i, cy + j)) ring.push([cx + i + .5, cy + j + .5]);
      ring.sort((a, b) => Math.hypot(a[0] - x, a[1] - y) - Math.hypot(b[0] - x, b[1] - y)); out.push(...ring);
    }
    while (out.length < n) out.push([x, y]);
    return out;
  }
  nearFree(x, y, fx, fy) { // celula liberă cea mai apropiată de (x,y), preferând partea dinspre (fx,fy)
    if (this.free(x, y)) return [x, y];
    const cx = Math.floor(x), cy = Math.floor(y); let best = null, bs = 1e9;
    for (let r = 1; r < 14; r++) {
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.max(Math.abs(i), Math.abs(j)) === r && this.free(cx + i, cy + j)) {
        const X = cx + i + .5, Y = cy + j + .5, sc = Math.hypot(X - x, Y - y) * 2 + Math.hypot(X - fx, Y - fy) * .5; if (sc < bs) { bs = sc; best = [X, Y]; } }
      if (best) return best;
    }
    return [fx, fy];
  }
  evict(b) { for (const u of this.s.ents) if (!u.b && !UNITS[u.type].air && this.bld[idx(Math.floor(u.x), Math.floor(u.y))] === b.id) { [u.x, u.y] = this.nearFree(u.x, u.y, u.x, u.y); if (u.path.length) this.go(u, u.gx, u.gy); } }
  // locurile de pe aerodrom, în ordinea desenului: două rânduri de câte două
  pad(b, i) { const x = i % 2 ? .72 : -.72, y = i < 2 ? .05 : .92, c = Math.cos(.38), s = Math.sin(.38); return [b.x + c * x + s * y, b.y - s * x + c * y]; }
  pads(o) { return this.list(o, 'aerodrom').length * BUILDINGS.aerodrom.pads - this.s.ents.filter(e => e.o === o && !e.b && UNITS[e.type].plane).length; }
  base(u) { // aerodromul avionului; dacă a fost distrus, cel mai apropiat cu loc liber
    const h = this.byId.get(u.home); if (h) return h; let best = null, bd = 1e9;
    for (const b of this.list(u.o, 'aerodrom')) { const used = this.s.ents.filter(e => e.home === b.id && e !== u).map(e => e.pad), i = [0, 1, 2, 3].find(k => !used.includes(k)), d = Math.hypot(b.x - u.x, b.y - u.y); if (i !== undefined && d < bd) { bd = d; best = b; u.pad = i; } }
    u.home = best ? best.id : 0; if (!best) u.gnd = 0; return best;
  }
  spawn(o, type, b) {
    if (UNITS[type].plane) { const u = this.addUnit(type, o, b.x, b.y), h = this.base(u); u.gnd = 1; u.a = -.38; [u.x, u.y] = this.pad(h || b, u.pad || 0); this.s.p[o].stats.made++; this.ev('spawn', u); return u; }
    const w = BUILDINGS[b.type].w, tx = b.rx ?? b.x, ty = b.ry ?? b.y + w, [x, y] = this.nearFree(b.x, b.y + w / 2 + .3, tx, ty);
    const u = this.addUnit(type, o, x, y); this.s.p[o].stats.made++;
    if (b.rx !== undefined) { if (type === 'culegator') { u.hx = b.rx; u.hy = b.ry; } else { const [sx, sy] = this.slots(b.rx, b.ry, 6)[Math.floor(this.rnd() * 6)]; u.gx = sx; u.gy = sy; u.ord = 'amove'; this.go(u, sx, sy); } }
    this.ev('spawn', u); return u;
  }

  // ---------- găsirea drumului: A* pe 8 direcții + netezire ----------
  go(u, x, y) { u.path = def(u).air ? [[x, y]] : this.findPath(u.x, u.y, x, y); u.stuck = 0; u.lx = u.x; u.ly = u.y; }
  findPath(sx, sy, tx, ty) {
    [tx, ty] = this.nearFree(tx, ty, sx, sy);
    if (this.clear(sx, sy, tx, ty)) return [[tx, ty]];
    const st = ++this.stamp, { gCost: G, from: F, mark: M, heap: H, hk: K, blk } = this;
    const gx = Math.floor(tx), gy = Math.floor(ty), S0 = idx(Math.floor(sx), Math.floor(sy)), T = idx(gx, gy);
    const h = i => { const dx = Math.abs(i % N - gx), dy = Math.abs((i / N | 0) - gy); return Math.max(dx, dy) + .414 * Math.min(dx, dy); };
    let n = 0; const push = (i, k) => { let c = n++; while (c > 0) { const p = c - 1 >> 1; if (K[p] <= k) break; H[c] = H[p]; K[c] = K[p]; c = p; } H[c] = i; K[c] = k; };
    const pop = () => { const r = H[0], li = H[--n], lk = K[n]; let c = 0; for (;;) { let m = 2 * c + 1; if (m >= n) break; if (m + 1 < n && K[m + 1] < K[m]) m++; if (K[m] >= lk) break; H[c] = H[m]; K[c] = K[m]; c = m; } H[c] = li; K[c] = lk; return r; };
    G[S0] = 0; F[S0] = -1; M[S0] = st; push(S0, h(S0));
    const done = this.done || (this.done = new Int32Array(N * N)); let best = S0, bh = h(S0);
    while (n) {
      const c = pop(); if (done[c] === st) continue; done[c] = st; if (c === T) { best = c; break; }
      const hc = h(c); if (hc < bh) { bh = hc; best = c; }
      const cx = c % N, cy = c / N | 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (i || j) {
        const X = cx + i, Y = cy + j; if (!inMap(X, Y)) continue; const k = idx(X, Y); if (blk[k] || done[k] === st) continue;
        if (i && j && (blk[idx(cx + i, cy)] || blk[idx(cx, cy + j)])) continue;
        const g = G[c] + (i && j ? 1.414 : 1); if (M[k] !== st || g < G[k]) { M[k] = st; G[k] = g; F[k] = c; push(k, g + h(k)); }
      }
    }
    const pts = []; for (let c = best; c !== -1; c = F[c]) pts.push([c % N + .5, (c / N | 0) + .5]); pts.reverse();
    if (best === T) pts[pts.length - 1] = [tx, ty];
    const out = []; let cur = [sx, sy], i = 0; // păstrăm doar colțurile necesare
    while (i < pts.length) { let j = Math.min(pts.length - 1, i + 24); while (j > i && !this.clear(cur[0], cur[1], pts[j][0], pts[j][1])) j--; out.push(pts[j]); cur = pts[j]; i = j + 1; }
    return out;
  }
  clear(x0, y0, x1, y1) {
    const d = Math.hypot(x1 - x0, y1 - y0); if (d < .01) return true;
    const ux = (x1 - x0) / d, uy = (y1 - y0) / d, w = .36;
    for (let t = 0; t <= d; t += .25) { const x = x0 + ux * t, y = y0 + uy * t; if (!this.free(x, y) || (t > .5 && t < d - .3 && (!this.free(x - uy * w, y + ux * w) || !this.free(x + uy * w, y - ux * w)))) return false; }
    return true;
  }

  // ---------- pasul de simulare ----------
  step() {
    const s = this.s; if (s.over >= 0) return; s.tick++;
    for (const o of this.all) if (!s.p[o].out) { this.produce(o); this.improve(o); }
    this.grid();
    for (const e of [...s.ents]) { if (e.hp <= 0) continue; if (e.cd > 0) e.cd--; e.b ? this.stepBuilding(e) : this.stepUnit(e); }
    this.separate(); this.stepShots();
    if (s.tick % 5 === 0) this.vision();
    if (s.tick % 100 === 0) for (let i = 0; i < N * N; i++) if (s.salt[i] < s.saltMax[i]) s.salt[i] += 1; // sarea recristalizează încet
    for (const o of s.bots) if ((s.tick + o * 3) % 10 === 0 && !s.p[o].out) think(this, o);
    if (s.tick % 10 === 0) { this.referee(); this.amps(); this.burn(); }
  }
  burn() { // focul lăsat de obuzele incendiare; `jams`: radarele mobile care bruiază
    this.jams = this.s.ents.filter(e => e.type === 'radmob' && this.d(e).jam); for (const e of [...this.s.ents]) if (e.fire) { if (this.s.tick > e.fire.t || e.hp <= 0) { e.fire = undefined; continue; } this.harm(e, e.fire.d * .5, { id: 0, o: e.fire.o }, 'fire'); }
  }
  referee() { if (this.s.m) return runMission(this); // cine nu mai are clădiri iese din joc, cu tot ce i-a rămas
    const s = this.s; for (const o of this.all) if (!s.p[o].out && !s.ents.some(e => e.b && e.o === o)) { s.p[o].out = 1; this.events.push({ k: 'out', o }); for (const e of s.ents.filter(e => e.o === o)) { this.ev('die', e, { z: e.z }); this.remove(e); } }
    const left = this.all.filter(o => !s.p[o].out), human = !s.bots.includes(0); if (left.length > 1 && !(human && s.p[0].out)) return;
    s.over = left.length ? left[0] : 0; this.events.push({ k: 'over', o: s.over });
  }

  improve(o) { // îmbunătățirile se plătesc treptat, ca producția
    const p = this.s.p[o], slow = this.lowPower(o) ? .5 : 1, pay = (q, cost, time) => { const f = Math.min(DT / time * slow, 1 - q.prog), c = cost * f; if (p.salt < c) { q.hold = 1; return false; } q.hold = 0; p.salt -= c; q.paid += c; q.prog += f; return q.prog >= 1 - 1e-6; };
    for (const l in p.up) { const q = p.up[l]; if (!q) continue; const v = (p.lv[q.type] || 1) + 1; if (this.researchMissing(o, q.type)) { q.hold = 1; continue; } if (!pay(q, upCost(q.type, v), upTime(q.type, v))) continue;
      const k = eff(q.type, v).hp / eff(q.type, v - 1).hp; p.lv[q.type] = v; p.up[l] = null; for (const e of this.list(o, q.type)) e.hp *= k; this.events.push({ k: 'level', o, type: q.type, lv: v }); }
    for (const e of this.s.ents) if (e.b && e.o === o && e.up) { const v = (e.lv || 1) + 1; if (!pay(e.up, upCost(e.type, v), upTime(e.type, v))) continue; e.hp *= eff(e.type, v).hp / this.d(e).hp; e.lv = v; e.up = undefined; this.afterBuildings(); this.ev('level', e, { lv: v, b: 1 }); }
  }
  produce(o) {
    const p = this.s.p[o];
    for (const k of ['bld', 'inf', 'veh', 'air']) {
      const q = p.q[k], type = q.items[0]; if (!type || q.ready) continue;
      const d = BUILDINGS[type] || UNITS[type];
      if (this.missing(o, type)) { q.hold = 'needs'; continue; }
      if (d.plane && this.pads(o) < 1) { q.hold = 'pads'; continue; }
      const n = k === 'bld' ? 1 : this.list(o, d.at).length, rate = DT / d.time * (1 + .5 * (n - 1)) * (this.lowPower(o) ? .5 : 1) * Math.max(...this.list(o, k === 'bld' ? 'far' : d.at).map(e => WORK[this.cond(e)])) * (1 + (k === 'bld' ? .2 : .25) * (Math.max(1, ...this.list(o, k === 'bld' ? 'far' : d.at).map(e => e.lv || 1)) - 1));
      const f = Math.min(rate, 1 - q.prog), c = d.cost * f; if (p.salt < c) { q.hold = 'salt'; continue; }
      q.hold = ''; p.salt -= c; q.paid += c; q.prog += f;
      if (q.prog >= 1 - 1e-6) {
        p.salt += q.paid - d.cost;
        if (k === 'bld') { q.ready = true; this.events.push({ k: 'ready', o, type }); }
        else { const bs = this.list(o, d.at), b = bs.find(e => e.prim) || bs[this.s.tick % bs.length]; q.items.shift(); q.prog = q.paid = 0; this.spawn(o, type, b); }
      }
    }
  }

  stepBuilding(e) {
    const d = this.d(e), p = this.s.p[e.o];
    if (e.rep) { if (e.hp >= d.hp) e.rep = false; else if (p.salt >= .4) { p.salt -= .4; e.hp = Math.min(d.hp, e.hp + 2); } }
    if (d.gun && !this.lowPower(e.o)) {
      let t = this.byId.get(e.tgt); if (!t || t.hp <= 0 || !this.sees(e.o, t) || this.dist(e, t) > d.gun.range) { t = null; if ((this.s.tick + e.id) % 6 === 0) t = this.acquire(e, d.gun.range); e.tgt = t ? t.id : 0; }
      if (t) this.aimFire(e, t, d.gun, 'ta', 5);
    }
  }

  acquire(u, r) {
    if (u.st === 3) return null; let best = null, bs = 1e9; const g = this.d(u).gun, min = g.min || 0, pf = def(u).pref || {};
    for (const e of this.s.ents) if (e.o !== u.o && e.hp > 0 && canHit(g, e)) {
      const d = this.dist(u, e); if (d > r || d < min || !this.sees(u.o, e)) continue;
      const sc = d + (e.b ? (e.type === 'turn' ? pf.turn ?? .5 : pf.bld ?? 5) : e.type === 'culegator' ? pf.culegator ?? 2 : def(e).armor === 'inf' ? pf.inf ?? 0 : def(e).air ? pf.air ?? 0 : 0) + (u.type === 'harponier' && !e.b && def(e).armor === 'inf' ? 3 : 0);
      if (sc < bs) { bs = sc; best = e; }
    }
    return best;
  }
  turn(e, k, to, rate) { const d = wrap(to - e[k]), m = rate * DT; e[k] = wrap(e[k] + Math.max(-m, Math.min(m, d))); return Math.abs(d) <= m + .02; }
  aimFire(e, t, g, k, rate) {
    const on = this.turn(e, k, Math.atan2(t.y - e.y, t.x - e.x), rate); if (on && e.cd <= 0) this.shoot(e, t, g, k);
  }
  shoot(e, t, g, k) {
    e.cd = Math.round(g.rof * TPS * (.95 + this.rnd() * .1) * (this.jams?.some(j => j.o !== e.o && Math.hypot(j.x - e.x, j.y - e.y) < 7) ? 1.33 : 1)); e.fireT = this.s.tick; this.ev('fire', e, { g: g.kind, a: e[k], tx: t.x, ty: t.y, z: e.z, tz: t.z, rk: g.rk });
    if (e.cargo > 0 && this.s.tick > (e.dropAt || 0)) this.deploy(e, t);
    if (g.kind === 'mg') { this.hit(t, g, e); if (g.splash) for (const v of [...this.s.ents]) if (v.o !== e.o && v !== t && !v.b && v.hp > 0 && Math.hypot(v.x - t.x, v.y - t.y) < g.splash) this.hit(v, g, e, .5); return; }
    const d = Math.max(.5, Math.hypot(t.x - e.x, t.y - e.y)), blind = g.kind === 'mortar' || g.kind === 'bomb', sp = blind ? .6 : 0;
    for (let i = 0; i < (g.salvo || 1); i++) this.s.shots.push({ g: g.kind, src: e.id, type: e.type, b: e.b, o: e.o, x: e.x, y: e.y, sx: e.x, sy: e.y, lv: this.lvl(e), sz: e.z || 0, tz: blind ? 0 : t.z || 0, rk: g.rk, tgt: blind ? 0 : t.id, tx: t.x + (this.rnd() - .5) * sp, ty: t.y + (this.rnd() - .5) * sp, t: -4 * i, T: g.kind === 'bomb' ? 14 : Math.max(2, Math.round(d / g.speed * TPS)) });
  }
  deploy(u, t) { // transportorul coboară câte doi soldați de asalt, apoi încă doi după 8 secunde
    const a = u.a + Math.PI; for (let i = 0; i < 2 && u.cargo > 0; i++) { const [x, y] = this.nearFree(u.x + Math.cos(a) * .8 - Math.sin(a) * (i - .5) * .6, u.y + Math.sin(a) * .8 + Math.cos(a) * (i - .5) * .6, u.x, u.y), v = this.addUnit('asalt', u.o, x, y); v.a = v.ta = u.a; if (u.wave) v.wave = 1; v.ord = 'amove'; v.gx = t.x; v.gy = t.y; this.go(v, t.x, t.y); u.cargo--; this.s.p[u.o].stats.made++; }
    u.dropAt = this.s.tick + 8 * TPS; this.ev('drop', u);
  }
  mend(u, d) { // atelierul: vindecă în jur și nu intră în fața trupelor
    const T = this.s.tick; if ((T + u.id) % 10 === 0) { let n = 0; for (const e of this.s.ents) if (e.o === u.o && (!e.b || d.crane) && !def(e).air && e !== u && e.hp < this.d(e).hp && Math.hypot(e.x - u.x, e.y - u.y) < d.heal && n++ < 6) { e.hp = Math.min(this.d(e).hp, e.hp + (def(e).armor === 'inf' ? 2 : 5) * (d.mend || 1)); e.healT = T; } u.busy = n; }
    if (u.ord === 'amove' && (T + u.id) % 10 === 0) u.hold = this.s.ents.some(e => e.o !== u.o && e.hp > 0 && this.dist(u, e) < 6.5 && this.sees(u.o, e)) ? 1 : 0;
    this.support(u, d);
  }
  support(u, d) { // mersul unităților fără armă
    if (u.ord === 'idle') { if (u.ward) this.escort(u, 2.2); else if (this.between(u)) return; if (!u.ward || !this.follow(u, d)) return; return; }
    if (u.ord === 'amove' && u.hold) return; if (!this.follow(u, d)) this.arrive(u);
  }
  escort(u, gap) { // ține aproape de cel păzit
    const w = this.byId.get(u.ward); if (!w) { u.ward = undefined; return; } u.gx = w.x; u.gy = w.y; const r = this.dist(u, w);
    if (r > gap && (this.s.tick + u.id) % 12 === 0) { const a = u.id * 2.4, k = w.b ? BUILDINGS[w.type].w / 2 + 1.2 : 1.3; this.go(u, this.in(w.x + Math.cos(a) * k), this.in(w.y + Math.sin(a) * k)); } else if (r <= gap && !w.path?.length && u.path.length > 1) u.path = [];
  }
  stepShots() {
    const keep = [];
    for (const p of this.s.shots) {
      const t = p.tgt && this.byId.get(p.tgt); if (t) { p.tx = t.x; p.ty = t.y; p.tz = t.z || 0; }
      p.t++; const f = Math.max(0, p.t / p.T); p.x = p.sx + (p.tx - p.sx) * f; p.y = p.sy + (p.ty - p.sy) * f;
      if (p.t < p.T) { keep.push(p); continue; }
      const g = eff(p.type, p.lv).gun, src = { id: p.src, o: p.o };
      this.events.push({ k: 'impact', g: p.g, x: p.tx, y: p.ty, z: p.tz, o: p.o });
      if (t && t.hp > 0) this.hit(t, g, src);
      if (g.splash) for (const e of [...this.s.ents]) if (e.o !== p.o && e !== t && e.hp > 0) { const d = this.dist({ x: p.tx, y: p.ty }, e); if (d < g.splash) this.hit(e, g, src, 1 - .6 * d / g.splash); }
    }
    this.s.shots = keep;
  }
  hit(t, g, src, k = 1) {
    if (!canHit(g, t)) return;
    if (g.burn) t.fire = { t: this.s.tick + 5 * TPS, d: g.burn, o: src.o }; t.hitBy = src.id; this.harm(t, g.dmg * k * g.vs[arm(t)] * (this.d(t).res?.[g.rk ? 'rk' : g.kind === 'harpoon' ? 'shell' : g.kind] ?? 1), src, g.kind);
  }
  harm(t, n, src, kind) {
    const c = this.cond(t); t.hp -= n; t.hitT = this.s.tick; this.ev('hit', t, { g: kind }); if (t.hp > 0) { const v = this.cond(t); if (v > c) this.ev('cond', t, { c: v, b: t.b }); }
    if (t.hp <= 0) { this.s.p[t.o].stats.lost++; this.s.p[src.o].stats.kills++; this.ev('die', t, { b: t.b, z: t.z }); this.remove(t); }
  }
  remove(e) { e.hp = Math.min(e.hp, 0); this.s.ents.splice(this.s.ents.indexOf(e), 1); this.byId.delete(e.id); if (e.b) this.afterBuildings(); }

  stepUnit(u) {
    const d = this.d(u), g = d.gun, T = this.s.tick;
    if (u.rt && !u.back && u.hp < d.hp * .35 && (T + u.id) % 8 === 0) this.retreat([u], 1);
    if (d.plane) return this.flyPlane(u, d, g);
    if (d.air) { u.z = Math.min(d.alt, u.z + DT * 1.4); if (u.hp < d.hp && !u.path.length && T % 2 === 0) for (const b of this.s.ents) if (b.type === 'aerodrom' && b.o === u.o && this.dist(u, b) < 4) { u.hp = Math.min(d.hp, u.hp + 1.5 * (this.d(b).ward || 1)); break; } }
    else if (u.hp < d.hp && !u.path.length && T % 2 === 0)
      for (const b of this.s.ents) if (b.type === d.at && b.o === u.o && this.dist(u, b) < 4) { u.hp = Math.min(d.hp, u.hp + (d.armor === 'inf' ? .4 : 1.5) * (this.d(b).ward || 1)); if (T % 20 === 0) u.healT = T; break; }
    if (u.ord === 'harvest') return this.harvest(u, d); if (d.heal) return this.mend(u, d);
    if (!g) { if (u.type === 'culegator') { if (u.ord === 'idle') this.between(u); else if (!this.follow(u, d)) this.arrive(u); } else this.support(u, d); return; }
    let t = this.byId.get(u.tgt); if (t && (t.hp <= 0 || !this.sees(u.o, t) && u.ord !== 'attack')) { t = null; u.tgt = 0; }
    const scan = (T + u.id) % 8 === 0;
    if (u.ord === 'attack') { if (!t) { u.ord = 'idle'; u.tgt = 0; u.path = []; u.gx = u.x; u.gy = u.y; this.between(u); } else this.engage(u, d, t); return; }
    if (u.ord === 'move') {
      const moving = this.follow(u, d); if (!moving) this.arrive(u);
      if (d.turret) { if (t && this.dist(u, t) > g.range) { t = null; u.tgt = 0; } if (!t && scan) { t = this.acquire(u, g.range); u.tgt = t ? t.id : 0; } if (t) this.aimFire(u, t, g, 'ta', 6); else this.turn(u, 'ta', u.a, 4); }
      return;
    }
    // idle și amove: caută singure ținte; idle nu se îndepărtează mult de locul păzit
    // tactica: 0 defensiv, 1 agresiv (urmărește oriunde), 2 pe loc (nu se mișcă din poziție), 3 foc oprit
    const st = u.st || 0, idle = u.ord === 'idle', still = idle && st === 2, reach = still ? g.range : Math.max(d.sight, g.range) + (st === 1 ? 4 : 0);
    if (idle && !t && this.between(u)) return; if (idle && u.ward && !t) this.escort(u, 2.4);
    if (!t && scan) { t = this.acquire(u, reach); if (!t && st < 2) { const w = u.ward && this.byId.get(u.ward), m = T - (u.hitT || -99) < 30 ? u : w && T - (w.hitT || -99) < 60 ? w : null, h = m && this.byId.get(m.hitBy); if (h && this.sees(u.o, h) && canHit(g, h)) t = h; } u.tgt = t ? t.id : 0; u.rp = 0; }
    else if (t && scan && this.dist(u, t) > g.range) { const n = this.acquire(u, g.range); if (n) { t = n; u.tgt = n.id; } }
    if (t && idle && (still ? this.dist(u, t) > g.range : st !== 1 && Math.hypot(t.x - u.gx, t.y - u.gy) > reach + 3)) { t = null; u.tgt = 0; }
    if (t) { u.busy = 1; if (still && g.min && this.dist(u, t) < g.min) return; this.engage(u, d, t); return; }
    if (u.busy) { u.busy = 0; if (st === 1 && idle && !u.ward) { u.gx = u.x; u.gy = u.y; } if (Math.hypot(u.x - u.gx, u.y - u.gy) > 1.5) this.go(u, u.gx, u.gy); else u.path = []; }
    const m = this.follow(u, d); if (!m && u.ord === 'amove') this.arrive(u);
    if (idle && !m && u.fa !== undefined) this.turn(u, 'a', u.fa, d.turn); if (d.turret) this.turn(u, 'ta', u.a, 3); else u.ta = u.a;
  }
  flyPlane(u, d, g) { // decolează, atacă din trecere, se întoarce la aerodrom când rămâne fără muniție
    const T = this.s.tick, h = this.base(u), scan = (T + u.id) % 8 === 0, foe = u.type === 'vanator' ? 1 : 0; let t = this.byId.get(u.tgt); if (t && (t.hp <= 0 || !canHit(g, t) || !(t.b ? t.kn >> u.o & 1 : this.sees(u.o, t)))) t = null; if (!t) u.tgt = 0;
    if (u.ord === 'idle' && (u.oq || u.back)) this.between(u); if (u.ward) { const w = this.byId.get(u.ward); if (w) { u.gx = w.x; u.gy = w.y; if (u.ord === 'idle') u.ord = 'amove'; } else { u.ward = undefined; u.ord = 'idle'; } }
    if (u.gnd) {
      u.z = 0; if (h) { [u.x, u.y] = this.pad(h, u.pad); u.a = u.ta = -.38; } if (T % 2 === 0 && u.hp < d.hp) u.hp = Math.min(d.hp, u.hp + (h && this.d(h).ward || 1)); if (u.ammo < d.ammo && (T + u.id) % Math.round(30 / (1 + .25 * ((h && h.lv || 1) - 1))) === 0) u.ammo++;
      if (u.ord === 'attack' && !t) u.ord = 'idle'; if (u.ammo < d.ammo) return;
      if (u.ord === 'idle' && foe && scan) { let bd = 13; for (const e of this.s.ents) if (e.o !== u.o && arm(e) === 'air' && this.sees(u.o, e)) { const r = this.dist(u, e); if (r < bd) { bd = r; u.tgt = e.id; u.ord = 'attack'; } } }
      if (u.ord !== 'idle') { u.gnd = 0; u.rtb = 0; u.over = 0; u.lo = 0; this.ev('takeoff', u); } return;
    }
    if (u.ammo <= 0) u.rtb = 1; if (u.ord === 'attack' && !t) u.ord = 'idle'; let x, y, rate = d.turn, v = d.speed; const busy = !u.rtb && u.ord !== 'idle';
    if (busy && (u.ord === 'amove' || (u.ord === 'move' && foe)) && !t && scan) { t = this.acquire(u, d.sight); u.tgt = t ? t.id : 0; }
    if (busy && t) { // atacul
      x = t.x; y = t.y; const r = this.dist(u, t), off = Math.abs(wrap(Math.atan2(y - u.y, x - u.x) - u.a)), bomb = g.kind === 'bomb';
      if (r <= g.range && (bomb || off < .4) && u.cd <= 0) { this.shoot(u, t, g, 'a'); u.ammo--; } if (r < (bomb ? .3 : 1.6) && !(u.over > T)) u.over = T + (bomb ? 26 : 20); if (u.over > T) rate = 0;
    } else if (busy) { x = u.gx; y = u.gy; if (Math.hypot(x - u.x, y - u.y) < 2.5) { if (u.pat) this.arrive(u); else if (u.ward) rate = d.turn * .6; else if (!u.lo) u.lo = T + 12 * TPS; rate = u.lo > T ? d.turn * .6 : rate; } if (u.lo && T > u.lo) { u.ord = 'idle'; u.lo = 0; } }
    else if (h) { [x, y] = this.pad(h, u.pad); const r = Math.hypot(x - u.x, y - u.y); u.z = Math.min(u.z, Math.max(.05, r * .6)); v *= Math.max(.3, Math.min(1, r / 4)); rate *= r < 4 ? 2.5 : 1;
      if (r < .5) { u.gnd = 1; u.rtb = 0; u.z = 0; if (u.ord !== 'attack' && !u.pat && !u.ward) u.ord = 'idle'; return; } }
    else { const f = this.s.ents.find(e => e.b && e.o === u.o) || u; x = f.x; y = f.y; rate *= .6; } // fără aerodrom rămâne în cerc deasupra bazei
    if (busy || !h || Math.hypot(x - u.x, y - u.y) > 4) u.z = Math.min(d.alt, u.z + DT * 1.6);
    if (rate) this.turn(u, 'a', Math.atan2(y - u.y, x - u.x), rate); u.ta = u.a; this.shift(u, Math.cos(u.a) * v * DT, Math.sin(u.a) * v * DT);
  }
  engage(u, d, t) {
    const g = d.gun, r = this.dist(u, t);
    if (g.min && r < g.min) { // mortierul se retrage ca să poată trage
      if (!u.path.length || (this.s.tick + u.id) % 30 === 0) { const a = Math.atan2(u.y - t.y, u.x - t.x); this.go(u, Math.max(1, Math.min(N - 1, u.x + Math.cos(a) * 3)), Math.max(1, Math.min(N - 1, u.y + Math.sin(a) * 3))); }
      this.follow(u, d); return;
    }
    if (r <= g.range && this.sees(u.o, t) && canHit(g, t)) { u.path = []; this.aimFire(u, t, g, d.turret ? 'ta' : 'a', d.turret ? 6 : d.turn); if (!d.turret) u.ta = u.a; return; }
    if (!u.path.length || --u.rp <= 0) { this.go(u, t.x, t.y); u.rp = 20 + u.id % 10; }
    this.follow(u, d); if (d.turret) this.turn(u, 'ta', Math.atan2(t.y - u.y, t.x - u.x), 5); else u.ta = u.a;
  }

  follow(u, d) { // înaintează pe drum; false când a ajuns
    if (!u.path.length) return false;
    const last = u.path.length === 1, [px, py] = u.path[0], dx = px - u.x, dy = py - u.y, r = Math.hypot(dx, dy);
    if (r < (last ? .12 : .4)) { u.path.shift(); return u.path.length > 0; }
    this.turn(u, 'a', Math.atan2(dy, dx), d.turn); if (!d.turret) u.ta = u.a;
    const off = Math.abs(wrap(Math.atan2(dy, dx) - u.a)), v = Math.min(r, (u.pace && !u.busy ? Math.min(u.pace, d.speed) : d.speed) * DT * Math.max(0, d.armor === 'inf' || d.air ? 1 : off > 1.2 ? 0 : Math.cos(off)));
    this.shift(u, dx / r * v, dy / r * v);
    if (!d.air && (this.s.tick + u.id) % 20 === 0) {
      if (Math.hypot(u.x - u.lx, u.y - u.ly) < .3 && off < .5) {
        u.stuck++; const [ex, ey] = u.path[u.path.length - 1];
        if (Math.hypot(ex - u.x, ey - u.y) < 1 + u.stuck * .8 || u.stuck > 7) { u.path = []; u.stuck = 0; return false; }
        if (u.stuck > 1) { const s = u.stuck; const [jx, jy] = this.nearFree(u.x + (this.rnd() - .5) * 3, u.y + (this.rnd() - .5) * 3, u.x, u.y); u.path = [[jx, jy], ...this.findPath(jx, jy, ex, ey)]; if (!this.clear(u.x, u.y, jx, jy)) u.path = this.findPath(u.x, u.y, ex, ey); u.stuck = s; }
      } else if (u.stuck) u.stuck--;
      u.lx = u.x; u.ly = u.y;
    }
    return true;
  }
  shift(u, dx, dy) { if (UNITS[u.type].air) { u.x = Math.max(.5, Math.min(N - .5, u.x + dx)); u.y = Math.max(.5, Math.min(N - .5, u.y + dy)); return; } if (this.free(u.x + dx, u.y + dy)) { u.x += dx; u.y += dy; } else if (this.free(u.x + dx, u.y)) u.x += dx; else if (this.free(u.x, u.y + dy)) u.y += dy; }

  grid() { const c = this.cells || (this.cells = Array.from({ length: N * N }, () => [])); if (this.used) for (const i of this.used) c[i].length = 0; this.used = [];
    for (const e of this.s.ents) if (!e.b) { const i = idx(Math.floor(e.x), Math.floor(e.y)); c[i].push(e); this.used.push(i); } }
  separate() {
    this.grid();
    for (const u of this.s.ents) if (!u.b && !UNITS[u.type].plane) {
      const cx = Math.floor(u.x), cy = Math.floor(u.y), ru = UNITS[u.type].r;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) if (inMap(cx + i, cy + j)) for (const v of this.cells[idx(cx + i, cy + j)]) if (v.id > u.id && !UNITS[v.type].plane && !UNITS[v.type].air === !UNITS[u.type].air) {
        const R = ru + UNITS[v.type].r; let dx = v.x - u.x, dy = v.y - u.y, d = Math.hypot(dx, dy); if (d >= R) continue;
        if (d < .001) { dx = .01 * (u.id % 2 ? 1 : -1); dy = .013; d = Math.hypot(dx, dy); }
        const mu = UNITS[u.type].r ** 2 * (u.path.length ? 1 : .6), mv = UNITS[v.type].r ** 2 * (v.path.length ? 1 : .6), p = (R - d) * .45 / d, k = mv / (mu + mv);
        // o mică deviere laterală desface blocajele față în față
        const sx = -dy * .25, sy = dx * .25; this.shift(u, -(dx + sx) * p * k, -(dy + sy) * p * k); this.shift(v, (dx + sx) * p * (1 - k), (dy + sy) * p * (1 - k));
      }
    }
  }

  // ---------- culegătorul ----------
  harvest(u, d) {
    const s = this.s, p = s.p[u.o];
    if (u.hs === 'seek') {
      if (u.load >= d.cap) { u.hs = 'return'; u.rp = 0; return; }
      if ((s.tick + u.id) % 10) return;
      const taken = new Set(s.ents.filter(e => e.type === 'culegator' && e !== u && e.o === u.o && e.ord === 'harvest').map(e => e.hc));
      const ref = u.hx !== undefined ? { x: u.hx, y: u.hy } : u; let best = -1, bs = 1e9;
      for (let i = 0; i < N * N; i++) if (s.salt[i] >= 40 && !this.blk[i] && !taken.has(i) && p.seen[i]) { const X = i % N + .5, Y = (i / N | 0) + .5, sc = Math.hypot(X - ref.x, Y - ref.y) + .3 * Math.hypot(X - u.x, Y - u.y); if (sc < bs) { bs = sc; best = i; } }
      u.hx = u.hy = undefined;
      if (best < 0) { if (u.load) { u.hs = 'return'; u.rp = 0; } return; }
      u.hc = best; this.go(u, best % N + .5, (best / N | 0) + .5); u.hs = 'go';
    } else if (u.hs === 'go') { if (!this.follow(u, d)) u.hs = idx(Math.floor(u.x), Math.floor(u.y)) === u.hc || s.salt[idx(Math.floor(u.x), Math.floor(u.y))] > 0 ? 'dig' : 'seek'; }
    else if (u.hs === 'dig') {
      const i = idx(Math.floor(u.x), Math.floor(u.y)), a = Math.min(2.5, s.salt[i], d.cap - u.load); s.salt[i] -= a; u.load += a; u.dig = s.tick;
      if (u.load >= d.cap - .01) { u.load = d.cap; u.hs = 'return'; u.hc = -1; u.hx = u.x; u.hy = u.y; u.rp = 0; } else if (a <= 0 || s.salt[i] < 1) u.hs = 'seek';
    } else if (u.hs === 'return') {
      let b = null, bd = 1e9; for (const e of s.ents) if (e.type === 'salina' && e.o === u.o) { const r = this.dist(u, e); if (r < bd) { bd = r; b = e; } }
      if (!b) { u.path = []; return; }
      if (bd < 1.1) { u.path = []; u.hs = 'unload'; return; }
      if (!u.path.length || --u.rp <= 0) { this.go(u, b.x, b.y + 1.9); u.rp = 60; } this.follow(u, d);
    } else if (u.hs === 'unload') {
      if (!s.ents.some(e => e.type === 'salina' && e.o === u.o && this.dist(u, e) < 1.6)) { u.hs = 'return'; return; }
      const R = this.list(u.o, 'salina').filter(e => this.dist(u, e) < 1.6).sort((a, b) => (b.lv || 1) - (a.lv || 1))[0], a = Math.min(5 * (this.d(R).ramp || 1) * WORK[this.cond(R)], u.load), k = p.eco * (1 + .12 * ((R.lv || 1) - 1)); u.load -= a; p.salt += a * k; p.stats.mined += a * k; if (u.load <= 0) { u.load = 0; u.hs = 'seek'; this.ev('sold', u); }
    }
  }

  vision() {
    for (const v of this.vis) v.fill(0);
    for (const e of this.s.ents) {
      const v = this.vis[e.o], seen = this.s.p[e.o].seen, r = this.d(e).sight, x0 = Math.max(0, Math.floor(e.x - r)), x1 = Math.min(N - 1, Math.ceil(e.x + r)), y0 = Math.max(0, Math.floor(e.y - r)), y1 = Math.min(N - 1, Math.ceil(e.y + r));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if ((x + .5 - e.x) ** 2 + (y + .5 - e.y) ** 2 <= r * r) { v[idx(x, y)] = 1; seen[idx(x, y)] = 1; }
    }
    this.s.scans = this.s.scans.filter(c => c.t > this.s.tick); for (const c of this.s.scans) for (let y = Math.max(0, Math.floor(c.y - c.r)); y <= Math.min(N - 1, c.y + c.r); y++) for (let x = Math.max(0, Math.floor(c.x - c.r)); x <= Math.min(N - 1, c.x + c.r); x++) if ((x + .5 - c.x) ** 2 + (y + .5 - c.y) ** 2 <= c.r * c.r) { this.vis[c.o][idx(x, y)] = 1; this.s.p[c.o].seen[idx(x, y)] = 1; }
    const eyes = this.s.ents.filter(e => (e.type === 'radar' && !this.lowPower(e.o) && !e.sea) || (!e.b && this.d(e).radar));
    for (const e of this.s.ents) if (!e.b && UNITS[e.type].stealth) { const r = this.d(e).stealth, T = this.s.tick; e.spot = T - (e.hitT ?? -99) < 40 || T - (e.fireT ?? -99) < 60 || this.s.ents.some(v => v.o !== e.o && this.dist(e, v) < (v.b && v.type !== 'turn' ? 1 : r)) || eyes.some(v => v.o !== e.o && this.dist(e, v) < this.d(v).spot) ? 1 : 0; } // comandoul e văzut doar de aproape sau după ce lovește
    // radarele: `rad[o]` ține unitățile inamice simțite prin ceață; clădirile simțite rămân cunoscute
    for (const o of this.all) this.rad[o].clear(); for (const v of eyes) { const R = this.d(v).radar; for (const e of this.s.ents) if (e.o !== v.o && Math.hypot(e.x - v.x, e.y - v.y) < R) { if (e.b) e.kn |= 1 << v.o; else if (!UNITS[e.type].stealth && !this.sees(v.o, e)) this.rad[v.o].add(e.id); } }
    for (const o of this.all) { const p = this.s.p[o]; if (this.s.bots.includes(o) || !this.rad[o].size || this.s.tick < (p.warnAt || 0)) continue; const L = [...this.rad[o]].map(i => this.byId.get(i)).filter(e => e && UNITS[e.type].gun), f = this.list(o, 'far')[0]; if (L.length < 3 || !f) continue; const near = L.filter(e => Math.hypot(e.x - f.x, e.y - f.y) < 24); if (near.length < 3) continue; p.warnAt = this.s.tick + 40 * TPS; this.events.push({ k: 'warn', o, x: near[0].x, y: near[0].y, n: near.length }); }
    for (const e of this.s.ents) if (e.b) for (const o of this.all) if (o !== e.o && !(e.kn >> o & 1) && this.sees(o, e)) e.kn |= 1 << o; // kn: câte un bit pentru fiecare tabără care a descoperit clădirea
  }
}
function newQ() { return { items: [], prog: 0, paid: 0, ready: false, hold: '' }; }
