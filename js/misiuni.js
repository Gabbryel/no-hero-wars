// Campania: șapte misiuni cu obiective clare. Fără DOM; starea fiecărei misiuni stă în simulare (`s.m`), deci intră în salvare.
// Obiective: kill (toate cele cu eticheta `tag`), build, reach (ajung în zonă), take (piețe ținute), hold (rezistă un timp); și condiții care pot doar pierde misiunea: keep (rămân în viață), before (termen).
// `st`: etapa; obiectivele unei etape apar după ce s-a terminat cea dinainte.
import { TPS, BUILDINGS, UNITS } from './data.js';

export const CAMP = { name: 'Apa care lipsește', text: 'Marea nu a secat singură. Consorțiul Adânc o pompează sub scoarță și vinde minereul rămas pe fund. Ai șapte misiuni ca să ajungi la Stația Zero și să oprești pompele.' };
const NOAIR = ['aerodrom', 'elicopter', 'vanator', 'bombardier', 'aa'], HARD = { usor: .55, normal: .9, greu: 1.3 };

export const MIS = [
  { id: 'pod', name: 'Cap de pod', land: 'iarna', n: 48, seed: 5, ban: [...NOAIR, 'santier', 'radar', 'mitralior', 'comando', 'salupa', 'cuirasat', 'transportor', 'mortar', 'atelier', 'radmob'],
    brief: 'Am coborât pe fundul înghețat al mării. Consorțiul are deja un avanpost în nord-est. Ridică o bază, adună minereu și alungă-l înainte să se întărească.', tip: 'Pornește cu Centrala, apoi Rafinăria. Asaltul dărâmă cel mai repede clădirile.',
    won: 'Avanpostul a căzut. În arhiva lui am găsit hărți cu țevi groase cât un tunel, toate îndreptate spre adânc.', lost: 'Baza a căzut înainte să se așeze.',
    setup(k) { const [x, y] = k.home(0); k.squad('scafandru', 4, 0, x + 3, y - 3); k.u('salupa', 0, x + 3, y - 1); k.salt(3500);
      for (const [t, a, b] of [['cazarma', 36, 9], ['moara', 39, 10], ['turn', 32, 13], ['turn', 36, 16]]) k.b(t, 1, a, b, { tag: 'post' }); k.squad('scafandru', k.n(5), 1, 34, 14); k.squad('mitralior', 1, 1, 37, 13); },
    ob: [{ t: 'Construiește o Centrală, o Rafinărie și o Cazarmă', k: 'build', of: { moara: 1, salina: 1, cazarma: 1 }, st: 0 }, { t: 'Distruge avanpostul Consorțiului', k: 'kill', tag: 'post', st: 1 }, { t: 'Comandamentul trebuie să reziste', k: 'keep', tag: 'hq' }],
    ev: [{ at: 4, msg: 'Statul-major: Avem minereu pentru început. Ridică întâi o Centrală.' }, { at: 210, every: 130, wave: i => ({ scafandru: 3 + i, asalt: i > 1 ? 1 : 0 }), from: [36, 12], msg: i => i ? '' : 'Observator: O patrulă inamică vine spre bază!' }] },

  { id: 'convoi', name: 'Convoiul', land: 'desert', n: 96, seed: 21, nobase: 1,
    brief: 'Trei camioane cu piese de foraj trebuie să traverseze deșertul până la tabăra din nord-est. Fără ele nu putem săpa. Consorțiul știe că venim și păzește trecerile.', tip: 'Trimite blindatele înainte și ține camioanele în urmă. Atelierul repară din mers.',
    won: 'Camioanele au ajuns. Un șofer jură că a auzit apă curgând sub nisip.', lost: 'Am pierdut prea multe camioane.',
    setup(k) { for (let i = 0; i < 3; i++) k.u('culegator', 0, 6 + i * 1.6, 89, { tag: 'camion', ord: 'idle', load: 300 }); for (const [t, n] of [['cuirasat', 3], ['salupa', 2], ['harponier', 4], ['scafandru', 5], ['mitralior', 3], ['atelier', 2]]) k.squad(t, n, 0, 12, 84);
      const g = (x, y, L) => { for (const t in L) k.squad(t, L[t], 1, x, y); }; g(30, 66, { scafandru: k.n(4), salupa: 1 }); g(47, 48, { scafandru: k.n(6), harponier: k.n(4), mitralior: k.n(2), cuirasat: k.n(1) }); g(73, 73, { scafandru: k.n(5), mitralior: k.n(2), cuirasat: k.n(2) }); g(23, 22, { scafandru: k.n(5), mitralior: k.n(2), cuirasat: k.n(2) }); g(64, 32, { scafandru: k.n(5), asalt: k.n(4), harponier: k.n(2) }); g(76, 22, { scafandru: k.n(4), mitralior: 1, salupa: k.n(2) }); k.b('moara', 1, 62, 26); k.b('turn', 1, 66, 30); },
    ob: [{ t: 'Du cel puțin 2 camioane la tabără', k: 'reach', tag: 'camion', need: 2, zone: [84, 12, 4.5], st: 0 }],
    ev: [{ at: 3, msg: 'Convoiul: Motoarele merg. Pornim când spui tu.' }, { when: g => g.s.ents.some(e => e.tag === 'camion' && e.x - e.y > -34), wave: () => ({ salupa: 3, scafandru: 4 }), from: [30, 88], msg: () => 'Convoiul: Ne vin din spate!' }, { when: g => g.s.ents.some(e => e.tag === 'camion' && e.x - e.y > 14), wave: () => ({ salupa: 2, harponier: 3, cuirasat: 1 }), from: [88, 50], msg: () => 'Convoiul: Încă un grup, din sud!' }] },

  { id: 'linie', name: 'Linia de foc', land: 'padure', n: 64, seed: 8, ban: NOAIR,
    brief: 'Inginerii noștri montează foreza chiar în bază și au nevoie de opt minute. Consorțiul trimite tot ce are prin apropiere. Ține baza până pornește foreza.', tip: 'Turelele au nevoie de curent. Repară-le între valuri, tasta B arată viața tuturor.',
    won: 'Foreza a pornit. La patruzeci de metri a găsit o conductă, iar în conductă, apă de mare.', lost: 'Foreza e pierdută.',
    setup(k) { const [x, y] = k.home(0); for (const [t, a, b] of [['moara', -5, -2], ['moara', -5, 1], ['salina', 4, 3], ['cazarma', -1, -6], ['santier', 4, -3], ['turn', 9, -5], ['turn', 3, -8], ['turn', -4, -9]]) k.b(t, 0, x + a, y + b, t === 'cazarma' ? {} : {}); k.u('culegator', 0, x + 7, y + 6); k.squad('scafandru', 4, 0, x + 6, y - 7); k.squad('mitralior', 2, 0, x + 4, y - 7); k.u('cuirasat', 0, x + 8, y - 6); k.salt(3000); },
    ob: [{ t: 'Rezistă până pornește foreza', k: 'hold', sec: 480, st: 0 }, { t: 'Comandamentul trebuie să reziste', k: 'keep', tag: 'hq' }],
    ev: [{ at: 4, msg: 'Ingineri: Foreza cere opt minute. Țineți-i departe!' }, { at: 60, every: 66, to: 430, wave: i => ({ scafandru: 3 + i, asalt: i > 0 ? 1 + (i >> 1) : 0, harponier: i > 1 ? 1 + (i >> 1) : 0, cuirasat: i > 1 ? i >> 1 : 0, salupa: i % 2 }), from: [[40, 40], [12, 26], [50, 52]], msg: i => ['Observator: Vin dinspre nord-est!', 'Observator: Mișcare la nord!', 'Observator: Îi văd la est!'][i] || '' }, { at: 415, wave: () => ({ cuirasat: 5, asalt: 6, mortar: 2, harponier: 3, scafandru: 6 }), from: [40, 40], msg: () => 'Observator: Ultimul val, și cel mai mare. Încă un minut!' }] },

  { id: 'umbre', name: 'Umbre pe țărm', land: 'coasta', n: 96, seed: 14, nobase: 1,
    brief: 'Trei radare de coastă îi arată Consorțiului fiecare pas al nostru. Patru comandouri debarcă noaptea. Aruncă radarele în aer și întoarce-te la barcă.', tip: 'Un comando e nevăzut până la 2 celule de inamic. Radarele se uită spre larg și nu te simt. Ocolește turelele și patrulele, iar oamenii trimite-i pe rând.',
    won: 'Coasta e oarbă. Pe un radar era o etichetă: „Proprietatea Stației Zero”.', lost: 'Nu s-a mai întors nimeni la barcă.',
    setup(k) { k.squad('comando', 4, 0, 12, 84, { tag: 'echipa' }); k.lv(0, 'comando', 2); for (const [t, x, y, g] of [['radar', 75, 13, 1], ['moara', 79, 18, 0], ['moara', 82, 13, 0], ['turn', 70, 21, 0], ['radar', 45, 30, 1], ['moara', 50, 27, 0], ['turn', 52, 32, 0], ['radar', 72, 51, 1], ['moara', 76, 54, 0], ['turn', 79, 48, 0], ['cazarma', 60, 40, 0], ['turn', 58, 45, 0]]) k.b(t, 1, x, y, g ? { tag: 'radar', sea: 1 } : {}); // radarele se uită spre larg, deci nu simt comandourile
      for (const [t, n, a, b] of [['scafandru', 2, [36, 24], [57, 40]], ['scafandru', 2, [63, 57], [78, 48]], ['mitralior', 1, [66, 24], [81, 27]], ['salupa', 1, [57, 21], [60, 45]], ['salupa', 1, [30, 45], [48, 66]], ['scafandru', 3, [24, 60], [33, 40]]]) k.patrol(t, k.n(n), a, b); k.squad('scafandru', 2, 1, 78, 25); },
    ob: [{ t: 'Distruge cele 3 radare', k: 'kill', tag: 'radar', st: 0 }, { t: 'Întoarce la barcă toate comandourile rămase', k: 'reach', tag: 'echipa', need: 'all', zone: [11, 85, 4.5], st: 1 }, { t: 'Cel puțin un comando trebuie să trăiască', k: 'keep', tag: 'echipa', need: 1 }],
    ev: [{ at: 3, msg: 'Comando: Suntem pe țărm. Vorbim doar dacă trebuie.' }, { when: g => g.s.m.ob[0].n < 3, wave: () => ({ scafandru: 3 }), from: [76, 22], hunt: 0, msg: () => 'Comando: Au aflat că suntem aici. Patrulele se înmulțesc.' }, { when: g => g.s.m.ob[0].n < 1, wave: () => ({ salupa: 2 }), from: [76, 22], msg: () => 'Comando: Gata cu radarele. Înapoi la barcă!' }] },

  { id: 'piete', name: 'Orașul tăcut', land: 'oras', n: 64, seed: 3, ban: NOAIR,
    brief: 'Portul Vechi a fost un oraș pe malul mării. Acum Consorțiul își ține oamenii în blocuri. Ocupă cele trei piețe, câte treizeci de secunde fiecare, apoi respinge contraatacul.', tip: 'Infanteria trece prin curți, tancurile rămân pe străzi. O piață se ocupă doar când nu mai e niciun inamic în ea.',
    won: 'Orașul e liber. Sub piața centrală se aude un zumzet: pompele sunt aproape.', lost: 'Ne-au scos din oraș.',
    setup(k) { for (const v of [22, 42]) k.dry(v, v, 5); const [x, y] = k.home(0); for (const [t, a, b] of [['moara', -5, 0], ['moara', -5, 3], ['salina', 4, 4], ['cazarma', 0, -5], ['santier', 5, -3]]) k.b(t, 0, x + a, y + b); k.u('culegator', 0, x + 8, y + 5); k.squad('asalt', 3, 0, x + 4, y - 7); k.squad('scafandru', 4, 0, x + 4, y - 7); k.u('cuirasat', 0, x + 8, y - 4); k.salt(4000);
      const g = (a, b, L) => { for (const t in L) k.squad(t, L[t], 1, a, b); }; g(22, 22, { scafandru: k.n(6), mitralior: k.n(2), harponier: k.n(3), cuirasat: k.n(1) }); g(42, 42, { scafandru: k.n(6), asalt: k.n(4), harponier: k.n(2), salupa: k.n(2) }); g(32, 32, { cuirasat: k.n(4), mitralior: k.n(3), harponier: k.n(5), scafandru: k.n(5) }); for (const [t, a, b] of [['moara', 54, 8], ['cazarma', 50, 9], ['turn', 35, 29], ['turn', 29, 27]]) k.b(t, 1, a, b); },
    ob: [{ t: 'Ocupă cele 3 piețe', k: 'take', zones: [[22, 22, 3.6], [42, 42, 3.6], [32, 32, 3.6]], sec: 30, st: 0 }, { t: 'Respinge contraatacul', k: 'kill', tag: 'contra', st: 1 }, { t: 'Comandamentul trebuie să reziste', k: 'keep', tag: 'hq' }],
    ev: [{ at: 4, msg: 'Cercetași: Trei piețe, trei garnizoane. Străzile sunt goale. Prea goale.' }, { at: 200, every: 110, wave: i => ({ scafandru: 3 + (i >> 1), asalt: 1 + (i >> 1), cuirasat: i > 1 ? i >> 1 : 0 }), from: [50, 12], msg: i => i ? '' : 'Cercetași: Vin întăriri din nord-est.' }, { stage: 1, wave: () => ({ cuirasat: 7, asalt: 7, scafandru: 8, harponier: 5, mitralior: 2 }), from: [52, 12], tag: 'contra', msg: () => 'Cercetași: Contraatac! Vin cu tot ce au spre centru!' }] },

  { id: 'cer', name: 'Cer curat', land: 'desert', n: 64, seed: 33,
    brief: 'Drumul spre Stația Zero trece pe sub două aerodromuri. Scoate din joc cele patru baterii antiaeriene, apoi lasă aviația să termine pistele.', tip: 'Bateriile antiaeriene nu trag la sol. Tancurile și obuzierele le deschid drumul bombardierelor.',
    won: 'Cerul e al nostru. Din avion, la nord, se vede un oraș fără nicio lumină. În afară de una.', lost: 'Aviația Consorțiului ne-a ras baza.',
    setup(k) { const [x, y] = k.home(0); for (const [t, a, b] of [['moara', -6, -2], ['moara', -6, 1], ['moara', -6, 4], ['salina', 4, 4], ['cazarma', -1, -6], ['santier', 5, -2], ['aerodrom', 3, -9], ['radar', -5, -6], ['aa', 9, -4], ['aa', 2, -5]]) k.b(t, 0, x + a, y + b); k.u('culegator', 0, x + 8, y + 5); k.u('culegator', 0, x + 9, y + 3); k.b('turn', 0, x + 7, y - 7); k.squad('cuirasat', 4, 0, x + 9, y - 9); k.squad('harponier', 4, 0, x + 9, y - 9); k.squad('scafandru', 4, 0, x + 9, y - 9); k.squad('elicopter', 2, 0, x + 2, y + 5); k.salt(5000);
      for (const [t, a, b, g] of [['aerodrom', 47, 7, 'pista'], ['aerodrom', 54, 18, 'pista'], ['aa', 42, 14, 'aa'], ['aa', 46, 23, 'aa'], ['aa', 52, 14, 'aa'], ['aa', 51, 5, 'aa'], ['moara', 57, 5], ['moara', 57, 9], ['moara', 57, 13], ['cazarma', 53, 9], ['moara', 60, 13], ['turn', 41, 17], ['turn', 44, 20], ['turn', 43, 25], ['turn', 40, 12], ['turn', 50, 17]]) k.b(t, 1, a, b, g ? { tag: g } : {}); const g = (a, b, L) => { for (const t in L) k.squad(t, L[t], 1, a, b); }; g(43, 18, { scafandru: k.n(6), harponier: k.n(5), cuirasat: k.n(3) }); g(46, 26, { asalt: k.n(4), mitralior: k.n(2), cuirasat: k.n(2) }); g(50, 11, { scafandru: k.n(5), harponier: k.n(3), cuirasat: k.n(4) }); g(32, 32, { scafandru: k.n(5), harponier: k.n(2), salupa: 2 }); },
    ob: [{ t: 'Distruge cele 4 baterii antiaeriene', k: 'kill', tag: 'aa', st: 0 }, { t: 'Distruge cele 2 aerodromuri', k: 'kill', tag: 'pista', st: 1 }, { t: 'Comandamentul trebuie să reziste', k: 'keep', tag: 'hq' }],
    ev: [{ at: 4, msg: 'Piloți: Decolăm când cad bateriile. Până atunci e sinucidere.' }, { at: 150, every: 140, wave: i => ({ elicopter: 1 + (i >> 1) }), from: [52, 12], msg: i => i ? '' : 'Radar: Elicoptere inamice spre bază!' }, { at: 220, every: 140, wave: i => ({ scafandru: 3 + i, cuirasat: 1 + (i >> 1), asalt: i }), from: [46, 16] }, { stage: 1, msg: () => 'Piloți: Bateriile tac. Rândul nostru!' }] },

  { id: 'zero', name: 'Stația Zero', land: 'oras', n: 96, seed: 12, bots: [1],
    brief: 'Aici se termină conductele. Patru stații de pompare sunt ascunse prin oraș, iar peste treizeci de minute Consorțiul le sigilează și apa rămâne jos pentru totdeauna. Oprește-le, apoi dărâmă Comandamentul.', tip: 'Ai toate armele. Ia pompele pe rând, din margine, și nu lăsa baza goală.',
    won: 'Pompele s-au oprit. Întâi a fost liniște, apoi un vuiet din adânc. Apa se întoarce. Strânge baza, comandante: mâine aici va fi din nou mare.', lost: 'Consorțiul a sigilat stațiile. Apa rămâne jos.',
    setup(k) { const [x, y] = k.home(0); for (const [t, a, b] of [['moara', -6, -2], ['moara', -6, 1], ['moara', -6, 4], ['salina', 5, 4], ['cazarma', -1, -6], ['santier', 5, -3], ['turn', 9, -5], ['turn', 3, -8]]) k.b(t, 0, x + a, y + b); k.u('culegator', 0, x + 9, y + 5); k.u('culegator', 0, x + 9, y + 3); k.squad('cuirasat', 3, 0, x + 10, y - 8); k.squad('asalt', 3, 0, x + 8, y - 8); k.squad('harponier', 3, 0, x + 8, y - 8); k.salt(6000);
      { const [u, v] = k.home(1, 'hq2'); for (const [t, a, b] of [['moara', 4, -5], ['moara', 4, -2], ['moara', 4, 1], ['moara', 1, -6], ['salina', -6, 4], ['cazarma', -5, -1], ['santier', 0, 4], ['aerodrom', -7, -7], ['turn', -7, 8], ['turn', -9, 3], ['turn', 3, 9], ['turn', -4, 9], ['aa', -3, -3]]) k.b(t, 1, u + a, v + b); k.squad('cuirasat', k.n(4), 1, u - 6, v + 7); k.squad('harponier', k.n(4), 1, u - 6, v + 7); k.squad('asalt', k.n(4), 1, u - 6, v + 7); } for (const [a, b] of [[36, 36], [60, 60], [24, 16], [70, 34]]) { k.b('moara', 1, a, b, { tag: 'pompa' }); k.b('turn', 1, a + 3, b + 2); k.b('turn', 1, a - 2, b + 3); for (const [t, n] of [['scafandru', 5], ['harponier', 4], ['mitralior', 2], ['cuirasat', 2]]) for (const u of k.squad(t, k.n(n), 1, a + 1, b + 4)) u.guard = 1; } },
    ob: [{ t: 'Oprește cele 4 stații de pompare', k: 'kill', tag: 'pompa', st: 0 }, { t: 'Distruge Comandamentul Consorțiului', k: 'kill', tag: 'hq2', st: 1 }, { t: 'Termină înainte să sigileze stațiile', k: 'before', sec: 1800 }, { t: 'Comandamentul tău trebuie să reziste', k: 'keep', tag: 'hq' }],
    ev: [{ at: 4, msg: 'Statul-major: Patru pompe, un Comandament, treizeci de minute. Noroc.' }, { at: 1200, msg: 'Statul-major: Mai sunt zece minute!' }, { at: 1620, msg: 'Statul-major: Trei minute până sigilează!' }, { stage: 1, wave: () => ({ cuirasat: 3, elicopter: 2 }), from: [80, 16], msg: () => 'Statul-major: Pompele tac. Acum Comandamentul lor!' }] },
];
export const misOf = id => MIS.find(m => m.id === id);

