// Adversarul: folosește aceleași comenzi ca jucătorul și vede doar ce descoperă.
// Singura informație primită din start sunt colțurile în care încep ceilalți.
import { N, TPS, BUILDINGS, UNITS, LEVELS } from './data.js';
import { idx, inMap, arm } from './sim.js';

const PLAN = ['moara', 'salina', 'cazarma', 'santier', 'moara', 'turn', 'salina', 'turn', 'moara', 'aerodrom', 'turn', 'radar', 'santier', 'turn', 'moara', 'cazarma', 'turn'];

export function think(g, o) {
  const s = g.s, p = s.p[o], ai = p.ai, L = LEVELS[s.level], own = s.ents.filter(e => e.o === o);
  const count = t => own.filter(e => e.type === t).length, far = own.find(e => e.type === 'far') || own.find(e => e.b);
  if (!far) return;
  const foes = g.all.filter(i => i !== o && !s.p[i].out); if (!foes.length) return; if (!foes.includes(ai.foe)) ai.foe = foes[g.rnd() * foes.length | 0];
  const foe = s.start[ai.foe], toFoe = Math.atan2(N / 2 - far.y, N / 2 - far.x); if (!ai.air && s.ents.some(e => e.o !== o && arm(e) === 'air' && g.sees(o, e))) ai.air = 1;

  // clădiri
  const q = p.q.bld;
  if (q.ready) { const spot = findSpot(g, o, q.items[0], far, toFoe, own); if (spot) g.cmd(o, { t: 'place', type: q.items[0], x: spot[0], y: spot[1] }); else g.cmd(o, { t: 'cancel', type: q.items[0] }); }
  else if (!q.items.length) {
    const need = {}; let next = null;
    for (const t of PLAN.slice(0, L.plan)) { need[t] = (need[t] || 0) + 1; if (count(t) < need[t]) { next = t; break; } }
    if (ai.air && count('santier') && count('aa') < L.aa) next = 'aa';
    if (p.gen - p.use < 20 && count('salina')) next = 'moara';
    if (next) g.cmd(o, { t: 'queue', type: next });
  }
  for (const e of own) if (e.b && !e.rep && e.hp < g.d(e).hp * .7 && p.salt > 200) g.cmd(o, { t: 'repair', id: e.id });

  // îmbunătățiri, când rămâne minereu: clădirile care produc, apoi trupele pe care le are deja
  if (p.salt > L.rich && s.tick % 100 < 10 && !own.some(e => e.up)) {
    const lab = own.filter(e => e.b && ['cazarma', 'santier', 'aerodrom', 'far', 'moara'].includes(e.type) && (e.lv || 1) < L.up && !g.upMissing(o, e)), kinds = [...new Set(own.filter(e => !e.b && (p.lv[e.type] || 1) < L.up).map(e => e.type))].filter(t => !g.researchMissing(o, t));
    if (kinds.length && g.rnd() < .7) g.cmd(o, { t: 'research', type: kinds[g.rnd() * kinds.length | 0] }); else if (lab.length) g.cmd(o, { t: 'lvl', id: lab[g.rnd() * lab.length | 0].id });
  }

  // unități: întâi culegători, apoi o armată mixtă
  const cul = count('culegator') + p.q.veh.items.filter(t => t === 'culegator').length;
  const army = own.filter(e => !e.b && !e.guard && UNITS[e.type].gun && !UNITS[e.type].plane), wings = own.filter(e => !e.b && UNITS[e.type].air);
  if (!p.q.veh.items.length && count('santier')) {
    if (cul < Math.min(4, 1 + count('salina'))) g.cmd(o, { t: 'queue', type: 'culegator' });
    else if (p.salt > 350 && army.length < L.army) { const r = g.rnd(); g.cmd(o, { t: 'queue', type: r < .2 ? 'salupa' : s.tick > 360 * TPS && r > .86 ? 'mortar' : r > .72 ? 'transportor' : 'cuirasat' }); }
  }
  if (!p.q.air.items.length && count('aerodrom') && wings.length < L.air && p.salt > 900) { const r = g.rnd(); g.cmd(o, { t: 'queue', type: r < .45 ? 'elicopter' : r < (ai.air ? .65 : .85) ? 'bombardier' : 'vanator' }); }
  for (const u of wings) if (u.type === 'bombardier' && u.gnd && u.ord === 'idle' && u.ammo >= UNITS.bombardier.ammo) { const c = s.ents.filter(e => e.b && e.o !== o && e.kn >> o & 1); if (c.length) g.cmd(o, { t: 'attack', ids: [u.id], target: c[g.rnd() * c.length | 0].id }); }
  if (!p.q.inf.items.length && count('cazarma') && (count('santier') || p.salt > 1500) && army.length < L.army && p.salt > 250) { const r = g.rnd(), late = s.tick > 300 * TPS; g.cmd(o, { t: 'queue', type: r < .35 ? 'scafandru' : r < .6 ? 'asalt' : r < (ai.air ? .9 : .82) ? 'harponier' : r < .95 || !late || !count('santier') ? 'mitralior' : 'comando' }); }

  // apărare: cine nu e plecat la atac răspunde când baza e lovită
  const home = army.filter(u => !u.wave), hit = own.find(e => (e.b || e.type === 'culegator') && s.tick - (e.hitT || -999) < 60), foeE = hit && g.byId.get(hit.hitBy);
  if (foeE && g.sees(o, foeE)) { const ids = home.filter(u => u.ord === 'idle' || (u.ord === 'amove' && !u.tgt)).map(u => u.id); if (ids.length) g.cmd(o, { t: 'amove', ids, x: foeE.x, y: foeE.y }); }
  else {
    const rx = far.x + Math.cos(toFoe) * 8, ry = far.y + Math.sin(toFoe) * 8;
    const ids = home.filter(u => u.ord === 'idle' && !u.tgt && Math.hypot(u.x - rx, u.y - ry) > 6).map(u => u.id); if (ids.length) g.cmd(o, { t: 'amove', ids, x: rx, y: ry });
    if (s.tick > (ai.next || L.first * TPS) && home.length >= ai.wave) { // un nou val
      const go = home.slice(0, ai.wave); for (const u of go) u.wave = 1; ai.foe = foes[g.rnd() * foes.length | 0]; ai.waves++; ai.next = s.tick + L.gap * TPS * (1 + .6 * (s.p.length - 2)); // cu mai mulți adversari, fiecare atacă mai rar
      ai.wave = Math.min(L.army - 4, ai.wave + L.grow); g.events.push({ k: 'wave', o, n: go.length });
    }
  }
  // valul merge spre cea mai apropiată clădire descoperită, altfel spre poziția de start inamică, apoi caută pe hartă
  const w = army.filter(u => u.wave && u.ord === 'idle' && !u.tgt);
  if (w.length) {
    const c = w[0]; let best = null, bd = 1e9; for (const e of s.ents) if (e.b && e.o === ai.foe && e.kn >> o & 1) { const d = Math.hypot(e.x - c.x, e.y - c.y); if (d < bd) { bd = d; best = e; } }
    let x = best ? best.x : foe[0], y = best ? best.y : foe[1];
    if (!best && Math.hypot(c.x - x, c.y - y) < 5) { x = 3 + g.rnd() * (N - 6); y = 3 + g.rnd() * (N - 6); }
    g.cmd(o, { t: 'amove', ids: w.map(u => u.id), x, y });
  }
}

