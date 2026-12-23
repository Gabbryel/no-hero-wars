// Legătura cu Firebase: intrarea prin Google și un singur document pentru fiecare jucător (jucatori/<uid>).
const V = '13.5.1', SDK = f => `https://www.gstatic.com/firebasejs/${V}/firebase-${f}.js`;

export async function connect(config, onUser) {
  const [A, U, F] = await Promise.all(['app', 'auth', 'firestore-lite'].map(f => import(SDK(f))));
  const app = A.initializeApp(config), auth = U.getAuth(app), db = F.getFirestore(app), doc = () => F.doc(db, 'jucatori', auth.currentUser.uid);
  auth.languageCode = 'ro';
  U.onAuthStateChanged(auth, u => onUser(u && { id: u.uid, name: u.displayName || u.email || 'jucător' }));
  const google = () => new U.GoogleAuthProvider();
  return {
    enter: () => U.signInWithPopup(auth, google()),
    leave: () => U.signOut(auth),
    // citește documentul și scrie ce întoarce `f`, fără ca alt calculator să se poată strecura între ele
    change: f => F.runTransaction(db, async t => { const d = doc(), s = await t.get(d), n = await f(s.exists() ? s.data() : null); if (n) t.set(d, n); }),
    // Firebase cere o intrare recentă înainte de ștergerea contului; o cerem întâi, ca să nu rămână contul pe jumătate șters
    async erase() { await U.reauthenticateWithPopup(auth.currentUser, google()); await F.deleteDoc(doc()); await U.deleteUser(auth.currentUser); },
  };
}
