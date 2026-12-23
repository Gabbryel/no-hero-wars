// Interfața: leagă simularea, desenul, sunetul și comenzile jucătorului (tabăra 0).
import { N, TPS, BUILDINGS, UNITS, LEVELS, SIZES, SIDES, MAXLV, upCost, upText, COND, condText, upName } from './data.js';
import { Sim, idx, def, qOf as line, canHit } from './sim.js';
import { View, CW, CH, UP, canFine } from './render.js';
import { LANDS } from './sol.js';
import * as snd from './audio.js';
import { speak, hush } from './voci.js';
import { MIS, CAMP, misOf, tagged } from './misiuni.js';
import { Account } from './cont.js';
import CLOUD from './cont-config.js';

const $ = i => document.getElementById(i), KEY = 'marea-secata-1' /* numele vechi al jocului; rămâne, ca să nu se piardă salvările */, touch = matchMedia('(pointer: coarse)').matches;
const view = new View($('gl')), over = $('over'), ox = over.getContext('2d', { willReadFrequently: true }), stage = $('stage');
let sim, prev = new Map(), demo = true, paused = false, speed = 1, acc = 0, sel = new Set(), mode = null, mouse = { x: 0, y: 0, in: false }, drag = null, marks = [], pings = [], alertAt = null, keys = {}, boxMode = false, ended = false, icons;
const cam = { x: 32, y: 32, d: 24 }; // ținta camerei; imaginea o urmează lin
const clampCam = () => { cam.d = Math.max(12.5, Math.min(50, cam.d)); view.clamp(cam); };
function goTo(x, y, now) { cam.x = x; cam.y = y; clampCam(); if (now) view.look = { x: cam.x, y: cam.y }; }
const store = { get: () => { try { return localStorage.getItem(KEY); } catch { return null; } }, set: (v, at = Date.now()) => { try { v ? localStorage.setItem(KEY, v) : localStorage.removeItem(KEY); localStorage.setItem(KEY + '-ora', at); } catch { /* fără stocare jocul merge la fel */ } }, at: () => { try { return Number(localStorage.getItem(KEY + '-ora')) || 0; } catch { return 0; } } };
const packed = () => demo || ended || !sim ? null : JSON.stringify({ sim: sim.save(), look: view.look, dist: view.dist });

// ---------- pornire ----------
$('title').querySelector('h1').textContent = document.title; // numele jocului stă doar în <title>, în index.html
function use(s, isDemo) {
  sim = s; demo = isDemo; view.all = isDemo; view.world(sim); prev = new Map(); sel.clear(); mode = null; $('log').replaceChildren(); upsOpen(false); mapBase = null; base.width = base.height = N; detKey = ''; marks = []; pings = []; acc = 0; ended = false; paused = false; $('bPause').classList.remove('on'); $('paused').hidden = true;
  document.body.classList.toggle('menu', isDemo); $('end').hidden = true; mapBase = null; fit();
}
function menu() { $('camp').hidden = true; document.body.classList.remove('nobase'); const s = new Sim(11, 'normal', [0, 1]); for (let i = 0; i < 3400; i++) s.step(); s.events = []; s.s.land = pickd.land; use(s, true); view.dist = 25; $('cont').hidden = !store.get(); acctDraw(); acct.sync(); }
const RALLY = ['cazarma', 'santier', 'aerodrom'], PREF = KEY + '-alegeri', pickd = { map: 'medie', foes: 1, land: 'iarna', fine: canFine }; try { const o = JSON.parse(localStorage.getItem(PREF)); if (SIZES[o?.map]) pickd.map = o.map; if ([1, 2, 3].includes(o?.foes)) pickd.foes = o.foes; if (LANDS[o?.land]) pickd.land = o.land; if (o?.fine === false) pickd.fine = false; } catch { /* rămân alegerile obișnuite */ }
function choices() {
  const seg = (id, list, cur) => { $(id).innerHTML = list.map(([k, t]) => `<button data-k="${k}" aria-pressed="${String(k) === String(cur)}"${String(k) === String(cur) ? ' class="on"' : ''}>${t}</button>`).join(''); };
  seg('pMap', Object.entries(SIZES).map(([k, v]) => [k, v.name]), pickd.map); seg('pFoes', [1, 2, 3].map(k => [k, k]), pickd.foes); seg('pLand', Object.entries(LANDS).map(([k, v]) => [k, v.name]), pickd.land); seg('pFine', [['', 'Clasică'], [1, 'Fină']], pickd.fine ? 1 : ''); $('pFine').hidden = $('lFine').hidden = !canFine;
  $('pNote').textContent = (pickd.foes > 1 ? 'Fiecare luptă pentru el: adversarii se atacă și între ei. ' : '') + (pickd.map === 'uriasa' ? 'Pe harta uriașă drumurile durează mult.' : pickd.map === 'mica' ? 'Pe harta mică te întâlnești repede cu adversarul.' : '');
}
for (const [id, k, f] of [['pMap', 'map', String], ['pFoes', 'foes', Number], ['pLand', 'land', String], ['pFine', 'fine', Boolean]]) $(id).onclick = e => { const b = e.target.closest('button'); if (!b) return; pickd[k] = f(b.dataset.k); try { localStorage.setItem(PREF, JSON.stringify(pickd)); } catch { /* fără stocare alegerea ține cât pagina */ } choices(); $(id).querySelector('.on').focus(); if (k === 'fine') setFine(pickd.fine); if (k === 'land' && demo) { sim.s.land = pickd.land; view.world(sim); } };
choices();
// rezoluția fină se încarcă separat; dacă nu reușește, jocul merge mai departe pe cea clasică
async function setFine(v) { pickd.fine = v; try { localStorage.setItem(PREF, JSON.stringify(pickd)); } catch { /* fără stocare */ } $('pNote').textContent = v && !view.F ? 'Se încarcă desenele fine…' : ''; try { await view.setFine(v); } catch (e) { console.warn(e); pickd.fine = false; await view.setFine(false); say('Desenele fine nu s-au încărcat. Rămân cele clasice.', 1); } lag = 0; choices(); }
let lag = 0, asked = false;
function play(level, map = pickd.map, foes = pickd.foes, land = pickd.land) { snd.start(); store.set(null); use(new Sim(Date.now() % 1e6 | 0, level, Array.from({ length: foes }, (_, i) => i + 1), SIZES[map].n, foes + 1, land), false); lookMission(); cam.d = view.dist = touch ? 30 : 25; home(true); tip('moara'); say('Comandamentul e în picioare. Baza e a ta.'); snd.play('horn'); }
function resume(txt) { const d = JSON.parse(txt); use(Sim.load(d.sim), false); lookMission(); cam.d = view.dist = d.dist; goTo(d.look.x, d.look.y, true); }
// ---------- campania ----------
const DONE = KEY + '-campanie'; let won = {}, pickM = MIS[0].id, pickL = 'usor'; try { won = JSON.parse(localStorage.getItem(DONE)) || {}; } catch { /* fără stocare, progresul ține cât pagina */ }
// ---------- contul de jucător (apare doar dacă js/cont-config.js e completat) ----------
const WHO = KEY + '-cont', acct = new Account({
  read: () => ({ save: store.get(), at: store.at(), won }), write: o => store.set(o.save, o.at), writeWon: w => { won = w; try { localStorage.setItem(DONE, JSON.stringify(w)); } catch { /* fără stocare */ } if (!$('camp').hidden) campDraw(); },
  playing: () => !demo && !ended, state: () => { try { return JSON.parse(localStorage.getItem(WHO)); } catch { return null; } }, setState: v => { try { v ? localStorage.setItem(WHO, JSON.stringify(v)) : localStorage.removeItem(WHO); } catch { /* fără stocare */ } },
  missions: MIS.map(m => m.id), levels: Object.keys(LEVELS), changed: acctDraw,
});
let sure = false;
function acctDraw() {
  $('acct').hidden = !CLOUD; if (!CLOUD) return; const u = acct.user, o = acct.other;
  $('acctWho').textContent = u ? `Ești în cont: ${u.name}. Partida salvată și campania te urmează pe orice calculator.` : 'Cu un cont, partida salvată și campania te urmează pe orice calculator. Jocul merge și fără el. Serviciul de conturi (Firebase, de la Google) îți păstrează numele și adresa de e-mail până ștergi contul.';
  $('acctNote').textContent = sure ? 'Se șterg contul și datele din el. Nu se mai pot recupera.' : acct.note; $('acctIn').hidden = !!u; $('acctIn').disabled = !acct.ready; $('acctOut').hidden = $('acctDel').hidden = !u; $('acctDel').textContent = sure ? 'Da, șterge contul' : 'Șterge contul'; $('acctNo').hidden = !sure;
  $('acctPick').hidden = !o; if (o) $('acctTake').textContent = `Ia partida din cont, ${new Date(o.at).toLocaleString('ro-RO', { dateStyle: 'medium', timeStyle: 'short' })}`;
  if (demo) $('cont').hidden = !store.get();
}
$('acctIn').onclick = () => acct.enter(); $('acctOut').onclick = () => { sure = false; acct.leave(); }; $('acctNo').onclick = () => { sure = false; acctDraw(); }; $('acctDel').onclick = () => { if (sure) { sure = false; acct.erase(); } else { sure = true; acctDraw(); } };
$('acctTake').onclick = () => acct.take(); $('acctKeep').onclick = () => acct.keep();
setInterval(() => { if (!acct.user) return; if (!paused) { const p = packed(); if (p) store.set(p); } acct.sync(); }, 60000);
function mission(id, level = pickL) { const M = misOf(id); pickM = id; pickL = level; $('camp').hidden = true; snd.start(); store.set(null); use(new Sim(M.seed, level, M.bots || [], M.n, 2, M.land, id), false); lookMission(); const f = sim.s.ents.find(e => !e.o); cam.d = view.dist = touch ? 30 : 25; goTo(f.x + 3, f.y - 1, true); say(M.name + '.'); snd.play('horn'); }
function lookMission() { const M = sim.s.m && misOf(sim.s.m.id), ban = sim.s.p[0].ban || []; document.body.classList.toggle('nobase', !!M?.nobase); for (const b of $('shop').children) b.classList.toggle('ban', ban.includes(b.dataset.t)); gl = ''; $('tip').textContent = M ? M.tip : ''; }
function campOpen(v = true) {
  $('camp').hidden = !v; if (!v) return; $('campText').textContent = CAMP.text; const next = MIS.find(m => !won[m.id]); pickM = (next || misOf(pickM)).id; campDraw();
}
function campDraw() {
  $('campList').innerHTML = MIS.map((m, i) => `<button data-m="${m.id}" aria-pressed="${m.id === pickM}"${m.id === pickM ? ' class="on"' : ''}><b>${i + 1}</b> ${m.name}<small>${won[m.id] ? 'Câștigată, ' + LEVELS[won[m.id]].name : LANDS[m.land].name}</small></button>`).join('');
  const M = misOf(pickM); $('campInfo').innerHTML = `<h3></h3><p></p><ul></ul><p class="hint"></p><div class="lv" role="group" aria-label="Dificultate">${Object.entries(LEVELS).map(([k, l]) => `<button data-l="${k}" aria-pressed="${k === pickL}"${k === pickL ? ' class="on"' : ''}>${l.name}</button>`).join('')}</div><button class="main" id="campGo">Începe misiunea</button>`;
  $('campInfo').querySelector('h3').textContent = M.name; const [a, h] = $('campInfo').querySelectorAll('p'); a.textContent = M.brief; h.textContent = 'Sfat: ' + M.tip; $('campInfo').querySelector('ul').replaceChildren(...M.ob.map(o => { const l = document.createElement('li'); l.textContent = o.t; return l; })); $('campGo').onclick = () => mission(pickM);
}
$('campList').onclick = e => { const b = e.target.closest('button'); if (b) { pickM = b.dataset.m; campDraw(); } }; $('campInfo').addEventListener('click', e => { const b = e.target.closest('.lv button'); if (b) { pickL = b.dataset.l; campDraw(); } }); $('bCamp').onclick = () => campOpen(); $('campX').onclick = () => campOpen(false);
$('levels').innerHTML = Object.entries(LEVELS).map(([k, l]) => `<button data-l="${k}"${k === 'usor' ? ' class="main"' : ''}>${l.name}<span>${l.desc}</span></button>`).join('');
$('levels').onclick = e => { const b = e.target.closest('button'); if (b) play(b.dataset.l); };
$('cont').onclick = () => { snd.start(); try { resume(store.get()); } catch { store.set(null); $('cont').hidden = true; } };
$('again').onclick = menu; $('bMenu').onclick = () => { if (ended) return; if (!paused) pause(); store.set(packed()); menu(); }; // partida rămâne salvată

