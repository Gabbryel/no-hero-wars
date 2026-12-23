// Solul: culorile celor patru peisaje și generatorul de bucăți de teren. Fără DOM, ca să ruleze și într-un worker (sol-lucrator.js).
export const CW = 48, CH = 36, TW = 256, TH = 192;
const MUD = [[134, 119, 104], [134, 119, 104], [120, 105, 92], [120, 105, 92], [148, 133, 116], [106, 94, 86], [142, 112, 98], [118, 120, 98]];
// sol: culoarea de bază; pete: cât se înmulțește pământul gol; fir: culoarea ierbii din pete; apa; mal; varf: ce stă pe stânca malului; rar: obiecte răzlețe; plante și pietre: ce crește în pâlcuri; harta: culorile hărții mici (sol, obstacol, apă)
export const LANDS = {
  iarna: { name: 'Iarnă', sol: [230, 216, 229], pete: [1, 1, 1], fir: [92, 98, 66], apa: [62, 98, 126], mal: [1, 1, 1], varf: [240, 230, 240], rar: .986, piatra: .84, plante: ['tree', 12], pietre: ['rock', 6], pietricele: ['#a89ca0', '#94887e', '#b8aab0'], umbra: '120,104,110', harta: [[222, 208, 220], [62, 82, 58], [70, 108, 134]] },
  desert: { name: 'Deșert', sol: [205, 176, 130], pete: [1.12, .88, .68], fir: [146, 124, 78], apa: [44, 118, 120], mal: [1.2, .96, .74], varf: null, rar: .975, piatra: .3, plante: ['cac', 6], pietre: ['rod', 6], pietricele: ['#a07a54', '#b8926a', '#8a6848'], umbra: '110,80,48', harta: [[200, 172, 126], [132, 88, 58], [44, 118, 120]] },
  padure: { name: 'Pădure', sol: [94, 110, 60], pete: [.86, .8, .7], fir: [74, 92, 44], apa: [50, 88, 100], mal: [.86, .86, .82], varf: [92, 108, 58], rar: .965, piatra: .93, plante: ['cop', 8, 'pin', 8], pietre: ['rom', 6], pietricele: ['#8c8a80', '#77756c', '#c8b84c'], umbra: '30,36,18', harta: [[104, 122, 70], [44, 66, 32], [50, 88, 100]] },
  oras: { name: 'Oraș', sol: [112, 116, 86], pete: [.92, .92, .92], fir: [84, 96, 58], apa: [54, 84, 88], mal: [1.05, 1.06, 1.04], varf: null, rar: 2, piatra: .97, plante: ['cop', 8], pietre: ['roc', 6], pietricele: ['#8e8a84', '#6e6a66', '#a49e94'], umbra: '40,40,38', harta: [[142, 140, 128], [60, 84, 44], [54, 84, 88]] },
  coasta: { name: 'Coastă', sol: [128, 138, 82], nisip: [216, 198, 156], pete: [1.12, 1.04, .88], fir: [112, 122, 66], apa: [38, 112, 136], mal: null, varf: null, rar: .975, piatra: .9, plante: ['pal', 6, 'pal', 6, 'cop', 8], pietre: ['roc', 6], pietricele: ['#e8dcc4', '#b8ac98', '#a89880'], umbra: '80,72,44', harta: [[150, 154, 100], [60, 86, 44], [38, 112, 136]] },
};

// zgomot neted dintr-un tabel
const R = new Float32Array(65536); { let s = 12345; for (let i = 0; i < 65536; i++) { s = Math.imul(s ^ s >>> 15, 2246822519) + 0x9E3779B9 | 0; R[i] = ((s ^ s >>> 13) >>> 0) / 4294967296; } }
export const hash = (x, y) => R[(x * 73 + y * 151 + (x * y & 255) * 7) & 65535];
export const noise = (x, y, k, o) => { x = x / k + o * 17; y = y / k + o * 31; const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a = (j & 255) << 8, b = (j + 1 & 255) << 8, c = i & 255, d = i + 1 & 255; return (R[a | c] * (1 - u) + R[a | d] * u) * (1 - v) + (R[b | c] * (1 - u) + R[b | d] * u) * v; };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

