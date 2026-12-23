// Face bucățile de sol în fundal, ca jocul să nu se oprească. Primește lumea o dată, apoi cereri de bucăți.
import { ground } from './sol.js';
let W = null, id = 0;
onmessage = ({ data: m }) => { if (m.W) { W = m.W; id = m.id; return; } if (m.id !== id) return; const D = ground(W, m.x, m.y, m.s); postMessage({ id, x: m.x, y: m.y, s: m.s, D }, [D.buffer]); };