// tabla zgâriată a panoului și cursorul, desenate la pornire
function metal() { const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d'); let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647; for (let j = 0; j < 64; j++) for (let i = 0; i < 128;) { const n = 1 + rnd() * 7 | 0, v = 88 + rnd() * 26 | 0; x.fillStyle = `rgb(${v},${v + 2},${v + 2})`; x.fillRect(i, j, n, 1); i += n; } return `url(${c.toDataURL()})`; }
function cursor(rows, hx, hy) { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); rows.forEach((r, j) => [...r].forEach((k, i) => { if (k === ' ') return; x.fillStyle = k === '#' ? '#000' : k === 'r' ? '#f83820' : '#fff'; x.fillRect(i * 2, j * 2, 2, 2); })); return `url(${c.toDataURL()}) ${hx} ${hy}, `; }
document.body.style.setProperty('--metal', metal());
document.body.style.setProperty('--arrow', cursor(['#', '##', '#.#', '#..#', '#...#', '#....#', '#.....#', '#......#', '#.......#', '#....####', '#.#..#', '## #..#', '#  #..#', '    ##'], 0, 0) + 'default');
document.body.style.setProperty('--aim', cursor(['     ###', '     #r#', '   ###r###', '  #rrrrrrr#', ' ##r#####r##', '###r#   #r###', '#rrr#   #rrr#', '###r#   #r###', ' ##r#####r##', '  #rrrrrrr#', '   ###r###', '     #r#', '     ###'], 13, 13) + 'crosshair');

