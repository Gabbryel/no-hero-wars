// Toate cifrele de echilibru ale jocului. Distanțe în celule, timpi în secunde.
export let N = 64;        // latura hărții, în celule; o schimbă doar resize(), la începutul unei partide
export const resize = n => { N = n; };
export const TPS = 20;    // pași de simulare pe secundă

export const SIZES = { mica: { name: 'Mică', n: 48 }, medie: { name: 'Medie', n: 64 }, mare: { name: 'Mare', n: 96 }, uriasa: { name: 'Uriașă', n: 128 } };
export const SIDES = [{ name: 'Albastru', color: '#2850e8' }, { name: 'Roșu', color: '#e82c18' }, { name: 'Galben', color: '#f0a800' }, { name: 'Violet', color: '#a030c8' }];

// vs.air lipsă sau 0: arma nu poate lovi în aer. rk: proiectilul e desenat și se aude ca o rachetă.
export const BUILDINGS = {
  far:     { name: 'Comandament',      w: 3, hp: 2000, cost: 0,    time: 1,  power: 20,  sight: 9, desc: 'Centrul bazei. Fără el nu mai poți construi clădiri.' },
  moara:   { name: 'Centrală',    w: 2, hp: 400,  cost: 300,  time: 8,  power: 100, sight: 5, needs: ['far'], desc: 'Produce curent. Fără curent, producția încetinește și turelele tac.' },
  salina:  { name: 'Rafinărie',   w: 3, hp: 900,  cost: 1200, time: 18, power: -30, sight: 6, needs: ['moara'], desc: 'Aici se descarcă minereul. Vine cu un camion.' },
  cazarma: { name: 'Cazarmă',   w: 2, hp: 600,  cost: 400,  time: 10, power: -15, sight: 6, needs: ['moara'], desc: 'Antrenează infanteria.' },
  santier: { name: 'Uzină',  w: 3, hp: 900,  cost: 1000, time: 16, power: -30, sight: 6, needs: ['salina'], desc: 'Construiește vehicule și le repară pe cele oprite lângă el.' },
  radar:   { name: 'Radar', w: 2, hp: 500,  cost: 800,  time: 12, power: -40, sight: 9, needs: ['salina'], radar: 20, spot: 9, cool: 90, desc: 'Arată pe hartă trupele și clădirile inamice din apropiere, chiar și neexplorate. Poate scana o zonă aleasă.' },
  turn:    { name: 'Turelă',     w: 1, hp: 520,  cost: 450,  time: 9,  power: -20, sight: 8, needs: ['cazarma'], desc: 'Apără baza cu două tunuri. Are nevoie de curent.',
             gun: { kind: 'harpoon', range: 7, dmg: 42, rof: 1.3, speed: 16, vs: { inf: .8, light: 1, heavy: 1, bld: .5 } } },
  aa:      { name: 'Rachete AA', w: 1, hp: 420,  cost: 500,  time: 9,  power: -20, sight: 9, needs: ['cazarma'], desc: 'Doboară avioane și elicoptere. Nu trage la sol. Are nevoie de curent.',
             gun: { kind: 'harpoon', rk: 1, range: 8.5, dmg: 52, rof: 1.5, speed: 15, vs: { air: 1 } } },
  aerodrom: { name: 'Aerodrom', w: 3, hp: 800,  cost: 1000, time: 16, power: -40, sight: 8, needs: ['santier'], pads: 4, desc: 'Construiește aviația. Are loc pentru 4 avioane, pe care le repară și le reîncarcă.' },
};

