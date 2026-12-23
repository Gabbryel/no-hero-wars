// Vocile unităților: ce spune fiecare fel de trupă când e aleasă, primește un ordin, e grav lovită, e gata sau e îmbunătățită.
// Replicile sunt scrise pentru jocul acesta. Fișierele din voci/ sunt vorbite de o voce sintetică; dacă lipsesc, vorbește vocea românească a calculatorului, dacă are una.
import * as snd from './audio.js';
// a ales, m mers, t atac, r grav lovit, g gata, u îmbunătățit
export const VOCI = {
  scafandru: { a: ['Pușcaș, prezent!', 'Ordonați!', 'Arma e curată.'], m: ['Pornim!', 'Am înțeles!', 'În pas alergător!'], t: ['Foc!', 'Îi avem în cătare!', 'La atac!'], r: ['Suntem răniți!'], g: ['Pușcaș la raport!'], u: ['Echipament nou. Mulțumim!'] },
  harponier: { a: ['Rachetist aici.', 'Lansatorul e încărcat.', 'Caut blindate.'], m: ['Car lansatorul acolo.', 'Mă mut pe poziție.', 'E greu, dar ajung.'], t: ['Rachetă la drum!', 'Tancul acela e al meu!', 'Feriți spatele!'], r: ['Nu mai pot ține lansatorul!'], g: ['Rachetist, gata de tragere!'], u: ['Acum lovesc mai bine.'] },
  asalt: { a: ['Asaltul e gata!', 'Unde spargem?', 'Dați-mi o ușă!'], m: ['Fuga, fuga!', 'Intrăm!', 'Nu ne oprește nimeni!'], t: ['Dărâmăm tot!', 'Peste ei!', 'Spargeți zidul!'], r: ['Ne-au prins în deschis!'], g: ['Echipa de asalt a sosit!'], u: ['Așa da! Hai la treabă!'] },
  mitralior: { a: ['Mitraliera e pe poziție.', 'Banda e plină.', 'Spune-mi unde să trag.'], m: ['Strâng trepiedul.', 'Mut mitraliera.', 'Vin, vin, cântărește.'], t: ['Foc de acoperire!', 'Îi culc la pământ!', 'Nu ridică nimeni capul!'], r: ['Am rămas aproape singur!'], g: ['Mitralior, instalat!'], u: ['Bate mai bine ca nouă.'] },
  comando: { a: ['Vorbește încet.', 'Sunt în umbră.', 'Ce sărim în aer?'], m: ['Nu m-ai văzut.', 'Merg pe ocolite.', 'Fără zgomot.'], t: ['Pun încărcătura.', 'Zece secunde și nu mai e.', 'Noapte bună.'], r: ['M-au descoperit!'], g: ['Comando, infiltrat.'], u: ['Acum chiar nu mă mai vede nimeni.'] },
  salupa: { a: ['Blindata, motor pornit!', 'Avem viteză.', 'Drumul e liber?'], m: ['Calc-o!', 'Tăiem prin câmp!', 'Ajungem primii!'], t: ['Îi prindem din mers!', 'Turela, foc!', 'Trecem prin ei!'], r: ['Ne arde motorul!'], g: ['Blindata iese pe poartă!'], u: ['Merge ca unsă!'] },
  cuirasat: { a: ['Tancul e gata.', 'Echipaj la posturi.', 'Tunul e încărcat.'], m: ['Șenile înainte!', 'Înaintăm.', 'Nimic nu ne stă în cale.'], t: ['Țintă fixată. Foc!', 'Obuz pe țeavă!', 'Îi facem fier vechi!'], r: ['Blindajul a cedat!'], g: ['Tanc nou în linie!'], u: ['Oțel mai bun, tun mai bun.'] },
  transportor: { a: ['Transportul, vă ascult.', 'Avem locuri libere.', 'Rampa e jos.'], m: ['Țineți-vă bine!', 'Plecăm în cursă.', 'Vă duc eu.'], t: ['Mitraliera de pe turelă, foc!', 'Îi ținem la distanță!', 'Acoperim coborârea!'], r: ['Coborâți, nu mai ținem mult!'], g: ['Transportor, gata de îmbarcare!'], u: ['Acum e mai sigur la bord.'] },
  mortar: { a: ['Artileria ascultă.', 'Dați coordonatele.', 'Baterie pregătită.'], m: ['Schimbăm poziția.', 'Strângem tunul.', 'Mutăm bateria.'], t: ['Coordonate primite. Foc!', 'Vine ploaia!', 'Proiectil în aer!'], r: ['Bateria e lovită!'], g: ['Obuzier în poziție!'], u: ['Batem mai departe, lovim mai rău.'] },
  atelier: { a: ['Atelierul, spuneți.', 'Ce s-a stricat?', 'Am cheia la mine.'], m: ['Vin cu sculele.', 'Imediat ajung.', 'Lăsați-mi loc de lucru.'], t: ['Eu repar, nu trag.', 'Merg după ei.', 'Stau aproape de voi.'], r: ['Cine mă repară pe mine?'], g: ['Atelierul a deschis!'], u: ['Scule noi, în sfârșit!'] },
  radmob: { a: ['Radarul, recepție.', 'Ascult toate frecvențele.', 'Ecranul e curat.'], m: ['Mut antena.', 'Schimb unghiul.', 'Rămân pe recepție.'], t: ['Vă dau ținta.', 'Îi am pe ecran.', 'Contact confirmat.'], r: ['Pierdem semnalul!'], g: ['Radar mobil, conectat!'], u: ['Semnal mult mai clar.'] },
  culegator: { a: ['Camionul, zi-i, șefu!', 'Mai e loc în benă.', 'Tot la minereu?'], m: ['Hai că mergem.', 'Pun în viteză.', 'Sper că e asfalt.'], t: ['Eu sunt șofer, nu soldat!', 'Mai bine ocolesc.', 'Asta nu scrie în contract.'], r: ['Trag în mine! Ajutor!'], g: ['Camion nou, rezervor plin!'], u: ['Așa benă mai zic și eu!'] },
  elicopter: { a: ['Elicopterul, la ordin.', 'Rotorul e la turație.', 'Vedem tot de aici.'], m: ['Schimb direcția.', 'Zburăm jos.', 'Pe drum, peste copaci.'], t: ['Intru la atac!', 'Rachete libere!', 'Îi iau de sus!'], r: ['Pierdem ulei, pierdem înălțime!'], g: ['Elicopter, gata de decolare!'], u: ['Zboară altfel acum.'] },
  vanator: { a: ['Vânător pe frecvență.', 'Combustibil suficient.', 'Cerul e al nostru.'], m: ['Viraj confirmat.', 'Accelerez.', 'Schimb culoarul.'], t: ['Țintă aeriană blocată!', 'Rachetă lansată!', 'Sunt pe urma lui!'], r: ['Sunt lovit! Mă întorc!'], g: ['Vânător pe pistă!'], u: ['Radarul prinde tot.'] },
  bombardier: { a: ['Bombardierul, vă aude.', 'Trapele sunt închise.', 'Încărcătura e la bord.'], m: ['Curs nou.', 'Urcăm la altitudine.', 'Menținem formația.'], t: ['Deschid trapele!', 'Bombe la țintă!', 'Nu mai rămâne nimic acolo.'], r: ['Avem un motor în flăcări!'], g: ['Bombardier, armat și gata!'], u: ['Încărcătură mai grea la bord.'] },
};
// glasul fiecăruia, pentru vocea calculatorului: [înălțime, viteză]
const GLAS = { scafandru: [1.05, 1.15], harponier: [.85, 1], asalt: [1.2, 1.25], mitralior: [.7, .95], comando: [.8, .85], salupa: [1.15, 1.25], cuirasat: [.6, .92], transportor: [.9, 1.05], mortar: [.75, 1], atelier: [1.1, 1.05], radmob: [1.25, 1.05], culegator: [.95, 1.1], elicopter: [1, 1.15], vanator: [1.1, 1.2], bombardier: [.65, .95] };
const last = {}; let busy = 0, map = null, ro = null; const files = {};
fetch(new URL('../voci/voci.json', import.meta.url)).then(r => r.ok ? r.json() : null).then(m => { map = m; }).catch(() => {});
const S = window.speechSynthesis; const find = () => { ro = S.getVoices().find(v => /^ro/i.test(v.lang)) || null; }; if (S) try { find(); S.addEventListener('voiceschanged', find); } catch { /* fără voce */ }
const now = () => performance.now() / 1000;
// pri: 0 răspuns la clic, 1 veste importantă (așteaptă rândul celei dinainte, nu o taie)
export async function speak(type, what, pri = 0) {
  const L = VOCI[type]?.[what], t = now(); if (!L || snd.muted() || t < busy || (!pri && t - (last.any ?? -9) < .9) || (pri && t - (last[type + what] ?? -99) < 12)) return false;
  last.any = last[type + what] = t; const k = type + what; let i = Math.random() * L.length | 0; if (L.length > 1 && i === last['i' + k]) i = (i + 1) % L.length; last['i' + k] = i;
  if (map?.[type]) { const [at, len] = map[type][what][i]; busy = t + len + .1; const b = await (files[type] ||= snd.fetchSound(new URL(`../voci/${type}.mp3`, import.meta.url))); if (b && snd.talk(b, at, len)) return true; busy = 0; }
  if (S && ro) try { const u = new SpeechSynthesisUtterance(L[i]); u.voice = ro; u.lang = ro.lang; [u.pitch, u.rate] = GLAS[type]; u.volume = .9; busy = t + 3; u.onend = u.onerror = () => { busy = 0; }; S.speak(u); return true; } catch { /* rămâne sunetul obișnuit */ }
  return false;
}
export const hush = () => { try { S?.cancel(); } catch { /* nimic de oprit */ } busy = 0; };