// uneltele cu care o misiune așază oameni și clădiri pe hartă
function kit(g) {
  const s = g.s, f = HARD[s.level], N = s.n, free = (x, y) => { x = Math.max(1, Math.min(N - 2, x)); y = Math.max(1, Math.min(N - 2, y)); return g.nearFree(x, y, x, y); };
  const k = {
    n: v => Math.max(1, Math.round(v * f)), salt: v => { s.p[0].salt = Math.round(v * { usor: 1.5, normal: 1.15, greu: 1 }[s.level]); }, lv: (o, t, l) => { s.p[o].lv[t] = l; for (const e of g.list(o, t)) e.hp = g.d(e).hp; },
    b(t, o, x, y, x2) { const w = BUILDINGS[t].w; if (s.city) s.city = s.city.filter(([a, b, q]) => { const r = /^(blo|blr|cas|car|tur|fan)/.test(q) ? 1 : .5; const hit = a + r > x - 1 && a - r < x + w + 1 && b + r > y - 1 && b - r < y + w + 1; if (hit) for (let j = Math.floor(b - r); j < b + r; j++) for (let i = Math.floor(a - r); i < a + r; i++) if (i >= 0 && j >= 0 && i < N && j < N) s.terr[j * N + i] = 0; return !hit; });
      for (let j = -1; j <= w; j++) for (let i = -1; i <= w; i++) { const c = (y + j) * N + x + i; if (x + i < 0 || y + j < 0 || x + i >= N || y + j >= N) continue; s.terr[c] = 0; s.salt[c] = s.saltMax[c] = 0; } const e = g.addBuilding(t, o, x, y); e.born = -99; Object.assign(e, x2); g.afterBuildings(); return e; },
    dry(x, y, r) { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const c = (y + j) * N + x + i; if (s.terr[c] === 2 && Math.hypot(i, j) <= r + .5) s.terr[c] = 0; } },
    home(o, tag = 'hq') { const [x, y] = s.start[o]; k.b('far', o, x - 1, y - 1, { tag }); return [x, y]; },
    u(t, o, x, y, x2) { const [a, b] = free(x, y), e = g.addUnit(t, o, a, b); Object.assign(e, x2); return e; },
    squad(t, n, o, x, y, x2) { const L = []; for (let i = 0; i < n; i++) { const a = g.rnd() * 6.283, r = .5 + g.rnd() * 2; L.push(k.u(t, o, x + Math.cos(a) * r, y + Math.sin(a) * r, x2)); } return L; },
    patrol(t, n, a, b) { const L = k.squad(t, n, 1, ...a); g.cmd(1, { t: 'patrol', ids: L.map(e => e.id), x: b[0], y: b[1] }); },
  }; return k;
}
export function startMission(g) {
  const M = misOf(g.s.m.id), m = g.s.m; g.s.p[0].ban = M.ban || []; g.afterBuildings(); M.setup(kit(g)); if (M.nobase) g.s.p[0].salt = 0; m.st = 0; m.ob = M.ob.map(o => ({ s: 0, n: tagged(g, o.tag).length, p: o.zones ? o.zones.map(() => 0) : 0 })); m.ob.forEach((q, i) => { q.of = q.n; if (M.ob[i].k === 'reach') q.n = 0; }); m.ev = M.ev.map(() => 0);
}
export const tagged = (g, tag) => tag ? g.s.ents.filter(e => e.tag === tag) : [];
const within = (e, z) => Math.hypot(e.x - z[0], e.y - z[1]) <= z[2];