export const UNITS = {
  scafandru: { name: 'Pușcaș', at: 'cazarma', hp: 60, cost: 100, time: 4, speed: 1.7, r: .2, armor: 'inf', sight: 6, turn: 12,
    desc: 'Ieftin și bun contra infanteriei.',
    gun: { kind: 'mg', range: 4, dmg: 7, rof: .5, vs: { inf: 1, light: .5, heavy: .2, bld: .25, air: .4 } } },
  harponier: { name: 'Rachetist', at: 'cazarma', hp: 70, cost: 250, time: 7, speed: 1.4, r: .2, armor: 'inf', sight: 6.5, turn: 12,
    desc: 'Străpunge vehicule și doboară aparate de zbor. Slab contra infanteriei.',
    gun: { kind: 'harpoon', rk: 1, range: 5.5, dmg: 38, rof: 2.2, speed: 14, vs: { inf: .25, light: 1, heavy: 1, bld: .6, air: 1 } } },
  asalt: { name: 'Asalt', at: 'cazarma', hp: 165, cost: 200, time: 5, speed: 1.8, r: .23, armor: 'inf', sight: 6, turn: 12, pref: { bld: 0, turn: -1 },
    desc: 'Infanterie grea: rezistă mult, intră în față și dărâmă clădiri de aproape.',
    gun: { kind: 'mg', range: 1.8, dmg: 14, rof: .5, vs: { inf: 1, light: .6, heavy: .14, bld: 1.3 } } },
  mitralior: { name: 'Mitralior', at: 'cazarma', hp: 75, cost: 300, time: 7, speed: 1.25, r: .21, armor: 'inf', sight: 6.5, turn: 9,
    desc: 'Seceră grupurile de infanterie. Aproape inutil contra clădirilor și tancurilor.',
    gun: { kind: 'mg', range: 5, dmg: 8, rof: .2, splash: .7, vs: { inf: 1.2, light: .5, heavy: .12, bld: .12, air: .4 } } },
  comando: { name: 'Comando', at: 'cazarma', tech: 'santier', hp: 90, cost: 700, time: 13, speed: 2, r: .2, armor: 'inf', sight: 7, turn: 14, stealth: 3, pref: { bld: -4, turn: -6, inf: 8 },
    desc: 'Nevăzut până la 3 celule de inamic. Aruncă în aer clădiri dintr-o lovitură, dar moare ușor.',
    gun: { kind: 'charge', range: .9, dmg: 650, rof: 5, speed: 3, vs: { inf: .1, light: .3, heavy: .3, bld: 1 } } },
  salupa: { name: 'Blindată', at: 'santier', hp: 190, cost: 500, time: 9, speed: 3.2, r: .36, armor: 'light', sight: 8, turn: 5, turret: true, pref: { culegator: -3 },
    desc: 'Rapidă, bună la recunoaștere și la vânat camioane.',
    gun: { kind: 'mg', range: 4.5, dmg: 10, rof: .3, vs: { inf: 1.2, light: .6, heavy: .25, bld: .25, air: .5 } } },
  cuirasat: { name: 'Tanc', at: 'santier', hp: 420, cost: 900, time: 14, speed: 1.9, r: .46, armor: 'heavy', sight: 7, turn: 2.6, turret: true, pref: { turn: -2 },
    desc: 'Vehiculul greu de linie, bun la aproape orice.',
    gun: { kind: 'shell', range: 5, dmg: 48, rof: 1.7, speed: 13, splash: .7, vs: { inf: .5, light: 1, heavy: 1, bld: .8 } } },
  mortar: { name: 'Obuzier', at: 'santier', hp: 160, cost: 1100, time: 17, speed: 1.5, r: .42, armor: 'light', sight: 7, turn: 2.4, pref: { bld: 0, turn: -3 },
    desc: 'Bate foarte departe și dărâmă clădiri. Nu trage de aproape.',
    gun: { kind: 'mortar', range: 10, min: 3, dmg: 80, rof: 4.5, speed: 8, splash: 1.7, vs: { inf: 1, light: .6, heavy: .5, bld: 1.5 } } },
  transportor: { name: 'Transportor', at: 'santier', hp: 380, cost: 1100, time: 15, speed: 2.6, r: .46, armor: 'light', sight: 7, turn: 3.4, turret: true, cargo: 4,
    desc: 'Când începe lupta, coboară două valuri de câte doi soldați de asalt.',
    gun: { kind: 'mg', range: 4.5, dmg: 9, rof: .3, vs: { inf: 1.2, light: .5, heavy: .2, bld: .25, air: .4 } } },
  atelier: { name: 'Atelier', at: 'santier', hp: 220, cost: 700, time: 12, speed: 2, r: .44, armor: 'light', sight: 5, turn: 3, heal: 3.5,
    desc: 'Vindecă trupele și repară vehiculele din jur. Stă în spatele luptei. Nu are armă.' },
  elicopter: { name: 'Elicopter', at: 'aerodrom', hp: 230, cost: 1200, time: 15, speed: 3.4, r: .5, armor: 'air', air: 1, alt: 1.5, sight: 8, turn: 4, pref: { turn: 1, bld: 5 },
    desc: 'Zboară peste orice și trage rachete în vehicule. Se teme de Rachetiști și de Rachete AA.',
    gun: { kind: 'harpoon', rk: 1, range: 5, dmg: 28, rof: 1, speed: 12, vs: { inf: .6, light: 1, heavy: .9, bld: .5, air: .4 } } },
  vanator: { name: 'Vânător', at: 'aerodrom', hp: 180, cost: 900, time: 13, speed: 6.5, r: .5, armor: 'air', air: 1, plane: 1, alt: 2.3, sight: 9, turn: 2.6, ammo: 6, pref: { air: -12, bld: 9, turn: 9 },
    desc: 'Avion rapid. Ridicat de pe Aerodrom, interceptează singur aparatele inamice din apropiere.',
    gun: { kind: 'harpoon', rk: 1, range: 5.5, dmg: 42, rof: .6, speed: 17, vs: { air: 1, inf: .3, light: .5, heavy: .3, bld: .15 } } },
  bombardier: { name: 'Bombardier', at: 'aerodrom', hp: 300, cost: 1500, time: 20, speed: 4.4, r: .7, armor: 'air', air: 1, plane: 1, alt: 2.6, sight: 7, turn: 1.7, ammo: 4, pref: { bld: -2, turn: -3, inf: 4 },
    desc: 'Aruncă patru bombe grele, apoi se întoarce la Aerodrom să reîncarce. Bun contra clădirilor.',
    gun: { kind: 'bomb', range: .8, dmg: 120, rof: .22, speed: 4, splash: 1.5, vs: { inf: 1, light: .8, heavy: .7, bld: 1.3 } } },
  radmob: { name: 'Radar mobil', at: 'santier', tech: 'radar', hp: 200, cost: 800, time: 12, speed: 2.1, r: .44, armor: 'light', sight: 10, turn: 3, radar: 14, spot: 7,
    desc: 'Vede departe, simte inamicii prin ceață și descoperă comandourile. Nu are armă.' },
  culegator: { name: 'Camion', at: 'santier', hp: 500, cost: 900, time: 14, speed: 1.9, r: .46, armor: 'heavy', sight: 5, turn: 3,
    desc: 'Adună minereu și îl duce singur la rafinărie.', cap: 500 },
};