// ---------- magazinul de clădiri și unități ----------
const SHOP = ['moara', 'salina', 'cazarma', 'santier', 'radar', 'turn', 'aa', 'scafandru', 'asalt', 'harponier', 'mitralior', 'comando', 'salupa', 'cuirasat', 'transportor', 'mortar', 'atelier', 'radmob', 'culegator', 'aerodrom', 'elicopter', 'vanator', 'bombardier'], D = t => BUILDINGS[t] || UNITS[t];
const qOf = t => sim.s.p[0].q[line(t)];
function shop() {
  icons = Object.fromEntries(SHOP.map(t => [t, view.icon(t)]));
  $('shop').innerHTML = SHOP.map(t => `<button data-t="${t}"><img src="${icons[t]}" alt=""><span class="nm">${D(t).name}</span><small>${D(t).cost}</small><span class="pr"></span><em></em><s hidden title="Anulează" aria-label="Anulează">×</s></button>`).join('');
  $('shop').onclick = e => { const b = e.target.closest('button'); if (!b) return; const t = b.dataset.t; if (e.target.tagName === 'S') return cancel(t); buy(t); };
  $('shop').oncontextmenu = e => { e.preventDefault(); const b = e.target.closest('button'); if (b) cancel(b.dataset.t); };
  $('shop').onpointerover = e => { const b = e.target.closest('button'); if (b) tip(b.dataset.t); }; $('shop').onfocusin = e => tip(e.target.dataset.t);
}
function tip(t) { if (!t || !D(t)) return; const d = D(t), m = sim.missing(0, t); $('tip').innerHTML = `<b>${d.name}.</b> ${d.desc}${d.power < 0 ? ` Consumă ${-d.power} curent.` : ''}${UNITS[t] && lvOf(t) > 1 ? ` Nivel ${lvOf(t)}.` : ''}${m ? ` <b>Necesită ${BUILDINGS[m].name}.</b>` : ''}`; }
function cancel(t) { if (sim.cmd(0, { t: 'cancel', type: t })) { snd.play('no'); if (mode?.place === t) setMode(null); } }
function buy(t) {
  if (paused || demo) return; const q = qOf(t);
  if (q.ready && q.items[0] === t) { setMode(mode?.place === t ? null : { place: t }); if (touch) { const p = view.ground(view.w / 2, view.h / 2); if (p) mouse.g = p; say('Atinge locul unde vrei clădirea.'); } return; }
  const m = sim.missing(0, t); if (m) { snd.play('no'); tip(t); return say(`${D(t).name} are nevoie de: ${BUILDINGS[m].name}.`, 1); }
  if (sim.cmd(0, { t: 'queue', type: t })) snd.play('click'); else { snd.play('no'); say(BUILDINGS[t] ? 'Se construiește câte o clădire pe rând.' : UNITS[t].plane ? 'Nu mai e loc pentru avioane. Construiește încă un Aerodrom.' : 'Coada e plină.', 1); }
}
let uiT = 0, shown = -1;
function ui() {
  const p = sim.s.p[0]; shown = shown < 0 || Math.abs(p.salt - shown) < 3 ? p.salt : shown + (p.salt - shown) * .35; $('salt').textContent = Math.round(shown);
  $('pw').className = sim.lowPower(0) ? 'low' : ''; $('pwt').textContent = sim.lowPower(0) ? `Curent insuficient: ${p.use} din ${p.gen}` : `Curent: ${p.use} din ${p.gen}`; $('pw').querySelector('u').style.width = Math.min(100, p.use / Math.max(1, p.gen) * 100) + '%';
  for (const b of $('shop').children) {
    const t = b.dataset.t, q = qOf(t), n = q.items.filter(x => x === t).length, first = q.items[0] === t, rd = first && q.ready;
    b.classList.toggle('lock', !!sim.missing(0, t) && !n); b.classList.toggle('ready', !!rd); b.classList.toggle('poor', p.salt < D(t).cost && !n);
    b.querySelector('small').textContent = rd ? 'așază' : first ? (q.hold === 'salt' ? 'lipsă' : q.hold === 'pads' ? 'fără loc' : Math.floor(q.prog * 100) + '%') : D(t).cost;
    b.classList.toggle('busy', n > 0 && !rd); b.querySelector('.pr').style.setProperty('--done', first ? q.prog : 0); b.querySelector('em').textContent = n > 1 ? n : ''; b.querySelector('s').hidden = !n; const lv = UNITS[t] ? lvOf(t) : 1; if (b.dataset.lv !== String(lv)) b.dataset.lv = lv;
  }
  info(); goal(); dets(); upgrades(); const sec = sim.s.tick / TPS | 0; $('tTime').textContent = `${sec / 60 | 0}:${String(sec % 60).padStart(2, '0')}`; $('tSalt').textContent = String(Math.round(shown)).replace(/(\d)(\d{3})$/, '$1 $2'); $('tPow').textContent = `Curent ${p.use} / ${p.gen}`; $('tPow').style.color = sim.lowPower(0) ? 'var(--bad)' : ''; $('bar').style.setProperty('--pw', Math.min(100, p.use / Math.max(1, p.gen) * 100) + '%');
}
const foesLeft = () => { const l = sim.all.filter(o => o && !sim.s.p[o].out).map(o => SIDES[o].name); return l.length > 1 ? `Distruge toate bazele adverse. Au rămas: ${l.join(', ')}.` : 'Adună o armată și distruge toate clădirile adversarului ' + (l[0] || '') + '.'; };
const lvOf = t => sim.s.p[0].lv[t] || 1;
const GOALS = [['moara', 'Construiește o Centrală, apoi apasă din nou pe ea și așaz-o lângă Comandament.'], ['salina', 'Construiește o Rafinărie cât mai aproape de minereul galben din dreapta Comandamentului.'], ['cazarma', 'Construiește o Cazarmă ca să antrenezi infanterie.'], ['santier', 'Construiește o Uzină pentru vehicule.'], ['radar', 'Construiește un Radar. Îți arată inamicii prin ceață.'], ['turn', 'Pune o Turelă spre centrul hărții. De acolo vin atacurile.']];
let step = 0, gl = '';
const clock = t => `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`;
function goals() { // obiectivele misiunii, cu numărătoare
  const m = sim.s.m, M = misOf(m.id), L = M.ob.map((o, i) => ({ o, q: m.ob[i] })).filter(({ o }) => o.st === undefined || o.st <= m.st).map(({ o, q }) => [q.s, o.t + (q.s ? '' : o.k === 'hold' || o.k === 'before' ? `: ${clock(q.n)}` : o.k === 'kill' ? `: au rămas ${q.n} din ${q.of}` : o.k === 'keep' ? '' : `: ${q.n} din ${q.of}`) + (o.k === 'take' && !q.s ? q.p.map((p, j) => p > 0 && p < o.sec ? `, piața ${j + 1} în ${Math.ceil(o.sec - p)} s` : '').join('') : ''), o.k === 'keep' || o.k === 'before']);
  const key = L.join('|') + (sim.lowPower(0) ? 'c' : ''); if (key === gl) return; gl = key; $('goal').replaceChildren(...L.map(([s, t, k]) => { const e = document.createElement('span'); e.className = s ? 'ob ok' : k ? 'ob if' : 'ob'; e.textContent = t; return e; })); if (sim.lowPower(0) && !M.nobase) { const e = document.createElement('span'); e.className = 'ob if'; e.textContent = 'Lipsește curent: construiește o Centrală'; $('goal').append(e); }
}
// ce arată harta pentru obiectivele deschise: ținte și zone
function aims() { const m = sim.s.m; if (!m) return { T: [], Z: [] }; const M = misOf(m.id), T = [], Z = []; M.ob.forEach((o, i) => { const q = m.ob[i]; if (q.s || o.st > m.st || demo) return; if (o.k === 'kill') T.push(...tagged(sim, o.tag)); if (o.zone) Z.push([o.zone, -1]); if (o.zones) o.zones.forEach((z, j) => { if (q.p[j] < o.sec) Z.push([z, q.p[j] / o.sec]); }); }); return { T, Z }; }
function goal() {
  if (sim.s.m) return goals();
  let g = GOALS.find(([t], i) => !sim.has(0, t) && i >= step); if (g) step = GOALS.indexOf(g); let m = g ? g[1] : foesLeft();
  const q = sim.s.p[0].q.bld; if (q.ready) m = `${BUILDINGS[q.items[0]].name}: gata. ${mode?.place ? 'Alege un loc verde lângă bază.' : 'Apasă din nou pe imaginea ei, apoi alege locul.'}`; if (sim.lowPower(0)) m = 'Lipsește curent: producția e la jumătate și turelele tac. Construiește o Centrală.';
  if (m !== gl) $('goal').textContent = gl = m;
}
// detașament: numărul lui, dacă selecția e exact un detașament întreg
const members = n => sim.s.ents.filter(e => e.o === 0 && !e.b && e.det === n), wholeDet = u => { const n = u[0]?.det; return n && u.every(e => e.det === n) && members(n).length === u.length ? n : 0; };
const TACT = [['Defensiv', 'Se apără și revine la loc'], ['Agresiv', 'Urmărește inamicii oriunde'], ['Pe loc', 'Trage, dar nu se mișcă din poziție'], ['Foc oprit', 'Nu trage decât la ordin']], FORM = [['Liber', 'Fără formație'], ['Linie', 'Rânduri late, cu cei rezistenți în față'], ['Pană', 'Vârf de atac'], ['Cerc', 'Apărare în toate direcțiile, cu sprijinul la mijloc']];
const same = (u, k) => { const v = +(u[0][k] || 0); return u.every(e => +(e[k] || 0) === v) ? v : -1; };
let infoKey = '';
function info() {
  const u = [...sel].map(i => sim.byId.get(i)).filter(Boolean), box = $('info'); if (!u.length) { box.hidden = true; infoKey = ''; return; }
  const e = u[0], one = u.length === 1, dn = wholeDet(u), kind = !e.b && u.every(x => x.type === e.type) ? e.type : '', arms = u.some(x => def(x).gun), walk = u.some(x => !def(x).plane), st = e.b ? 0 : same(u, 'st'), fm = e.b ? 0 : same(u, 'fm'), rt = e.b ? 0 : same(u, 'rt'), lv = sim.lvl(e);
  const key = [u.map(x => x.type).join(), e.rep ? 'r' : '', dn, st, fm, rt, lv, one && sim.cond(e)].join('|'), hp = u.reduce((a, x) => a + x.hp, 0) / u.reduce((a, x) => a + sim.d(x).hp, 0); box.hidden = false;
  if (key !== infoKey && document.activeElement?.id !== 'dName') {
    infoKey = key; const n = {}; for (const x of u) n[x.type] = (n[x.type] || 0) + 1;
    const mix = Object.entries(n).map(([t, k]) => `${k} × ${D(t).name}`).join(', '), B = (c, t, k, on) => `<button data-c="${c}"${on ? ' class="on"' : ''}${k ? ` title="${k}"` : ''}>${t.replace(/ (\(\w\))$/, '<kbd> $1</kbd>')}</button>`;
    const seg = (name, c, L, cur) => `<div class="seg" role="group" aria-label="${name}">${L.map(([t, d], i) => `<button data-c="${c}" data-v="${i}" aria-pressed="${i === cur}"${i === cur ? ' class="on"' : ''} title="${d}">${t}</button>`).join('')}</div>`;
    box.innerHTML = `<button data-c="none" class="shut" aria-label="Deselectează">×</button>${dn ? '<input id="dName" maxlength="24" aria-label="Numele detașamentului" title="Clic ca să schimbi numele">' : `<h3>${one || kind ? (one ? '' : u.length + ' × ') + def(e).name + (lv > 1 ? `, nivel ${lv}` : '') : mix}</h3>`}<i><u></u></i><p>${dn ? mix + '. Merg împreună, la pasul celui mai lent.' : one ? def(e).desc + (e.b && RALLY.includes(e.type) ? ' Clic dreapta pe hartă alege locul de adunare.' : '') : ''}</p><p class="cond"></p>${(one || kind) && lv > 1 ? `<p class="has">Are: ${[2, 3].filter(l => l <= lv).map(l => upName(e.type, l).toLowerCase()).join(', ')}</p>` : ''}`
      + (e.b ? `<div>${B('lvl', '')}</div><div>${e.type === 'radar' ? B('scan', 'Scanează o zonă (Y)') : ''}${B('repair', e.rep ? 'Oprește reparația' : 'Repară')}${e.type !== 'far' ? B('sell', 'Vinde') : ''}</div>`
        : `<div class="cmds">${arms ? B('atk', 'Atacă (Q)', 'Înaintează și atacă tot ce întâlnește') : ''}${B('pat', 'Patrulă (R)', 'Clic pe hartă: rond până acolo și înapoi. Cu Shift adaugi puncte')}${B('grd', 'Escortă (F)', 'Clic pe o unitate sau clădire de-a ta: o păzește')}${B('stop', u.every(x => def(x).plane) ? 'Acasă (X)' : 'Oprește (X)')}${B('ret', 'Retragere (V)', 'La cea mai apropiată clădire care repară')}${walk && !one ? B('sct', 'Împrăștie (N)', 'Se depărtează unii de alții, contra obuzelor și bombelor') : ''}</div><button class="more" data-c="more">Tactici și comenzi</button>`
        + `<div class="deep">${arms ? seg('Tactică', 'st', TACT, st) : ''}${walk && u.length > 2 ? seg('Formație', 'fm', FORM, fm) : ''}<div>${walk ? B('rt', 'Se retrag singure la reparat', 'Sub 35% viață merg la reparat, apoi se întorc', rt === 1) : ''}</div><div>${dn ? B('undet', 'Desființează detașamentul') : B('det', 'Detașament (G)')}${kind ? B('res', '') : ''}</div></div>`);
    if (dn) { const f = $('dName'); f.value = sim.s.p[0].det[dn].name; f.onchange = () => { sim.cmd(0, { t: 'det', n: dn, name: f.value.trim() }); detKey = ''; f.blur(); }; f.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') f.blur(); }; f.onblur = () => { infoKey = ''; }; }
  }
  const bar = box.querySelector('i u'); bar.style.width = hp * 100 + '%'; bar.style.background = hp > .6 ? '' : hp > .3 ? '#f0dc28' : 'var(--bad)';
  const cs = box.querySelector('.cond'), ct = condLine(u); if (cs.textContent !== ct) cs.textContent = ct; cs.dataset.k = Math.max(...u.map(x => sim.cond(x)));
  const b = box.querySelector('[data-c=lvl],[data-c=res]'); if (b) upBtn(b, e.b ? upState(e.type, e) : upState(e.type), 'Îmbunătățește');
  const sc = box.querySelector('[data-c=scan]'); if (sc) { const w = Math.ceil(((sim.s.p[0].scanAt || 0) - sim.s.tick) / TPS), low = sim.lowPower(0), t = low ? 'Fără curent' : w > 0 ? `Scanare în ${w} s` : 'Scanează o zonă (Y)'; if (sc.textContent !== t) sc.textContent = t; sc.disabled = w > 0 || low; }
}
// starea de sănătate, în cuvinte
const line3 = e => e.b ? 'bld' : def(e).armor === 'inf' ? 'inf' : 'veh';
function condLine(u) {
  const e = u[0], c = sim.cond(e); if (u.length === 1) { const why = condText(e.type, c, sim.lvl(e)); return `${COND[c][line3(e)]}, ${Math.ceil(e.hp)} din ${sim.d(e).hp}${why ? ': ' + why : ''}.`; }
  const n = [0, 0, 0]; for (const x of u) n[sim.cond(x)]++; const w = [['întreg', 'întregi'], ['avariat', 'avariați'], ['critic', 'critici']]; return n.map((k, i) => k ? `${k} ${w[i][k > 1 ? 1 : 0]}` : '').filter(Boolean).join(', ') + '.';
}
// starea unei îmbunătățiri; la clădiri se dă și clădirea, fiindcă nivelul e al ei
function upState(t, e) {
  const bld = !!BUILDINGS[t], lv = bld ? e.lv || 1 : lvOf(t), q = bld ? e.up : sim.s.p[0].up[line(t)], mine = q && (bld || q.type === t); if (lv >= MAXLV) return { lv, max: 1, prog: null };
  return { lv, prog: mine ? q.prog : null, hold: mine && q.hold, cost: upCost(t, lv + 1), why: mine ? '' : bld ? sim.upMissing(0, e) : sim.researchMissing(0, t) };
}
function upBtn(b, s, verb) {
  const t = s.max ? 'Nivel maxim' : s.prog !== null ? `Nivel ${s.lv + 1}: ${Math.floor(s.prog * 100)}%${s.hold ? ', așteaptă' : ''} ×` : s.why ? `Nivel ${s.lv + 1}: ${s.why}` : `${verb ? verb + ', nivel' : 'Nivel'} ${s.lv + 1}: ${s.cost}`; if (b.textContent !== t) b.textContent = t;
  b.disabled = !!(s.max || s.why); b.classList.toggle('poor', !s.max && !s.why && s.prog === null && sim.s.p[0].salt < s.cost); b.style.setProperty('--done', s.prog ?? 0); b.title = s.prog !== null ? 'Apasă ca să anulezi și să primești banii înapoi' : '';
}
function upgrade(t, e) { const ok = sim.cmd(0, BUILDINGS[t] ? { t: 'lvl', id: e.id } : { t: 'research', type: t }); snd.play(ok ? 'click' : 'no'); infoKey = ''; }

// ---------- fereastra de îmbunătățiri ----------
const UPS = [['Clădiri', ['far', 'moara', 'salina', 'cazarma', 'santier', 'radar', 'turn', 'aa', 'aerodrom']], ['Infanterie', ['scafandru', 'asalt', 'harponier', 'mitralior', 'comando']], ['Vehicule', ['salupa', 'cuirasat', 'transportor', 'mortar', 'atelier', 'radmob', 'culegator']], ['Aviație', ['elicopter', 'vanator', 'bombardier']]];
// la clădirile de același fel, rândul se referă la cea care se lucrează sau la cea cu nivelul cel mai mic
const pickB = t => [...sim.list(0, t)].sort((a, b) => !!b.up - !!a.up || (a.lv || 1) - (b.lv || 1))[0];
function upsOpen(v = $('ups').hidden) {
  if (demo) v = false; $('ups').hidden = !v; $('bUps').classList.toggle('on', v); if (!v) return;
  if (!$('upsList').children.length) {
    $('upsList').innerHTML = UPS.map(([h, L]) => `<section><h3>${h}</h3>${L.map(t => `<div class="row" data-t="${t}"><img src="${view.icon(t)}" alt=""><div><b>${D(t).name}</b> <em></em><p></p></div><button></button></div>`).join('')}</section>`).join('');
    $('upsList').onclick = e => { const b = e.target.closest('.row button'); if (!b) return; const t = b.parentNode.dataset.t; upgrade(t, BUILDINGS[t] ? pickB(t) : null); upgrades(); };
  }
  upgrades();
}
function upgrades() {
  if ($('ups').hidden) return; const put = (n, t) => { if (n.textContent !== t) n.textContent = t; };
  for (const r of $('upsList').querySelectorAll('.row')) {
    const t = r.dataset.t, e = BUILDINGS[t] ? pickB(t) : null, b = r.querySelector('button'), none = BUILDINGS[t] && !e, s = none ? { lv: 1, why: 1, prog: null } : upState(t, e), L = e ? sim.list(0, t) : [];
    r.classList.toggle('off', none || s.lv === 1 && !!s.why); put(r.querySelector('em'), none ? '' : L.length > 1 ? `nivel ${L.map(x => x.lv || 1).join(', ')}` : `nivel ${s.lv}`); put(r.querySelector('p'), s.max ? 'Toate îmbunătățirile sunt făcute.' : `Nivel ${s.lv + 1}: ${upText(t, s.lv + 1)}`);
    if (none) { put(b, 'Neconstruită'); b.disabled = true; b.style.setProperty('--done', 0); } else upBtn(b, s, '');
  }
}
$('bUps').onclick = () => upsOpen(); $('upsX').onclick = () => upsOpen(false);
function makeDet(n) {
  const ids = units(), D0 = sim.s.p[0].det; if (!ids.length) return say('Alege întâi trupele, apoi apasă G.', 1); n = n || [1, 2, 3, 4, 5, 6, 7, 8, 9].find(k => !D0[k]); if (!n) return say('Ai deja 9 detașamente. Desființează unul.', 1);
  sim.cmd(0, { t: 'det', n, ids }); snd.play('click'); infoKey = detKey = ''; say(`${D0[n].name}: ${ids.length} ${ids.length === 1 ? 'unitate' : 'unități'}. Tasta ${n} îl cheamă.`);
}
let lastDet = 0, lastDetT = 0, detKey = '';
function callDet(n) { // a doua apăsare rapidă duce și camera acolo
  const u = members(n); if (!u.length) return; sel = new Set(u.map(e => e.id)); infoKey = ''; snd.play('click'); answer('a'); if (lastDet === n && performance.now() - lastDetT < 450) goTo(u.reduce((a, e) => a + e.x, 0) / u.length, u.reduce((a, e) => a + e.y, 0) / u.length); lastDet = n; lastDetT = performance.now();
}
function dets() {
  const D0 = sim.s.p[0].det, rows = []; for (const n in D0) { const u = members(+n); if (u.length) rows.push([+n, u]); else delete D0[n]; }
  const key = rows.map(([n, u]) => n + D0[n].name + u.length).join('|'); if (key !== detKey) { detKey = key; $('dets').replaceChildren(...rows.map(([n, u]) => { const b = document.createElement('button'), t = (tag, x) => { const e = document.createElement(tag); e.textContent = x; b.append(e); return e; }; b.dataset.n = n; b.title = `Tasta ${n}. Apasă de două ori ca să mergi la el.`; t('b', n); t('span', D0[n].name); t('small', u.length); t('i', '').append(document.createElement('u')); return b; })); }
  rows.forEach(([n, u], i) => { const b = $('dets').children[i], hp = u.reduce((a, e) => a + e.hp, 0) / u.reduce((a, e) => a + sim.d(e).hp, 0), q = b.querySelector('u'); q.style.width = hp * 100 + '%'; q.style.background = hp > .6 ? '' : hp > .3 ? '#f0dc28' : 'var(--bad)'; b.classList.toggle('on', u.every(e => sel.has(e.id))); b.classList.toggle('hit', u.some(e => sim.s.tick - (e.hitT ?? -999) < 40)); });
}
$('dets').onclick = e => { const b = e.target.closest('button'); if (b) callDet(+b.dataset.n); };
const tact = o => { sim.cmd(0, { t: 'tact', ids: units(), ...o }); snd.play('click'); };
$('info').onclick = e => {
  const b = e.target.closest('button'); if (!b) return; const c = b.dataset.c, v = +b.dataset.v, id = [...sel][0], E = sim.byId.get(id); if (!E) return;
  if (c === 'atk') setMode({ atk: 1 }); if (c === 'pat') patrolMode(); if (c === 'grd') guardMode(); if (c === 'stop') { sim.cmd(0, { t: 'stop', ids: units() }); snd.play('order'); } if (c === 'ret') fall(); if (c === 'sct') spread();
  if (c === 'st') tact({ st: v }); if (c === 'fm') tact({ fm: v }); if (c === 'rt') tact({ rt: same(units().map(i => sim.byId.get(i)), 'rt') === 1 ? 0 : 1 }); if (c === 'more') $('info').classList.toggle('open');
  if (c === 'repair') sim.cmd(0, { t: 'repair', id }); if (c === 'sell') sellIt(id); if (c === 'lvl' || c === 'res') upgrade(E.type, E); if (c === 'scan') scanMode();
  if (c === 'det') makeDet(); if (c === 'undet') { sim.cmd(0, { t: 'det', n: E.det, ids: [] }); detKey = ''; } if (c === 'none') sel.clear(); infoKey = '';
};
function patrolMode() { if (units().length) { setMode({ pat: 1 }); say('Alege unde să patruleze. Cu Shift pui mai multe puncte.'); } }
function guardMode() { if (units().length) { setMode({ grd: 1 }); say('Alege unitatea sau clădirea ta care trebuie păzită.'); } }
function fall() { if (units().length) { answer('m'); sim.cmd(0, { t: 'retreat', ids: units() }); snd.play('order'); } }
function spread() { if (units().length) { sim.cmd(0, { t: 'scatter', ids: units() }); snd.play('order'); } }
function scanMode() { const w = ((sim.s.p[0].scanAt || 0) - sim.s.tick) / TPS; if (!sim.scanner(0)) return say(sim.has(0, 'radar') ? 'Radarul nu are curent.' : 'Ai nevoie de un Radar.', 1); if (w > 0) return say(`Scanarea e gata în ${Math.ceil(w)} secunde.`, 1); setMode({ scan: 1 }); say('Alege zona de scanat, pe hartă sau pe harta mică.'); }
function sellIt(id) { const e = sim.byId.get(id); if (e?.type === 'far') return say('Comandamentul nu se poate vinde.', 1); if (sim.cmd(0, { t: 'sell', id })) { sel.delete(id); snd.play('place'); } }
function setMode(m) { mode = m; $('bRep').classList.toggle('on', !!m?.rep); $('bSell').classList.toggle('on', !!m?.sell); over.classList.toggle('aim', !!m); }
function say(t, bad, pos, act) { const p = document.createElement(pos ? 'button' : 'p'); p.textContent = t; if (bad) p.className = 'bad'; if (pos) { p.textContent += act ? ' ' + act : ' Arată-mi'; p.onclick = act ? pos : () => goTo(pos.x, pos.y); } $('log').append(p); while ($('log').children.length > 4) $('log').firstChild.remove(); setTimeout(() => p.remove(), act ? 20000 : 4500); }
function radio(t) { const p = document.createElement('p'); p.className = 'radio'; p.textContent = t; $('log').append(p); while ($('log').children.length > 4) $('log').firstChild.remove(); setTimeout(() => p.remove(), 9000); }
$('bRep').onclick = () => setMode(mode?.rep ? null : { rep: 1 }); $('bSell').onclick = () => setMode(mode?.sell ? null : { sell: 1 }); $('bBox').onclick = () => $('bBox').classList.toggle('on', boxMode = !boxMode);
$('bSpd').onclick = () => { speed = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1; $('bSpd').textContent = String(speed).replace('.', ',') + '×'; };
$('bSnd').onclick = () => { snd.start(); $('bSnd').textContent = snd.toggle(); }; $('bPause').onclick = $('paused').onclick = pause;
function pause() { if (demo || ended) return; paused = !paused; $('paused').hidden = !paused; $('bPause').classList.toggle('on', paused); snd.pause(paused); if (paused) { store.set(packed()); acct.sync(); } }
function home(now) { const f = sim.s.ents.find(e => e.o === 0 && e.type === 'far') || sim.s.ents.find(e => e.o === 0); if (f) goTo(f.x + 3, f.y - 1, now); }

// ---------- alegerea și ordinele ----------
const tall = e => e.b ? 0 : .35 + (e.z || 0);
function pick(px, py) {
  let best = null, bd = touch ? 34 : 24; for (const e of sim.s.ents) if (!e.b && sim.sees(0, e)) { const s = view.screen(e.x, e.y, tall(e)), d = Math.hypot(s.x - px, s.y - py); if (d < bd) { bd = d; best = e; } } if (best) return best;
  const g = view.ground(px, py); for (const dy of [0, .5, 1.1]) { const x = Math.floor(g.x), y = Math.floor(g.y + dy); if (x < 0 || y < 0 || x >= N || y >= N) continue; const b = sim.byId.get(sim.bld[idx(x, y)]); if (b && (b.o === 0 || b.kn & 1)) return b; } return null;
}
const units = () => [...sel].filter(i => { const e = sim.byId.get(i); return e && !e.b; });
function order(px, py, g = view.ground(px, py), t = px === null ? null : pick(px, py), q = 0) {
  if (!g) return; const x = Math.max(.5, Math.min(N - .5, g.x)), y = Math.max(.5, Math.min(N - .5, g.y)), ids = units(), mark = c => { marks.push({ x, y, t: 0, c }); snd.play('order'); answer(mode?.atk ? 't' : 'm'); };
  if (!ids.length) { const b = sim.byId.get([...sel][0]); if (b?.b && RALLY.includes(b.type) && sim.cmd(0, { t: 'rally', id: b.id, x, y })) mark('#38e038'); return; }
  if (t && t.o > 0 && !mode?.atk) { sim.cmd(0, { t: 'attack', ids, target: t.id, q }); marks.push({ x: t.x, y: t.y, t: 0, c: '#f83820' }); const rest = ids.filter(i => !def(sim.byId.get(i)).gun); if (rest.length === ids.length) sim.cmd(0, { t: 'move', ids, x, y }); answer('t'); return snd.play('order'); }
  const har = ids.filter(i => sim.byId.get(i).type === 'culegator'), rest = ids.filter(i => !har.includes(i)), onSalt = sim.s.salt[idx(x | 0, y | 0)] > 0 && sim.s.p[0].seen[idx(x | 0, y | 0)];
  if (har.length && onSalt) sim.cmd(0, { t: 'harvest', ids: har, x, y }); else if (har.length && t?.type === 'salina') sim.cmd(0, { t: 'dock', ids: har }); else if (har.length) sim.cmd(0, { t: 'move', ids: har, x, y });
  if (rest.length) sim.cmd(0, { t: mode?.atk ? 'amove' : 'move', ids: rest, x, y, q }); mark(mode?.atk ? '#f83820' : '#38e038');
}
const spot = (t, g) => { const w = BUILDINGS[t].w; return [Math.round(g.x - w / 2), Math.round(g.y - w / 2)]; };
function scanAt(g) { if (sim.cmd(0, { t: 'scan', x: g.x, y: g.y })) { snd.play('ready'); marks.push({ x: g.x, y: g.y, t: 0, c: '#50b8f8' }); } setMode(null); }
function patrolTo(g, more) { const x = Math.max(.5, Math.min(N - .5, g.x)), y = Math.max(.5, Math.min(N - .5, g.y)); if (sim.cmd(0, { t: 'patrol', ids: units(), x, y, add: mode.more })) { marks.push({ x, y, t: 0, c: '#50b8f8' }); snd.play('order'); answer('m'); } if (more) mode.more = 1; else setMode(null); }
function click(px, py, shift, isTouch) {
  const g = view.ground(px, py), e = pick(px, py);
  if (mode?.place) { if (!g) return; const [x, y] = spot(mode.place, g); if (sim.cmd(0, { t: 'place', type: mode.place, x, y })) setMode(null); else { snd.play('no'); say('Nu încape aici. Alege un loc liber, la cel mult 4 celule de bază, nu pe minereu.', 1); } return; }
  if (mode?.rep || mode?.sell) { if (e?.b && e.o === 0) { mode.rep ? sim.cmd(0, { t: 'repair', id: e.id }) : sellIt(e.id); infoKey = ''; } else setMode(null); return; }
  if (mode?.atk) { order(px, py, g, e, shift ? 1 : 0); return shift ? null : setMode(null); }
  if (mode?.scan) return scanAt(g);
  if (mode?.pat) return patrolTo(g, shift);
  if (mode?.grd) { if (e && e.o === 0 && sim.cmd(0, { t: 'guard', ids: units(), target: e.id })) { marks.push({ x: e.x, y: e.y, t: 0, c: '#50b8f8' }); snd.play('order'); setMode(null); } else { snd.play('no'); say('Alege o unitate sau o clădire de-a ta.', 1); } return; }
  if (isTouch && units().length && !(e && e.o === 0 && !e.b)) return order(px, py, g, e);
  const now = performance.now(), dbl = e && click.id === e.id && now - click.t < 350; click.id = e?.id; click.t = now;
  if (dbl && e.o === 0 && !e.b) { for (const u of sim.s.ents) if (u.o === 0 && u.type === e.type) { const s = view.screen(u.x, u.y, tall(u)); if (s.x > 0 && s.y > 0 && s.x < view.w && s.y < view.h) sel.add(u.id); } return; }
  if (!shift) sel.clear(); if (e && e.o === 0) { shift && sel.has(e.id) ? sel.delete(e.id) : sel.add(e.id); snd.play('click'); if (!e.b) answer('a'); }
}
function boxSel(b, shift) { if (!shift) sel.clear(); const x0 = Math.min(b.x0, b.x1), x1 = Math.max(b.x0, b.x1), y0 = Math.min(b.y0, b.y1), y1 = Math.max(b.y0, b.y1); const hit = sim.s.ents.filter(e => { if (e.o || e.b) return false; const s = view.screen(e.x, e.y, tall(e)); return s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1; }), army = hit.filter(e => def(e).gun || def(e).heal); for (const e of army.length ? army : hit) sel.add(e.id); if (hit.length) { snd.play('click'); answer('a'); } }

const pts = new Map(); let pinch = 0;
const at = e => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
stage.oncontextmenu = e => e.preventDefault();
stage.onpointerdown = e => {
  if (demo) return; snd.start(); const p = at(e); try { stage.setPointerCapture(e.pointerId); } catch { /* pointer deja ridicat */ } pts.set(e.pointerId, p); const tch = e.pointerType === 'touch'; Object.assign(mouse, p, { in: !tch }); mouse.g = view.ground(p.x, p.y);
  if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); drag = null; return; }
    drag = { x0: p.x, y0: p.y, x1: p.x, y1: p.y, pan: e.button > 0 || (tch && !boxMode), tch, b: e.button }; if (e.button === 1) e.preventDefault();
};
stage.onpointermove = e => {
  if (demo) return; const p = at(e), o = pts.get(e.pointerId); Object.assign(mouse, p); if (e.pointerType !== 'touch') mouse.in = true; mouse.g = view.ground(p.x, p.y);
  if (pts.size === 2 && o) { pts.set(e.pointerId, p); const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y); zoom(pinch / Math.max(20, d)); pinch = d; return; }
  if (drag) { if (drag.pan && (drag.moved || Math.hypot(p.x - drag.x0, p.y - drag.y0) > 9)) { const a = view.ground(drag.x1, drag.y1), b = view.ground(p.x, p.y); if (a && b) goTo(view.look.x + a.x - b.x, view.look.y + a.y - b.y, true); over.classList.add('grab'); drag.moved = true; } if (drag.moved || !drag.pan) { drag.x1 = p.x; drag.y1 = p.y; } }
};
stage.onpointerup = stage.onpointercancel = e => {
  const multi = pts.size > 1; pts.delete(e.pointerId); const d = drag; drag = null; if (!d || multi || e.type === 'pointercancel') return; const p = at(e);
  over.classList.remove('grab'); if (d.pan) { if (d.moved || paused || d.b === 1) return; if (d.b === 2) mode ? setMode(null) : order(p.x, p.y, undefined, undefined, e.shiftKey ? 1 : 0); else click(p.x, p.y, false, d.tch); return; }
  if (Math.hypot(p.x - d.x0, p.y - d.y0) > 7 && !mode) boxSel({ ...d, x1: p.x, y1: p.y }, e.shiftKey); else if (!paused) click(p.x, p.y, e.shiftKey, d.tch);
};
stage.onpointerleave = () => { mouse.in = false; };
function zoom(k, px = view.w / 2, py = view.h / 2, step) { // apropie spre cursor, în trepte întregi de pixeli
  const g = view.ground(px, py), z = view.z; if (step) { const L = view.levels, i = L.indexOf(z), n = L[Math.max(0, Math.min(L.length - 1, i + step * (L.length > 5 && z >= 1 ? 2 : 1)))]; cam.d = 25 / n; } else cam.d *= k;
  cam.d = Math.max(12.5, Math.min(50, cam.d)); view.dist = cam.d; if (view.z !== z) { view.look = { x: cam.x, y: cam.y }; const q = view.ground(px, py); goTo(cam.x + g.x - q.x, cam.y + g.y - q.y, true); }
}
function pan(sx, sy) { cam.x += sx / CW; cam.y += sy / CH; clampCam(); } // în pixeli de joc
// trackpad: două degete mută harta, ciupitul apropie; rotița mouse-ului apropie
let pad = 0;
stage.addEventListener('wheel', e => {
  e.preventDefault(); if (demo) return; const p = at(e), now = performance.now();
  if (e.ctrlKey) return zoom(Math.exp(Math.max(-.2, Math.min(.2, e.deltaY * .012))), p.x, p.y);
  if (e.deltaMode === 0 && (e.deltaX !== 0 || (e.wheelDeltaY === -3 * e.deltaY && e.wheelDeltaY % 120 !== 0))) pad = now;
  if (pad && now - pad < 600) { pan(e.deltaX / view.z, e.deltaY / view.z); } else zoom(Math.exp(Math.max(-.22, Math.min(.22, e.deltaY * (e.deltaMode ? .05 : .0016)))), p.x, p.y);
}, { passive: false });
function big(v = !document.body.classList.contains('big')) { document.body.classList.toggle('big', v); $('nMap').classList.toggle('on', v); }
$('nIn').onclick = () => zoom(1, view.w / 2, view.h / 2, 1); $('nOut').onclick = () => zoom(1, view.w / 2, view.h / 2, -1); $('nHome').onclick = () => home(); $('nMap').onclick = () => big();
addEventListener('keydown', e => {
  if (e.target.tagName === 'INPUT') return; if (demo || e.ctrlKey || e.metaKey || e.altKey) return; const c = e.code; keys[c] = true; if (c.startsWith('Arrow') || c === 'Space') e.preventDefault();
  if (c.startsWith('Digit') && c !== 'Digit0') { if (!e.repeat) e.shiftKey ? makeDet(+c[5]) : callDet(+c[5]); return; }
  if (e.repeat) return;
  if (c === 'KeyP') return pause(); if (c === 'Escape') { if (!$('ups').hidden) upsOpen(false); else mode ? setMode(null) : sel.clear(); } if (c === 'KeyH') home(); if (c === 'KeyM') big(); if (c === 'Space' && alertAt) goTo(alertAt.x, alertAt.y); if (paused) return;
  if (c === 'KeyG') makeDet(); if (c === 'KeyR') patrolMode(); if (c === 'KeyF') guardMode(); if (c === 'KeyV') fall(); if (c === 'KeyN') spread(); if (c === 'KeyY') scanMode(); if (c === 'KeyU') upsOpen(); if (c === 'KeyB') bars = !bars; if (c === 'KeyQ' && units().length) setMode({ atk: 1 }); if (c === 'KeyX') sim.cmd(0, { t: 'stop', ids: units() });
});
addEventListener('keyup', e => { keys[e.code] = false; if (e.key === 'Shift' && (mode?.more || mode?.atk)) setMode(null); }); addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