// lumea, atât cât îi trebuie solului; `W` se poate trimite unui worker
export function groundWorld(n, terr, roads, land) {
  const blur = k => { const o = new Float32Array(n * n); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = 0, w = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = Math.max(0, Math.min(n - 1, x + i)), Y = Math.max(0, Math.min(n - 1, y + j)), q = i && j ? .5 : i || j ? 1 : 2; w += q; if (terr[Y * n + X] === k) v += q; } o[y * n + x] = v / w; } return o; };
  let shore = null; if (LANDS[land].nisip) { // depărtarea până la apă, în celule, cel mult 9
    shore = new Float32Array(n * n).fill(9); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (terr[y * n + x] === 2) for (let j = -8; j <= 8; j++) for (let i = -8; i <= 8; i++) { const X = x + i, Y = y + j; if (X >= 0 && Y >= 0 && X < n && Y < n) { const d = Math.hypot(i, j), k = Y * n + X; if (d < shore[k]) shore[k] = d; } }
  }
  return { n, land, deep: blur(2), wood: blur(1), shore, roads: land === 'oras' ? [] : roads, terr: land === 'oras' ? Uint8Array.from(terr) : null, pave: land === 'oras' ? blur(3) : null };
}

// strada: asfalt cu crăpături, petice, linii, treceri de pietoni și trotuar; întoarce culoarea sau nimic. Peste apă rămâne ca pod.
const OUT = [0, 0, 0];
function street(W, x, y, wh, fine) {
  const N = W.n, cx = x / CW, cy = y / CH, t = W.terr[Math.min(N - 1, cy | 0) * N + Math.min(N - 1, cx | 0)]; if (t === 2) return null; const f = (v, k) => { let d = (v - N / 2) % 10; if (d > 5) d -= 10; if (d < -5) d += 10; return d * k; }, dx = f(cx, CW), dy = f(cy, CH), ax = Math.abs(dx) / CW, ay = Math.abs(dy) / CH, vs = ax < 1.24, hs = ay < 1.24; if (!vs && !hs) return null;
  const road = ax < .98 || ay < .98, n = noise(x, y, 26, 31), m = noise(x, y, 5, 32), wet = W.deep[Math.min(N - 1, cy | 0) * N + Math.min(N - 1, cx | 0)] > .05; let v;
  if (!road) { // trotuar din dale, cu bordură
    const e = Math.min(vs ? ax : 9, hs ? ay : 9) < 1.02 || (!vs || !hs) && Math.max(vs ? ax : 0, hs ? ay : 0) < 1.03, j = (vs && !hs ? ((y % 18) + 18) % 18 : ((x % 18) + 18) % 18) < 1; v = (e ? 176 : 146) + (n - .5) * 34 + (m - .5) * 18 + (wh - .5) * 10 - (j ? 34 : 0); if (wet) v += 22; OUT[0] = v; OUT[1] = v * .985; OUT[2] = v * .94; return OUT;
  }
  v = 74 + (n - .5) * 22 + (m - .5) * 10 + (wh - .5) * (fine ? 13 : 9); const cr = Math.abs(noise(x, y, 31, 33) - .5) < .006 + .006 * m, pa = noise(x, y, 44, 34) > .74; if (pa) v -= 13; if (cr) v -= 24;
  const X = ax < .98, Y = ay < .98, worn = noise(x, y, 11, 35) > .3; let mark = 0; if (worn) { if (X && !Y) { const q = ay * CH; if (ay > 1.24 && Math.abs(dx) < 1.6 && ((y % 30) + 30) % 30 < 16) mark = 1; else if (q > 46 && q < 60 && ((dx % 14) + 14) % 14 < 7) mark = 1; } else if (Y && !X) { const q = ax * CW; if (ax > 1.24 && Math.abs(dy) < 1.4 && ((x % 34) + 34) % 34 < 18) mark = 1; else if (q > 60 && q < 76 && ((dy % 12) + 12) % 12 < 6) mark = 1; } }
  if (mark) { OUT[0] = 172 + v * .3; OUT[1] = 168 + v * .3; OUT[2] = 146 + v * .3; return OUT; } const du = Math.max(0, noise(x, y, 70, 36) - .62) * 1.6; OUT[0] = v + (142 - v) * du; OUT[1] = v * 1.01 + (130 - v) * du; OUT[2] = v * 1.04 + (108 - v) * du; return OUT;
}