export const LEVELS = {
  usor:   { name: 'Ușor',   eco: .5,   first: 330, wave: 4, grow: 1, gap: 140, army: 11, plan: 8, air: 0, aa: 1, up: 2, rich: 3500, desc: 'Primul atac vine după 5 minute și jumătate, iar adversarul primește cu jumătate mai puțin minereu.' },
  normal: { name: 'Normal', eco: 1,    first: 270, wave: 6, grow: 3, gap: 120, army: 22, plan: 12, air: 3, aa: 3, up: 3, rich: 1800, desc: 'Adversarul adună minereu în același ritm cu tine.' },
  greu:   { name: 'Greu',   eco: 1.35, first: 180, wave: 8, grow: 4, gap: 75, army: 45, plan: 17, air: 6, aa: 4, up: 3, rich: 1100, desc: 'Atacă devreme și primește cu 35% mai mult minereu.' },
};

// Îmbunătățiri: trei niveluri. Clădirile se îmbunătățesc una câte una, unitățile pe tip (și cele deja făcute).
// Fiecare nivel e o piesă anume, cu nume și efect propriu: [nume, ce face, cum schimbă cifrele]. Pe lângă ea: +10% viață la unități, +25% la clădiri.
// res: cât din daune mai trece, pe fel de armă (mg gloanțe, rk rachete, shell proiectile, bomb bombe); salvo: lovituri pe foc; burn: daune pe secundă cât arde ținta.
export const MAXLV = 3;
const G = (e, o) => Object.assign(e.gun, o), V = (e, o) => Object.assign(e.gun.vs = { ...e.gun.vs }, o), RES = (e, o) => { e.res = { ...e.res }; for (const k in o) e.res[k] = (e.res[k] ?? 1) * o[k]; };
export const UPG = {
  scafandru: [['Vestă antiglonț', 'gloanțele fac cu 40% mai puține daune', e => RES(e, { mg: .6 })], ['Grenade antitanc', 'daune duble și mai mult la vehicule și clădiri', e => V(e, { light: 1, heavy: .55, bld: .6 })]],
  harponier: [['Lunetă', 'bate cu 1,2 celule mai departe', e => { G(e, { range: e.gun.range + 1.2 }); e.sight += 1.5; }], ['Lansator dublu', 'trage două rachete la fiecare foc', e => G(e, { salvo: 2, dmg: e.gun.dmg * .7 })]],
  asalt: [['Scut balistic', 'gloanțele fac cu 45% mai puține daune', e => RES(e, { mg: .55 })], ['Explozibil de geniu', 'dărâmă clădiri de două ori mai repede și aleargă cu 20% mai iute', e => { V(e, { bld: e.gun.vs.bld * 2 }); e.speed *= 1.2; }]],
  mitralior: [['Trepied', 'bate cu o celulă mai departe', e => G(e, { range: e.gun.range + 1 })], ['Gloanțe perforante', 'rănește și vehiculele, iar rafala prinde o zonă mai lată', e => { V(e, { light: 1, heavy: .4 }); e.gun.splash += .3; }]],
  comando: [['Costum de camuflaj', 'e văzut abia de la 2 celule', e => { e.stealth -= 1; }], ['Amorsă rapidă', 'pune încărcătura de două ori mai des, cu 35% mai puternică', e => G(e, { rof: 2.5, dmg: e.gun.dmg * 1.35 })]],
  salupa: [['Plăci laterale', 'gloanțele și rachetele fac cu 30% mai puține daune', e => RES(e, { mg: .7, rk: .7 })], ['Post de observare', 'vede cu 3 celule mai departe și simte inamicii prin ceață', e => { e.sight += 3; e.radar = 11; e.spot = 4; }]],
  cuirasat: [['Blindaj reactiv', 'rachetele fac cu 45% mai puține daune', e => RES(e, { rk: .55 })], ['Încărcător automat', 'trage cu 45% mai des', e => G(e, { rof: e.gun.rof / 1.45 })]],
  transportor: [['Compartiment lung', 'cele construite de acum duc 6 soldați', e => { e.cargo += 2; }], ['Blindaj compozit', 'rachetele și proiectilele fac cu 35% mai puține daune', e => RES(e, { rk: .65, shell: .65 })]],
  mortar: [['Țeavă lungă', 'bate cu 2 celule mai departe', e => G(e, { range: e.gun.range + 2 })], ['Obuze incendiare', 'ce lovesc arde încă 5 secunde', e => G(e, { burn: 9 })]],
  atelier: [['Echipă de intervenție', 'repară și vindecă cu 60% mai repede', e => { e.mend = 1.6; }], ['Macara', 'ajunge cu 2 celule mai departe și repară și clădirile', e => { e.heal += 2; e.crane = 1; }]],
  radmob: [['Antenă înaltă', 'simte inamicii de la 6 celule în plus', e => { e.radar += 6; e.spot += 2; }], ['Bruiaj', 'inamicii la mai puțin de 7 celule trag cu 25% mai rar', e => { e.jam = 7; }]],
  culegator: [['Benă mare', 'duce cu 40% mai mult minereu', e => { e.cap *= 1.4; }], ['Cabină blindată', 'orice armă îi face cu 35% mai puține daune, iar mersul e cu 20% mai iute', e => { RES(e, { mg: .65, rk: .65, shell: .65, bomb: .65, mortar: .65 }); e.speed *= 1.2; }]],
  elicopter: [['Blindaj de burtă', 'gloanțele fac cu 45% mai puține daune', e => RES(e, { mg: .55 })], ['Rampe duble', 'lansează câte două rachete', e => G(e, { salvo: 2, dmg: e.gun.dmg * .7 })]],
  vanator: [['Rachete în plus', 'duce 9 rachete în loc de 6', e => { e.ammo += 3; }], ['Radar de vânătoare', 'țintește cu 2 celule mai departe și lovește cu 25% mai tare', e => G(e, { range: e.gun.range + 2, dmg: e.gun.dmg * 1.25 })]],
  bombardier: [['Contramăsuri', 'rachetele fac cu 45% mai puține daune', e => RES(e, { rk: .55 })], ['Bombe grele', 'explozii mai late și cu 30% mai puternice', e => G(e, { splash: e.gun.splash + .7, dmg: e.gun.dmg * 1.3 })]],
  far: [['Birou de proiectare', 'clădirile se ridică cu 20% mai repede; deschide nivelul 3 la restul bazei', () => {}], ['Buncăr', 'orice armă îi face cu 30% mai puține daune; încă 20% la ritmul construcției', e => RES(e, { mg: .7, rk: .7, shell: .7, bomb: .7, mortar: .7, charge: .7 })]],
  moara: [['Turbină nouă', '+60 curent', e => { e.power += 60; }], ['Rețea protejată', 'încă +60 curent și dă curent întreg și când e avariată', e => { e.power += 60; e.grid = 1; }]],
  salina: [['Concasor', '+12% la minereul descărcat', () => {}], ['Rampă dublă', 'încă +12% și descarcă de două ori mai repede', e => { e.ramp = 2; }]],
  cazarma: [['Poligon', 'antrenează cu 25% mai repede; deschide nivelul 2 la infanterie', () => {}], ['Spital de campanie', 'vindecă soldații din jur de trei ori mai repede; deschide nivelul 3 la infanterie', e => { e.ward = 3; }]],
  santier: [['Linie de montaj', 'produce cu 25% mai repede; deschide nivelul 2 la vehicule', () => {}], ['Hală de reparații', 'repară vehiculele din jur de trei ori mai repede; deschide nivelul 3 la vehicule', e => { e.ward = 3; }]],
  aerodrom: [['Echipă de pistă', 'produce și reîncarcă cu 25% mai repede; deschide nivelul 2 la aviație', () => {}], ['Hangar tehnic', 'repară aparatele de trei ori mai repede; deschide nivelul 3 la aviație', e => { e.ward = 3; }]],
  radar: [['Antenă mare', 'bate cu 7 celule mai departe', e => { e.radar += 7; e.spot += 2; }], ['Analiză de semnal', 'scanează de două ori mai des și pe o zonă mai lată', e => { e.cool /= 2; e.scan = 10; }]],
  turn: [['Telemetru', 'bate și vede cu o celulă mai departe', e => { G(e, { range: e.gun.range + 1 }); e.sight += 1.5; }], ['Tunuri automate', 'trage cu 50% mai des', e => G(e, { rof: e.gun.rof / 1.5 })]],
  aa: [['Radar de tragere', 'bate cu 1,5 celule mai departe', e => { G(e, { range: e.gun.range + 1.5 }); e.sight += 2; }], ['Salvă', 'lansează câte două rachete', e => G(e, { salvo: 2, dmg: e.gun.dmg * .7 })]],
};
export const upName = (t, lv) => UPG[t][lv - 2][0];
export const upText = (t, lv) => `${UPG[t][lv - 2][0]}: ${UPG[t][lv - 2][1]}`;
export const upCost = (t, lv) => BUILDINGS[t] ? Math.round((t === 'far' ? 1800 : BUILDINGS[t].cost) * (lv === 2 ? .7 : 1.1) / 50) * 50 : Math.round((300 + UNITS[t].cost * 1.1) * (lv === 2 ? 1 : 1.8) / 50) * 50;
export const upTime = (t, lv) => BUILDINGS[t] ? (t === 'far' ? 20 : BUILDINGS[t].time) * (lv === 2 ? 1.2 : 1.8) : lv === 2 ? 25 : 45;
// Starea de sănătate: 0 întreg, 1 avariat (sub 60%), 2 critic (sub 30%). Cine e avariat merge, trage și produce mai slab.
export const COND = [{ inf: 'Teafăr', veh: 'Întreg', bld: 'Întreagă' }, { inf: 'Rănit', veh: 'Avariat', bld: 'Avariată' }, { inf: 'Grav rănit', veh: 'Critic', bld: 'Critică' }];
export const condOf = f => f > .6 ? 0 : f > .3 ? 1 : 2;
export const WORK = [1, .8, .5]; // cât mai produce o clădire
// ce pierde concret cine e avariat, pentru panou
export function condText(t, c, lv = 1) {
  if (!c) return ''; const d = BUILDINGS[t] || UNITS[t], L = [], p = Math.round((1 - WORK[c]) * 100);
  if (d.speed) L.push(`merge cu ${c > 1 ? 30 : 10}% mai încet`); if (d.gun) L.push(`trage cu ${c > 1 ? 29 : 11}% mai rar`); if (t === 'moara') L.push(lv > 2 ? 'dă totuși curent întreg' : `dă cu ${p}% mai puțin curent`); if (['far', 'cazarma', 'santier', 'aerodrom'].includes(t)) L.push(`lucrează cu ${p}% mai încet`); if (t === 'salina') L.push(`camioanele descarcă cu ${p}% mai încet`); if (d.radar) L.push(`bate cu ${c > 1 ? 35 : 10}% mai aproape`); if (d.heal) L.push(`repară cu ${p}% mai încet`);
  return L.join(', ');
}
const cache = {};
export function eff(t, lv = 1, c = 0) { // cifrele unui tip la un nivel și într-o stare date
  const d = BUILDINGS[t] || UNITS[t]; if (lv < 2 && !c) return d; const k = t + lv + c; if (cache[k]) return cache[k]; const e = { ...d, gun: d.gun && { ...d.gun } };
  e.hp = Math.round(d.hp * (1 + (BUILDINGS[t] ? .25 : .1) * (lv - 1))); for (let l = 2; l <= lv; l++) UPG[t][l - 2][2](e);
  if (c) { if (e.speed) e.speed *= [1, .9, .7][c]; if (e.gun) e.gun.rof *= [1, 1.12, 1.4][c]; if (e.power > 0 && !e.grid && t !== 'far') e.power *= WORK[c]; if (e.radar) e.radar *= [1, .9, .65][c]; if (e.mend || e.heal) e.mend = (e.mend || 1) * WORK[c]; }
  return cache[k] = e;
}