// ---------- harta mică ----------
const map = $('map'), mx = map.getContext('2d'), base = document.createElement('canvas'); const bx = base.getContext('2d'); let mapBase = null;
function drawMap() {
  const AIM = aims();
  const s = sim.s, seen = s.p[0].seen, vis = sim.vis[0], H = LANDS[view.land].harta; if (!mapBase) mapBase = bx.createImageData(N, N); const d = mapBase.data;
  for (let i = 0; i < N * N; i++) { const t = s.terr[i], c = t === 2 ? H[2] : t === 1 ? H[1] : t === 3 ? [110, 74, 54] : s.salt[i] > 20 ? [220, 164, 52] : H[0], k = vis[i] ? 1 : seen[i] ? .62 : 0; d[i * 4] = c[0] * k; d[i * 4 + 1] = c[1] * k; d[i * 4 + 2] = c[2] * k; d[i * 4 + 3] = 255; }
  bx.putImageData(mapBase, 0, 0); mx.imageSmoothingEnabled = false; mx.drawImage(base, 0, 0, 256, 256);
  const Q = 256 / N; for (const e of s.ents) if (e.o === 0 || (e.b ? e.kn & 1 : sim.sees(0, e))) { mx.fillStyle = SIDES[e.o].color; const w = e.b ? Math.max(6, BUILDINGS[e.type].w * Q) : 6; mx.fillRect(Math.round(e.x * Q - w / 2), Math.round(e.y * Q - w / 2), w, w); }
  for (const r of sim.s.ents) if (r.o === 0 && sim.d(r).radar && !(r.b && sim.lowPower(0))) { mx.strokeStyle = 'rgba(80,220,120,.5)'; mx.lineWidth = 1.5; mx.beginPath(); mx.arc(r.x * Q, r.y * Q, sim.d(r).radar * Q, 0, 7); mx.stroke(); }
  if (sim.s.tick % 16 < 11) for (const i of sim.rad[0]) { const e = sim.byId.get(i); if (e) { mx.fillStyle = '#ff9a80'; mx.fillRect(Math.round(e.x * Q) - 2, Math.round(e.y * Q) - 2, 5, 5); } }
  if (view.time % 1 < .65) { mx.strokeStyle = '#ffe060'; mx.lineWidth = 3; for (const e of AIM.T) mx.strokeRect(e.x * Q - 6, e.y * Q - 6, 12, 12); for (const [z] of AIM.Z) { mx.beginPath(); mx.arc(z[0] * Q, z[1] * Q, Math.max(6, z[2] * Q), 0, 7); mx.stroke(); } }
  for (const p of pings) { mx.strokeStyle = '#f83820'; mx.lineWidth = 4; const r = 6 + (p.t * 24) % 24; mx.strokeRect(p.x * Q - r, p.y * Q - r, r * 2, r * 2); }
  const a = view.ground(0, 0), b = view.ground(view.w, view.h); mx.strokeStyle = '#fff'; mx.lineWidth = 2; mx.strokeRect(Math.round(a.x * Q), Math.round(a.y * Q), Math.round((b.x - a.x) * Q), Math.round((b.y - a.y) * Q));
}
const mapAt = e => { const r = map.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * N, y: (e.clientY - r.top) / r.height * N }; };
map.oncontextmenu = e => e.preventDefault(); map.onpointerdown = e => { const g = mapAt(e); if (mode?.scan) return scanAt(g); if (mode?.pat) return patrolTo(g, e.shiftKey); if (e.button === 2 || mode?.atk) { order(null, null, g, null); if (mode?.atk) setMode(null); return; } map.setPointerCapture(e.pointerId); goTo(g.x, g.y); if (document.body.classList.contains('big')) big(false); else mdrag = true; }; map.onpointermove = e => { if (mdrag && e.buttons === 1) { const g = mapAt(e); goTo(g.x, g.y); } }; map.onpointerup = map.onpointercancel = () => { mdrag = false; }; let mdrag = false;