export function findSpot(g, o, type, far, toFoe, own) {
  const w = BUILDINGS[type].w, s = g.s; let best = null, bs = 1e9, salts = null;
  if (type === 'salina') { salts = []; const other = own.filter(e => e.type === 'salina'); for (let i = 0; i < N * N; i++) if (s.salt[i] > 60 && s.p[o].seen[i]) { const X = i % N, Y = i / N | 0; if (!other.some(e => Math.hypot(e.x - X, e.y - Y) < 7)) salts.push([X, Y]); } }
  const turns = own.filter(e => e.type === 'turn');
  for (let y = 1; y < N - w; y++) for (let x = 1; x < N - w; x++) {
    if (Math.hypot(x - far.x, y - far.y) > 20) continue;
    let ok = true; // o celulă liberă în jur, ca să rămână loc de trecere
    for (let j = -1; j <= w && ok; j++) for (let i = -1; i <= w; i++) if (!inMap(x + i, y + j) || g.blk[idx(x + i, y + j)]) { ok = false; break; }
    if (!ok || !g.canPlace(o, type, x, y)) continue;
    const cx = x + w / 2, cy = y + w / 2; let sc = Math.hypot(cx - far.x, cy - far.y);
    if (type === 'salina') { let m = 99; for (const [X, Y] of salts) m = Math.min(m, Math.hypot(X - cx, Y - cy)); sc = m * 2 + sc * .2; }
    else if (type === 'turn') { sc = Math.hypot(cx - far.x - Math.cos(toFoe) * 7, cy - far.y - Math.sin(toFoe) * 7); for (const t of turns) sc += Math.max(0, 4 - Math.hypot(t.x - cx, t.y - cy)) * 3; }
    else sc += 1.5 * Math.cos(Math.atan2(cy - far.y, cx - far.x) - toFoe) + (Math.hypot(cx - far.x, cy - far.y) < 4 ? 3 : 0);
    if (sc < bs) { bs = sc; best = [x, y]; }
  }
  return best;
}