export function runMission(g) { // de două ori pe secundă
  const s = g.s, m = s.m, M = misOf(m.id), T = s.tick / TPS, k = kit(g), end = (o, why) => { s.over = o; m.why = why; g.events.push({ k: 'over', o }); };
  M.ev.forEach((e, i) => { // evenimente: mesaje și valuri
    const n = m.ev[i]; if (e.every ? T < e.at + n * e.every || (e.to && T > e.to) : n || !(e.at !== undefined ? T >= e.at : e.stage !== undefined ? m.st >= e.stage : e.when(g))) return; m.ev[i]++;
    const t = typeof e.msg === 'function' ? e.msg(n) : e.msg; if (t) g.events.push({ k: 'msg', t }); if (!e.wave) return;
    const [x, y] = Array.isArray(e.from[0]) ? e.from[n % e.from.length] : e.from, L = e.wave(n); for (const q in L) if (L[q]) k.squad(q, k.n(L[q]), 1, x, y, { hunt: 1, ...(e.tag && { tag: e.tag }) });
    if (e.tag) M.ob.forEach((o, j) => { if (o.tag === e.tag) m.ob[j].n = m.ob[j].of = tagged(g, e.tag).length; });
  });
  const mine = s.ents.filter(e => !e.o); for (const u of s.ents) if (u.hunt && u.ord === 'idle' && !u.tgt) { // valurile caută ce a mai rămas
    let b = null, bd = 1e9; for (const e of mine) { if (e.type === 'comando') continue; const d = Math.hypot(e.x - u.x, e.y - u.y) - (e.b ? 6 : 0); if (d < bd) { bd = d; b = e; } } if (b) g.cmd(u.o, { t: 'amove', ids: [u.id], x: b.x, y: b.y }); }
  let open = 0; for (let i = 0; i < M.ob.length; i++) {
    const o = M.ob[i], q = m.ob[i]; if (q.s || (o.st !== undefined && o.st > m.st)) continue; const L = tagged(g, o.tag); let done = false;
    if (o.k === 'kill') { q.n = L.length; done = !L.length; }
    else if (o.k === 'build') { q.n = Object.entries(o.of).filter(([t, n]) => g.list(0, t).length >= n).length; q.of = Object.keys(o.of).length; done = q.n === q.of; }
    else if (o.k === 'reach') { q.n = L.filter(e => within(e, o.zone)).length; q.of = o.need === 'all' ? Math.max(1, L.length) : o.need; done = q.n >= q.of; if (L.length < (o.need === 'all' ? 1 : o.need)) return end(1, i); }
    else if (o.k === 'take') { o.zones.forEach((z, j) => { if (q.p[j] >= o.sec) return; const I = s.ents.filter(e => !e.b && !(UNITS[e.type].air) && within(e, z)); if (I.some(e => !e.o) && !I.some(e => e.o)) { q.p[j] = Math.min(o.sec, q.p[j] + .5); if (q.p[j] >= o.sec) g.events.push({ k: 'taken', x: z[0], y: z[1] }); } }); q.n = q.p.filter(p => p >= o.sec).length; q.of = o.zones.length; done = q.n === q.of; }
    else if (o.k === 'hold') { q.n = Math.max(0, Math.ceil(o.sec - T)); done = !q.n; }
    else if (o.k === 'before') { q.n = Math.max(0, Math.ceil(o.sec - T)); if (!q.n) return end(1, i); continue; }
    else if (o.k === 'keep') { if (L.length < (o.need || 1)) return end(1, i); continue; }
    if (done) { q.s = 1; g.events.push({ k: 'ob', i }); } else open++;
  }
  if (!mine.length) return end(1, -1); if (open) return;
  if (M.ob.some(o => o.st > m.st)) m.st++; else { M.ob.forEach((o, i) => { m.ob[i].s = 1; }); end(0, -1); }
}