// ---------- stratul 2D: vieți, selecție, chenar, amplasare; totul în pixeli de joc ----------
const px = (x, y, w, h, c) => { ox.fillStyle = c; ox.fillRect(x, y, w, h); }, P = (x, y, h = 0) => [Math.round(x * CW - view.cx), Math.round(y * CH - h * UP - view.cy)];
function ring(x, y, r, c, gap = 1) { const [X, Y] = P(x, y), n = Math.max(12, r * 90 | 0); ox.fillStyle = c; for (let i = 0; i < n; i++) if (i % (gap * 2) < gap || gap === 1) { const a = i / n * 6.2832; ox.fillRect(Math.round(X + Math.cos(a) * r * CW), Math.round(Y + Math.sin(a) * r * CH), 2, 2); } }
function corners(X, Y, w, h) { const L = Math.max(5, w * .28 | 0); for (const [o, c] of [[1, '#000'], [0, '#fff']]) for (const i of [-1, 1]) for (const j of [-1, 1]) { const a = X + i * w + o, b = Y + j * h + o; px(i < 0 ? a : a - L + 2, b, L, 2, c); px(a, j < 0 ? b : b - L + 2, 2, L, c); } }
function frameBox(x, y, w, h, c) { px(x, y, w, 1, c); px(x, y + h - 1, w, 1, c); px(x, y, 1, h, c); px(x + w - 1, y, 1, h, c); }
function tag(X, Y, t) { ox.font = '18.67px "Jersey 10", monospace'; const w = Math.round(ox.measureText(t).width) + 6; X -= w / 2 | 0; px(X, Y, w, 15, '#000'); frameBox(X, Y, w, 15, '#c4a03c'); ox.fillStyle = '#f8dc6e'; ox.fillText(t, X + 3, Y + 12); }
let hover = null, hoverT = 0;
function overlay(a, dt) {
  if (over.width !== view.W || over.height !== view.H) { over.width = view.W; over.height = view.H; over.style.width = view.cv.style.width; over.style.height = view.cv.style.height; over.style.imageRendering = view.crisp; }
  ox.clearRect(0, 0, over.width, over.height); if (demo) return; const T = sim.s.tick, { cx, cy } = view;
  if (mode?.place && mouse.g) {
    const t = mode.place, w = BUILDINGS[t].w, [x, y] = spot(t, mouse.g), ok = sim.canPlace(0, t, x, y); // hașură verde sau roșie
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const X = (x + i) * CW - cx, Y = (y + j) * CH - cy; ox.fillStyle = ok ? '#38e038' : '#f83820'; for (let q = 0; q < CH; q++) for (let p = q % 6; p < CW; p += 6) ox.fillRect(X + p, Y + q, 1, 1); frameBox(X, Y, CW, CH, ok ? '#38e038' : '#f83820'); }
    if (BUILDINGS[t].gun) ring(x + w / 2, y + w / 2, BUILDINGS[t].gun.range, '#fff', 3);
  }
  // ecouri radar prin ceață, zone scanate, drumul primei unități alese
  for (const i of sim.rad[0]) {
    const e = sim.byId.get(i), p = e && prev.get(i); if (!e || sim.sees(0, e)) continue; const [X, Y] = P(p ? p.x + (e.x - p.x) * a : e.x, p ? p.y + (e.y - p.y) * a : e.y, e.z || 0), k = (view.time * 1.4 + i * .13) % 1;
    ox.fillStyle = '#ff5038'; ox.beginPath(); ox.moveTo(X, Y - 7); ox.lineTo(X + 8, Y); ox.lineTo(X, Y + 7); ox.lineTo(X - 8, Y); ox.fill(); ox.strokeStyle = `rgba(255,80,56,${1 - k})`; ox.lineWidth = 2; ox.beginPath(); ox.ellipse(X, Y, 10 + k * 18, 7.5 + k * 13.5, 0, 0, 7); ox.stroke();
  }
  { const A = aims(), k = .5 + .5 * Math.sin(view.time * 4); for (const [z, f] of A.Z) { ring(z[0], z[1], z[2], '#ffe060', 3); if (f >= 0) { const [X, Y] = P(z[0], z[1]); px(X - 40, Y - 6, 80, 11, '#000'); px(X - 38, Y - 4, Math.round(76 * f), 7, '#ffe060'); } } for (const e of A.T) if (e.b ? sim.sees(0, e) || e.kn & 1 : sim.sees(0, e)) { const w = e.b ? BUILDINGS[e.type].w : .8, [X, Y] = P(e.x, e.y - w * .5, e.z || 0), y = Y - 26 - k * 7; ox.fillStyle = '#000'; ox.beginPath(); ox.moveTo(X - 13, y - 13); ox.lineTo(X + 13, y - 13); ox.lineTo(X, y + 5); ox.fill(); ox.fillStyle = '#ffe060'; ox.beginPath(); ox.moveTo(X - 9, y - 11); ox.lineTo(X + 9, y - 11); ox.lineTo(X, y + 1); ox.fill(); } }
  for (const c of sim.s.scans) if (c.o === 0) ring(c.x, c.y, c.r, '#50b8f8', 2);
  const lead = [...sel].map(i => sim.byId.get(i)).find(e => e && !e.o && !e.b && (e.pat || e.oq?.length || e.ward)); if (lead) {
    const here = [lead.x, lead.y], W = lead.ward && sim.byId.get(lead.ward), T0 = lead.pat ? [...lead.pat, lead.pat[0]] : W ? [here, [W.x, W.y]] : lead.oq?.length ? [here, ...(lead.gx !== undefined ? [[lead.gx, lead.gy]] : []), ...lead.oq.map(q => { const t = q.target && sim.byId.get(q.target); return t ? [t.x, t.y] : q.x !== undefined ? [q.x, q.y] : null; }).filter(Boolean)] : [], col = lead.oq?.length ? '#38e038' : '#50b8f8';
    ox.strokeStyle = col; ox.lineWidth = 2; ox.setLineDash([8, 7]); ox.lineDashOffset = -view.time * 22; ox.beginPath(); T0.forEach(([x, y], i) => { const [X, Y] = P(x, y); i ? ox.lineTo(X, Y) : ox.moveTo(X, Y); }); ox.stroke(); ox.setLineDash([]);
    if (!W) for (const [x, y] of T0) { const [X, Y] = P(x, y); px(X - 4, Y - 4, 9, 9, '#000'); px(X - 2, Y - 2, 5, 5, col); }
  }
  for (const e of sim.s.ents) { // trese pentru nivelurile 2 și 3, progresul îmbunătățirii
    const n = sim.lvl(e) - 1; if (!n && !e.up) continue; if (e.o && (e.b ? !(e.kn & 1) : !sim.sees(0, e))) continue;
    const p = prev.get(e.id), w = e.b ? BUILDINGS[e.type].w : 0, inf = def(e).armor === 'inf', [X, Y] = P(p ? p.x + (e.x - p.x) * a : e.x, p ? p.y + (e.y - p.y) * a : e.y, w ? 0 : e.z || 0), u = X + (w ? w * 17 : inf ? 9 : 20), v = Y + (w ? w * 15 : inf ? 4 : 12), k = w ? 2 : 1;
    for (let i = 0; i < n; i++) for (const o of [1, 0]) { ox.strokeStyle = o ? '#000' : '#fcd848'; ox.lineWidth = o ? 2 * k + 3 : 2 * k; ox.beginPath(); ox.moveTo(u - 4 * k, v - i * 5 * k); ox.lineTo(u, v - (3 + i * 5) * k); ox.lineTo(u + 4 * k, v - i * 5 * k); ox.stroke(); }
    if (e.up && !e.o) { const W = w * 34, x = Math.round(X - W / 2), y = Math.round(Y + w * 18); px(x, y, W, 8, '#000'); px(x + 1, y + 1, Math.round((W - 2) * e.up.prog), 6, '#fcd848'); }
  }
  for (const e of sim.s.ents) {
    const S = sel.has(e.id), hurt = T - (e.hitT || -999) < 60; if (!S && !hurt && !e.rep && !bars && !(!e.o && sim.cond(e))) continue; if (e.o && (e.b ? !(e.kn & 1) : !sim.sees(0, e))) continue; const p = prev.get(e.id), x = p ? p.x + (e.x - p.x) * a : e.x, y = p ? p.y + (e.y - p.y) * a : e.y, d = sim.d(e), inf = d.armor === 'inf';
    const [X, Y] = P(x, y, e.b ? .25 : inf ? .45 : .3 + (p?.z !== undefined ? p.z + (e.z - p.z) * a : e.z || 0)), w = e.b ? d.w * 24 + 8 : inf ? 14 : 30, h = e.b ? d.w * 18 + 12 : inf ? 20 : 24;
    if (S) { corners(X, Y, w, h); if (e.det && !e.o) { px(X - w - 1, Y + h - 11, 13, 14, '#000'); ox.font = '18.67px "Jersey 10", monospace'; ox.fillStyle = '#f8dc6e'; ox.fillText(e.det, X - w + 2, Y + h + 1); } if (d.ammo) for (let i = 0; i < d.ammo; i++) px(X - w + 1 + i * 7, Y + h + 6, 5, 4, i < e.ammo ? '#f8dc6e' : '#403c30'); if (e.b && d.gun) ring(x, y, d.gun.range, '#fff', 3); if (d.radar) ring(x, y, d.radar, '#38e038', 4); if (e.b && e.rx !== undefined) { const [u, v] = P(x, y), [m, n] = P(e.rx, e.ry), L = Math.hypot(m - u, n - v); for (let i = 0; i < L; i++) if (i % 10 < 5) px(Math.round(u + (m - u) * i / L), Math.round(v + (n - v) * i / L), 2, 2, '#38e038'); corners(m, n, 8, 6); } }
    const f = Math.max(0, e.hp / d.hp), B = Y - h - 9; px(X - w, B, w * 2 + 2, 6, '#000'); px(X - w + 1, B + 1, Math.max(1, Math.round(w * 2 * f)), 4, f > .6 ? '#28dc28' : f > .3 ? '#f0dc28' : '#f83820'); if (e.rep && T % 20 < 13) { px(X - 9, B - 23, 19, 19, '#000'); px(X - 2, B - 21, 5, 15, '#38e038'); px(X - 7, B - 16, 15, 5, '#38e038'); }
  }
  // numele de sub cursor, după o clipă
  const near = mouse.in && !drag && !mode ? pick(mouse.x, mouse.y) : null; if (near?.id === hover) hoverT += dt; else { hover = near?.id; hoverT = 0; } if (near && hoverT > .5) tag(Math.round(mouse.x / view.z) + 14, Math.round(mouse.y / view.z) + 14, D(near.type).name);
  marks = marks.filter(m => (m.t += dt * 2.4) < 1); for (const m of marks) { const [X, Y] = P(m.x, m.y), r = Math.round((1 - m.t) * 18) + 4; for (const i of [-1, 1]) for (const j of [-1, 1]) for (let k = 0; k < 8; k++) px(X + i * (r + k), Y + j * Math.round((r + k) * .75), 3, 2, m.c); }
  if (drag && !drag.pan && !mode) { const z = view.z, x = Math.round(Math.min(drag.x0, drag.x1) / z), y = Math.round(Math.min(drag.y0, drag.y1) / z); frameBox(x, y, Math.round(Math.abs(drag.x1 - drag.x0) / z) + 1, Math.round(Math.abs(drag.y1 - drag.y0) / z) + 1, '#fff'); }
}