// o bucată de TW × TH pixeli de joc, cu `s` pixeli de imagine pe pixel de joc; întoarce RGBA
export function ground(W, tx, ty, s) {
  const { n: N, deep, wood, shore, roads } = W, L = LANDS[W.land], cold = W.land === 'iarna', w0 = TW * s, h0 = TH * s, D = new Uint8ClampedArray(w0 * h0 * 4), X0 = tx * TW, Y0 = ty * TH, [S0, S1, S2] = L.sol, [P0, P1, P2] = L.pete, [F0, F1, F2] = L.fir, [A0, A1, A2] = L.apa, M = L.mal, V = L.varf, B = L.nisip, fine = s > 1;
  const bl = (g, x, y) => { x = x / CW - .5; y = y / CH - .5; const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = i < 0 ? 0 : i >= N ? N - 1 : i, b = i + 1 < 0 ? 0 : i + 1 >= N ? N - 1 : i + 1, c = (j < 0 ? 0 : j >= N ? N - 1 : j) * N, d = (j + 1 < 0 ? 0 : j + 1 >= N ? N - 1 : j + 1) * N; return (g[c + a] * (1 - u) + g[c + b] * u) * (1 - v) + (g[d + a] * (1 - u) + g[d + b] * u) * v; };
  const near = roads.filter(([a, b, e, f]) => Math.min(a, e) < X0 + TW + 120 && Math.max(a, e) > X0 - 120 && Math.min(b, f) < Y0 + TH + 120 && Math.max(b, f) > Y0 - 120), hh = (x, y) => noise(x, y, 17, 15) * 19 + noise(x, y, 8, 16) * 9 + noise(x, y, 30, 17) * 17 + noise(x, y, 3.5, 19) * 2.4;
  const c0 = X0 / CW - 1 | 0, c1 = (X0 + TW) / CW + 1 | 0, r0 = Y0 / CH - 1 | 0, r1 = (Y0 + TH) / CH + 1 | 0, any = g => { for (let y = Math.max(0, r0); y <= Math.min(N - 1, r1); y++) for (let x = Math.max(0, c0); x <= Math.min(N - 1, c1); x++) if (g[y * N + x] > 0) return true; return false; }, hasW = any(deep), hasT = any(wood);
  for (let j = 0; j < h0; j++) for (let i = 0; i < w0; i++) {
    const x = X0 + i / s, y = Y0 + j / s, U = X0 * s + i, Q = Y0 * s + j, wh = R[(Q * 1637 + U * 31 + (U * Q & 1023)) & 65535], dp = hasW ? bl(deep, x, y) : 0; let r, g, b; if (W.terr) { const S = street(W, x, y, wh, fine); if (S) { const o = (j * w0 + i) * 4; D[o] = S[0]; D[o + 1] = S[1]; D[o + 2] = S[2]; D[o + 3] = 255; continue; } }
    const w = dp > .02 ? (.46 - dp) * 124 + (noise(x, y, 44, 11) - .5) * 30 + (noise(x, y, 17, 12) - .5) * 16 + (noise(x, y, 6, 18) - .5) * 5 : 199;
    if (w < (M ? -10 : 4)) { // apă cu valuri fine, mai deschisă la mal
      const n = noise(x, y, 40, 13), wv = Math.sin(x * .16 + y * .42 + 22 * n) + .5 * Math.sin(x * .37 - y * .21 + 14 * n), m = .84 + .24 * noise(x, y, 64, 14) + (wh - .5) * .05, k = Math.max(0, wv - .85) * .6;
      if (M) { const q = Math.max(0, 1 + (w + 10) / 34), f = w > -15 && noise(x, y, 5, 20) > .42 ? .7 : 0; r = (A0 + wv * 8 + k * 80 + q * 26) * m; g = (A1 + wv * 9 + k * 78 + q * 34) * m; b = (A2 + wv * 9 + k * 66 + q * 30) * m; r += (206 - r) * f; g += (222 - g) * f; b += (228 - b) * f; }
      else { const q = Math.max(0, Math.min(1, 1 + (w - 4) / 62)), e = w + (noise(x, y, 26, 24) - .5) * 14, f = (e > -5 ? .85 : Math.abs(e + 17) < 1.6 ? .5 : 0) * (.6 + .4 * noise(x, y, 5, 20)); r = (A0 + wv * 6 + k * 70 + q * q * 78) * m; g = (A1 + wv * 8 + k * 74 + q * 66) * m; b = (A2 + wv * 8 + k * 60 + q * 34) * m; r += (240 - r) * f; g += (246 - g) * f; b += (240 - b) * f; }
    } else if (M && w < 16) { // mal stâncos
      const h = hh(x, y), l = Math.max(0, Math.min(1.15, .5 - .36 * (hh(x + 1, y) - h) - .46 * (hh(x, y + 1) - h))), m = .92 + .1 * wh, sn = V ? Math.max(0, Math.min(1, (h - 26.5) * .55 + (l - .4))) : 0; r = (42 + 148 * l) * m * M[0]; g = (36 + 141 * l) * m * M[1]; b = (33 + 136 * l) * m * M[2]; if (sn) { const v = cold ? 1 : .8 + .4 * wh; r += (V[0] * v - r) * sn; g += (V[1] * v - g) * sn; b += (V[2] * v - b) * sn; }
    } else { // sol cu umbre moi, pete de pământ și iarbă
      const n1 = noise(x, y, 60, 1), n2 = noise(x, y, 15, 2), n3 = noise(x + 1.5, y + 2, 15, 2); let v = (n1 - .5) * 11 + (n2 - n3) * 52 + (wh - .5) * 5 + (noise(x, y, 4, 7) - .5) * 5; if (fine) v += (noise(x, y, 1.7, 23) - .5) * 5;
      let sand = 0; if (cold) { r = S0 + v; g = S1 + v * 1.05; b = S2 + v * .85; }
      else if (W.land === 'desert') { // dune: creste lungi, mai abrupte pe o parte
        const p = x * .06 + y * .21 + noise(x, y, 90, 25) * 13 + noise(x, y, 28, 26) * 2.2, q = p - Math.floor(p), a = Math.max(0, noise(x, y, 170, 27) * 1.5 - .3); v += (q < .78 ? q / .78 - .5 : (1 - q) / .22 - .5) * 17 * a; r = S0 + v * 1.1; g = S1 + v * 1.05; b = S2 + v * .9; }
      else { // iarbă: pete mari de nuanțe și fire fine; pe coastă trece în nisip spre apă
        const p = noise(x, y, 95, 25), t = (noise(x, y, 7, 26) - .5) * 20 + (noise(x, y, 2.6, 27) - .5) * 22 + (wh > .9 ? 14 : wh < .1 ? -12 : 0); v = v * .7 + t; r = S0 + v * .8 + (p - .5) * 46; g = S1 + v + (p - .5) * 26; b = S2 + v * .55 + (p - .5) * 14;
        if (shore) { const d = bl(shore, x, y) + (noise(x, y, 60, 28) - .5) * 3.4 + (noise(x, y, 9, 29) - .5) * 1.1 + (wh - .5) * .5; sand = Math.max(0, Math.min(1, (4.4 - d) * 1.3)); const z = v * .3 + (n2 - n3) * 30 + (n1 - .5) * 10; r += (B[0] + z - r) * sand; g += (B[1] + z - g) * sand; b += (B[2] + z - b) * sand; }
      }
      if (W.pave) { const k = Math.max(0, Math.min(1, (bl(W.pave, x, y) - .03 + (noise(x, y, 22, 37) - .5) * .16 + (noise(x, y, 6, 38) - .5) * .07) * 9)); if (k > 0) { const j = ((x % 24) + 24) % 24 < 1 || ((y % 18) + 18) % 18 < 1 ? 20 : 0, z = 128 + v * .7 + (n1 - .5) * 30 - j - (Math.abs(noise(x, y, 27, 39) - .5) < .008 ? 26 : 0); r += (z - r) * k; g += (z * .97 - g) * k; b += (z * .9 - b) * k; } }
      let d = 120 - Math.max(0, noise(x, y, 140, 3) * 1.1 + noise(x, y, 52, 4) * .5 - .98) * 520; for (const [ax, ay, bx, by] of near) { const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))); d = Math.min(d, Math.hypot(x - ax - dx * t, (y - ay - dy * t) * 1.2) - 18); }
      if (hasT) d = Math.min(d, (.42 - bl(wood, x, y)) * 80); if (d < 40) d += (noise(x, y, 18, 5) - .5) * 34 + (noise(x, y, 7, 6) - .5) * 16 + (noise(x, y, 3, 8) - .5) * 8;
      if (d < 6) { const q = MUD[wh * 7.99 | 0], e = noise(x, y, 9, 21), e2 = noise(x + 1.2, y + 1.6, 9, 21), m = .84 + .16 * noise(x, y, 24, 8) + .1 * noise(x, y, 4, 9) + (e - e2) * .9, k = Math.max(0, Math.min(1, (6 - d) / 7)) * (1 - sand * .55); let R0 = (q[0] * .4 + 77) * m * P0, G0 = (q[1] * .4 + 68) * m * P1, B0 = (q[2] * .4 + 60) * m * P2; const gr = Math.max(0, noise(x, y, 34, 22) - .56) * 2.2 * (wh > .35 ? 1 : .4); R0 += (F0 - R0) * gr; G0 += (F1 - G0) * gr; B0 += (F2 - B0) * gr; r += (R0 - r) * k; g += (G0 - g) * k; b += (B0 - b) * k; }
      if (M && w < 22) { const k = .72 + .28 * (w - 16) / 6; r *= k; g *= k; b *= k; } else if (!M && w < 34) { const k = .74 + .26 * (w - 4) / 30; r *= k; g *= k * 1.01; b *= k * 1.03; } // nisip ud
    }
    const o = (j * w0 + i) * 4; D[o] = r; D[o + 1] = g; D[o + 2] = b; D[o + 3] = 255;
  }
  // pietricele
  const k = ty * 64 + tx, col = L.pietricele.map(rgb), sh = L.umbra.split(',').map(Number), box = (x, y, w, h, c, a) => { for (let j = Math.round(y * s); j < Math.round((y + h) * s); j++) for (let i = Math.round(x * s); i < Math.round((x + w) * s); i++) if (i < w0 && j < h0) { const o = (j * w0 + i) * 4; for (let q = 0; q < 3; q++) D[o + q] += (c[q] - D[o + q]) * a; } };
  for (let i = 0; i < 12; i++) { const x = hash(k * 7 + i, 3) * (TW - 12) | 0, y = hash(i, k * 5 + 9) * (TH - 5) | 0; if (deep[Math.min(N - 1, (Y0 + y) / CH | 0) * N + Math.min(N - 1, (X0 + x) / CW | 0)] > .1) continue; for (let q = 0; q < 7; q++) { const X = x + hash(i, q + k) * 12 | 0, Y = y + hash(q, i * 3 + k) * 6 | 0; box(X + 1, Y + 1, 2, 1, sh, .45); box(X, Y, 2, 1 + (q & 1), col[(i + q) % 3], 1); } }
  return D;
}

// pata de pământ de sub o clădire de `w` celule; întoarce { w, h, D }
export function pad(land, w, s) {
  const [P0, P1, P2] = LANDS[land].pete, W = w * 48 + 68, H = w * 36 + 56, a = W * s, b = H * s, D = new Uint8ClampedArray(a * b * 4), R0 = [0, 34, 60, 90][w];
  for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const x = i / s, y = j / s, wh = R[(j * 1637 + i * 31 + (i * j & 1023)) & 65535], d = Math.hypot(x - W / 2, (y - H / 2) * 1.28) - R0 + (noise(x, y, 18, 5 + w) - .5) * 30 + (noise(x, y, 7, 6 + w) - .5) * 14 + (wh - .5) * 6; if (d >= 0 && !(d < 5 && wh > .7)) continue; const q = MUD[wh * 7.99 | 0], m = .86 + .18 * noise(x, y, 24, 8) + .1 * noise(x, y, 5, 9), o = (j * a + i) * 4; D[o] = (q[0] * .45 + 70) * m * P0; D[o + 1] = (q[1] * .45 + 63) * m * P1; D[o + 2] = (q[2] * .45 + 55) * m * P2; D[o + 3] = 255; }
  return { w: a, h: b, D };
}
