// Contul de jucător: ține salvarea și progresul campaniei la fel pe toate calculatoarele. Fără interfață.
const zip = async (s, how) => { const b = await new Response(new Blob([s]).stream().pipeThrough(how)).arrayBuffer(); return new Uint8Array(b); };
export async function pack(text) { const b = await zip(text, new CompressionStream('gzip')); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); }
export async function unpack(code) { return new TextDecoder().decode(await zip(Uint8Array.from(atob(code), c => c.charCodeAt(0)), new DecompressionStream('gzip'))); }

// misiunile câștigate din ambele părți, fiecare la cea mai grea dificultate; ce nu e în joc se ignoră
export function mergeWon(a, b, missions, levels) {
  const out = {}; for (const m of missions) { const i = Math.max(levels.indexOf(a?.[m]), levels.indexOf(b?.[m])); if (i >= 0) out[m] = levels[i]; } return out;
}

// Ce facem cu partida salvată. here și there: { save, at }; base: ora ultimei salvări la care cele două erau la fel.
// 'same' nimic, 'push' trimite, 'pull' ia din cont, 'ask' s-a jucat separat în ambele părți și alege jucătorul
export function decide(here, there, base) {
  if (!there) return 'push';
  const h = here.at !== base, t = there.at !== base;
  if (here.save === there.save) return here.at === there.at ? 'same' : 'pull';
  if (!t) return 'push';
  if (!h) return 'pull';
  return !here.save ? 'pull' : !there.save ? 'push' : 'ask';
}

// io: { read() -> {save, at, won}, write({save, at}), writeWon(won), playing(), state(), setState(v), missions, levels, changed() }
export class Account {
  constructor(io) { this.io = io; this.user = null; this.link = null; this.ready = false; this.note = ''; this.other = null; this.job = null; }
  async open(connect, config) {
    try { this.link = await connect(config, u => this.seen(u)); } catch (e) { console.warn(e); this.note = 'Contul nu poate fi folosit acum. Jocul merge și fără el.'; }
    this.ready = !!this.link; this.io.changed();
  }
  async seen(u) {
    this.user = u; this.other = null;
    if (u) {
      const s = this.io.state();
      // pe calculatorul ăsta a jucat alt cont: partida și progresul lui nu trec în contul nou
      if (s && s.id !== u.id) { this.io.write({ save: null, at: 0 }); this.io.writeWon({}); }
      if (s?.id !== u.id) this.io.setState({ id: u.id, base: null });
      this.io.changed(); await this.sync();
    } else this.io.changed();
  }
  sync() { return this.job ||= this.run().finally(() => { this.job = null; }); }
  async run() {
    if (!this.user || !this.link) return false;
    const { io } = this, id = this.user.id; let done;
    try {
      await this.link.change(async d => {
        const L = io.read(), base = io.state()?.base ?? null, there = d && { save: d.save ? await unpack(d.save) : null, at: d.saveAt }, won = mergeWon(L.won, d?.won, io.missions, io.levels), act = decide(L, there, base), up = act === 'push';
        done = { act, there, won, at: L.at };
        if (!up && JSON.stringify(won) === JSON.stringify(mergeWon(d.won, null, io.missions, io.levels))) return null;
        return { v: 1, won, save: up ? L.save && await pack(L.save) : d.save, saveAt: up ? L.at : d.saveAt };
      });
    } catch (e) { console.warn(e); this.note = 'Nu am putut salva în cont. Încerc din nou peste un minut.'; io.changed(); return false; }
    if (this.user?.id !== id) return false;
    io.writeWon(mergeWon(io.read().won, done.won, io.missions, io.levels)); this.other = null; this.note = '';
    if (done.act === 'push') io.setState({ id, base: done.at });
    else if (done.act === 'pull' || done.act === 'ask') {
      // în timpul unei partide nu schimbăm nimic sub mâna jucătorului; alege la întoarcerea în meniu
      if (done.act === 'ask' || io.playing() || io.read().at !== done.at) { this.other = done.there.save ? done.there : null; this.note = this.other ? 'În cont este o altă partidă, jucată pe alt calculator.' : ''; }
      else { io.write(done.there); io.setState({ id, base: done.there.at }); }
    }
    io.changed(); return true;
  }
  // jucătorul alege între partida de aici și cea din cont
  take() { const o = this.other; this.io.write(o); this.io.setState({ id: this.user.id, base: o.at }); this.other = null; this.note = ''; this.io.changed(); }
  async keep() { this.io.setState({ id: this.user.id, base: this.other.at }); this.other = null; this.note = ''; this.io.changed(); await this.sync(); }
  async enter() { try { await this.link.enter(); } catch (e) { if (/popup-closed|cancelled/.test(e?.code)) return; console.warn(e); this.note = e?.code === 'auth/popup-blocked' ? 'Browserul a blocat fereastra de intrare. Permite ferestrele pentru pagina asta și apasă din nou.' : 'Intrarea în cont nu a mers. Încearcă din nou.'; this.io.changed(); } }
  // ieșirea golește calculatorul, dar numai după ce totul a ajuns în cont
  async leave() {
    if (this.other) { this.note = 'Alege întâi care partidă rămâne.'; return this.io.changed(); }
    if (this.job) await this.job; if (!await this.sync()) { this.note = 'Nu am putut salva în cont, așa că nu te-am scos. Încearcă din nou.'; return this.io.changed(); }
    if (this.other) return this.io.changed();
    try { await this.link.leave(); } catch (e) { console.warn(e); this.note = 'Ieșirea din cont nu a mers. Încearcă din nou.'; return this.io.changed(); }
    this.forget(); this.io.write({ save: null, at: 0 }); this.io.writeWon({}); this.io.changed();
  }
  // șterge contul și datele din el; ce e pe calculatorul ăsta rămâne
  async erase() { if (this.job) await this.job; try { await this.link.erase(); } catch (e) { console.warn(e); this.note = 'Contul nu a fost șters. Încearcă din nou.'; return this.io.changed(); } this.forget(); this.note = 'Contul și datele din el au fost șterse. Partida de pe calculatorul ăsta a rămas.'; this.io.changed(); }
  forget() { this.user = null; this.other = null; this.io.setState(null); }
}