// ---------- evenimente ----------
const ARMS = { scafandru: 'rifle', asalt: 'smg', mitralior: 'lmg', salupa: 'hmg', transportor: 'hmg', turn: 'gun40', mortar: 'mortar' }, WAKE = t => UNITS[t].armor === 'inf' ? 'unit' : UNITS[t].plane ? 'jet' : UNITS[t].air ? 'rotor' : 'motor';
let lastAlarm = -999, bars = false; // bars: viața tuturor, tasta B
// cine răspunde din selecție: unitatea cea mai numeroasă
function answer(what) { const n = {}; for (const i of units()) { const t = sim.byId.get(i).type; n[t] = (n[t] || 0) + 1; } const t = Object.keys(n).sort((a, b) => n[b] - n[a])[0]; if (t) speak(t, what); }
const wind = p => { const f = sim.list(0, 'far')[0] || { x: N / 2, y: N / 2 }; return ['est', 'sud-est', 'sud', 'sud-vest', 'vest', 'nord-vest', 'nord', 'nord-est'][(Math.round(Math.atan2(p.y - f.y, p.x - f.x) / Math.PI * 4) + 8) % 8]; };
function events() {
  for (const e of sim.events) {
    view.event(e, sim); if (demo) continue; const near = e.x === undefined ? 0 : Math.max(0, 1 - Math.hypot(e.x - view.look.x, e.y - view.look.y) / (view.dist * 1.1)), vis = e.x !== undefined && sim.vis[0][idx(Math.min(N - 1, Math.max(0, e.x | 0)), Math.min(N - 1, Math.max(0, e.y | 0)))], v = vis ? near : 0, pn = e.x === undefined ? 0 : (view.screen(e.x, e.y).x / view.w - .5) * 1.4;
    if (e.k === 'fire') { snd.play(e.g === 'charge' || e.g === 'bomb' ? 'click' : e.rk ? 'rocket' : ARMS[e.type] || 'shell', v, pn); if (v) snd.fight(); } else if (e.k === 'impact') snd.play(e.g === 'charge' || e.g === 'bomb' ? 'boom' : 'hit', v, pn); else if (e.k === 'die') { snd.play(e.b || UNITS[e.type].armor !== 'inf' ? 'boom' : 'hit', v * (e.b ? 1 : .75), pn); if (e.o === 0) { sel.delete(e.id); if (e.b) say(`Ai pierdut: ${D(e.type).name}.`, 1); } }
    else if (e.k === 'ready' && !e.o) { snd.play('ready'); say(`${D(e.type).name}: gata de așezat.`); } else if (e.k === 'spawn' && !e.o) { snd.play(WAKE(e.type), .8, pn); speak(e.type, 'g', 1); } else if (e.k === 'place' && !e.o) snd.play('place'); else if (e.k === 'sold' && !e.o) snd.play('salt', Math.max(.3, v), pn);
    else if (e.k === 'level') { if (!e.o) { snd.play('ready'); say(`${D(e.type).name}: ${upName(e.type, e.lv).toLowerCase()}.`); if (UNITS[e.type]) speak(e.type, 'u', 1); infoKey = ''; } } else if (e.k === 'cond') { if (!e.o && e.c === 2) { if (e.b) { say(`${D(e.type).name}: stare critică.`, 1, { x: e.x, y: e.y }); snd.play('alarm'); } else speak(e.type, 'r', 1); } } else if (e.k === 'warn') { if (!e.o) { say(`Radar: ${e.n === 1 ? 'o unitate inamică se apropie' : e.n + ' unități inamice se apropie'} dinspre ${wind(e)}.`, 1, { x: e.x, y: e.y }); snd.play('alarm'); pings.push({ x: e.x, y: e.y, t: 0 }); } }
    else if (e.k === 'takeoff') snd.play(WAKE(e.type), v, pn); else if (e.k === 'out' && e.o) say(`Adversarul ${SIDES[e.o].name} a fost eliminat.`);
    else if (e.k === 'over') finish(e.o === 0); else if (e.k === 'msg') { radio(e.t); snd.play('order'); } else if (e.k === 'ob') { snd.play('ready'); radio('Obiectiv îndeplinit: ' + misOf(sim.s.m.id).ob[e.i].t + '.'); } else if (e.k === 'taken') { snd.play('ready'); say('Piața e a noastră.', 0, { x: e.x, y: e.y }); }
    if (e.k === 'hit' && e.g !== 'fire' && e.o === 0 && (e.b || e.type === 'culegator')) { alertAt = { x: e.x, y: e.y }; if (sim.s.tick - lastAlarm > 200 || sim.s.tick < lastAlarm) { lastAlarm = sim.s.tick; say(e.b ? 'Baza e atacată.' : 'Camionul e atacat.', 1, { x: e.x, y: e.y }); snd.play('alarm'); pings.push({ x: e.x, y: e.y, t: 0 }); } }
  } sim.events = [];
}
function finish(win) { ended = true; hush(); store.set(null); setTimeout(() => acct.sync()); setMode(null); const p = sim.s.p[0], m = sim.s.tick / TPS; snd.play(win ? 'win' : 'lose'); view.all = true; $('end').querySelector('h2').textContent = win ? 'Ai câștigat' : 'Ai pierdut'; $('end').querySelector('p').textContent = `${win ? (sim.s.p.length > 2 ? 'Toate bazele adverse au căzut.' : 'Baza adversarului a căzut.') : 'Baza ta a căzut. La Ușor ai mai mult timp până la primul atac.'}\n\nDurată: ${Math.floor(m / 60)} min ${Math.floor(m % 60)} s\nMinereu adunat: ${Math.round(p.stats.mined)}\nInamici distruși: ${p.stats.kills}\nPierderi: ${p.stats.lost}`; if (sim.s.m) endMission(win); $('next').hidden = !sim.s.m; setTimeout(() => { if (ended) $('end').hidden = false; }, 1800); }
function endMission(win) {
  const M = misOf(sim.s.m.id), i = MIS.indexOf(M), nx = win ? MIS[i + 1] : M, p = $('end').querySelector('p'), st = p.textContent.split('\n\n').pop(), why = sim.s.m.why, W = why >= 0 && M.ob[why]; if (win) { const R = Object.keys(LEVELS); if (!won[M.id] || R.indexOf(sim.s.level) > R.indexOf(won[M.id])) won[M.id] = sim.s.level; try { localStorage.setItem(DONE, JSON.stringify(won)); } catch { /* fără stocare */ } }
  $('end').querySelector('h2').textContent = win ? i === MIS.length - 1 ? 'Marea se întoarce' : 'Misiune îndeplinită' : 'Misiune pierdută'; p.textContent = (win ? M.won : M.lost + (W ? W.k === 'before' ? ' Timpul a expirat.' : W.k === 'reach' ? ` Trebuiau să ajungă cel puțin ${W.need}.` : '' : '')) + '\n\n' + st;
  const b = $('next'); b.textContent = win ? nx ? 'Misiunea următoare: ' + nx.name : 'Campania e terminată' : 'Încearcă din nou'; b.onclick = () => { const L = sim.s.level; menu(); pickL = L; if (win) campOpen(); else mission(M.id, L); if (win && nx) { pickM = nx.id; campDraw(); } };
}

