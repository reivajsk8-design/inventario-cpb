// js/recorte-core.js — cálculo PURO de las esquinas del papel en una foto (sin DOM; tests/recorte-core.test.mjs).
// El papel del albarán es la mancha clara más grande: umbral de Otsu → mayor zona conectada → sus 4 puntos extremos
// (TL = mínimo x+y, BR = máximo x+y, TR = máximo x−y, BL = máximo y−x). Así sigue la inclinación del folio.
// Devuelve null si no hay un papel claro (imagen lisa, papel diminuto o que llena la foto): entonces se usa el método antiguo.

function otsu(gray) {
  const hist = new Array(256).fill(0);
  for (let i = 0; i < gray.length; i++) hist[Math.max(0, Math.min(255, gray[i] | 0))]++;
  const n = gray.length;
  let suma = 0; for (let i = 0; i < 256; i++) suma += i * hist[i];
  let sB = 0, wB = 0, mejor = -1, t = -1;
  for (let i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue;
    const wF = n - wB; if (!wF) break;
    sB += i * hist[i];
    const mB = sB / wB, mF = (suma - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
    if (v > mejor) { mejor = v; t = i; }
  }
  return t;
}

export function esquinasPapel(gray, W, H) {
  const t = otsu(gray);
  if (t < 0) return null;
  const visto = new Uint8Array(W * H);
  let mejor = null, mejorN = 0;
  const pila = new Int32Array(W * H);
  for (let s = 0; s < W * H; s++) {
    if (visto[s] || gray[s] <= t) continue;
    let top = 0, n = 0;
    let tl = Infinity, br = -Infinity, tr = -Infinity, bl = -Infinity, pTL, pBR, pTR, pBL;
    pila[top++] = s; visto[s] = 1;
    while (top) {
      const i = pila[--top], x = i % W, y = (i / W) | 0;
      n++;
      if (x + y < tl) { tl = x + y; pTL = { x, y }; }
      if (x + y > br) { br = x + y; pBR = { x, y }; }
      if (x - y > tr) { tr = x - y; pTR = { x, y }; }
      if (y - x > bl) { bl = y - x; pBL = { x, y }; }
      const vec = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
      for (const j of vec) if (j >= 0 && !visto[j] && gray[j] > t) { visto[j] = 1; pila[top++] = j; }
    }
    if (n > mejorN) { mejorN = n; mejor = [pTL, pTR, pBR, pBL]; }
  }
  const frac = mejorN / (W * H);
  if (!mejor || frac < 0.12 || frac > 0.97) return null;
  return mejor;
}