// ---------- bucla ----------
function fit() { const r = stage.getBoundingClientRect(); if (!r.width || !r.height) return; view.size(r.width, r.height); if (!demo && sim) clampCam(); }
new ResizeObserver(fit).observe(stage);
function tick() { for (const e of sim.s.ents) { const p = prev.get(e.id); if (p) { p.x = e.x; p.y = e.y; p.a = e.a; p.ta = e.ta; p.z = e.z; } else prev.set(e.id, { x: e.x, y: e.y, a: e.a, ta: e.ta, z: e.z }); } sim.step(); events(); if (prev.size > sim.s.ents.length + 50) for (const id of prev.keys()) if (!sim.byId.has(id)) prev.delete(id); }
let t0 = 0, saveT = 0, mapT = 0, edge = 0;
export function frame(dt) {
  if (!paused && !ended) { acc += dt * (demo ? 1 : speed); let n = 0; while (acc >= 1 / TPS && n++ < 8) { acc -= 1 / TPS; tick(); if (ended) break; } if (acc > .5) acc = 0; }
  const a = Math.min(1, acc * TPS);
  if (demo) { const T = view.time, W = view.w / view.z / CW, H = view.h / view.z / CH; view.look = { x: Math.min(N - W / 2, 47 + Math.sin(T * .05) * 2), y: Math.max(H / 2, 13 + Math.sin(T * .04) * 3) }; if (sim.s.over >= 0 || sim.s.tick > 9000) return menu(); }
  else {
    const v = Math.max(view.w, view.h) / view.z * dt * 1.1, E = 26, K = (...k) => k.some(i => keys[i]) ? 1 : 0; let x = K('ArrowRight', 'KeyD') - K('ArrowLeft', 'KeyA'), y = K('ArrowDown', 'KeyS') - K('ArrowUp', 'KeyW');
    let ex = 0, ey = 0; if (mouse.in && !drag) { const f = m => Math.min(1, (E - m) / E + .25); if (mouse.x < E) ex = -f(mouse.x); else if (view.w - mouse.x < E) ex = f(view.w - mouse.x); if (mouse.y < E) ey = -f(mouse.y); else if (view.h - mouse.y < E) ey = f(view.h - mouse.y); }
    edge = ex || ey ? edge + dt : 0; if (edge > .18) { x += ex; y += ey; } if (x || y) pan(x * v, y * v); // o clipă de așteptare, ca drumul spre panou să nu miște harta
    const q = 1 - Math.exp(-dt * 16); view.look.x += (cam.x - view.look.x) * q; view.look.y += (cam.y - view.look.y) * q;
    pings = pings.filter(p => (p.t += dt) < 4); for (const i of sel) if (!sim.byId.has(i)) sel.delete(i); if ((uiT += dt) > .1) { uiT = 0; ui(); } if ((mapT += dt) > .12) { mapT = 0; drawMap(); let n = 0; for (const e of sim.s.ents) if (!e.b && (e.path.length || e.z > .3) && UNITS[e.type].armor !== 'inf' && sim.sees(0, e)) n += Math.max(0, 1 - Math.hypot(e.x - view.look.x, e.y - view.look.y) / (view.dist * .8)); snd.engines(paused ? 0 : n); } if ((saveT += dt) > 10 && !ended) { saveT = 0; store.set(packed()); }
  }
  view.draw(sim, prev, a, dt); overlay(a, dt);
}
let oops = '';
function loop(t) { // o eroare într-un cadru nu mai oprește jocul; o arătăm o singură dată
  requestAnimationFrame(loop); const dt = Math.min(.1, (t - t0) / 1000 || 0); t0 = t; if (!window.marea.auto) return;
  if (pickd.fine && !asked && !demo && !paused && !document.hidden) { lag = Math.max(0, lag + (dt > .036 ? dt : -dt * .7)); if (lag > 5) { asked = true; say('Jocul merge greu la rezoluția fină.', 1, () => setFine(false), 'Treci pe clasică'); } } // sub 28 de cadre pe secundă, destul timp la rând
  try { frame(dt); } catch (e) { const m = String(e?.message || e); if (m !== oops) { oops = m; console.error(e); say(`Eroare în joc: ${m}`, 1); } }
}
window.marea = { acct, auto: true, frame, view, snd, get sim() { return sim; }, get sel() { return sel; }, set sel(v) { sel = v; }, play, goTo, cam }; // pentru teste, din consolă
addEventListener('pagehide', () => { const p = packed(); if (p) store.set(p); }); document.addEventListener('visibilitychange', () => { if (!paused) snd.pause(document.hidden); });

function start(d) { menu(); if (CLOUD) import('./cont-firebase.js').then(m => acct.open(window.mareaConnect || m.connect, CLOUD)); shop(); if (pickd.fine) setFine(true); if (d?.save) try { resume(d.save); } catch { /* salvare veche: rămâne meniul */ } requestAnimationFrame(loop); }
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ save: packed() })); view.ready.then(() => hot?.ready ? hot.ready(start) : start(hot?.data ?? {})).catch(() => { document.querySelector('#title p').textContent = 'Imaginile jocului nu s-au încărcat. Reîncarcă pagina.'; });
