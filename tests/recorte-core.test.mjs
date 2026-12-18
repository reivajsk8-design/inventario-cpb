import test from 'node:test';
import assert from 'node:assert/strict';
import { esquinasPapel } from '../js/recorte-core.js';

// Imagen gris W×H: fondo oscuro y un cuadrilátero claro (el papel) con esas esquinas
function imagen(W, H, quad, extra = []) {
  const g = new Float32Array(W * H).fill(50);
  const dentro = (x, y, q) => {
    let s = 0;
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = q[i], [bx, by] = q[(i + 1) % 4];
      const c = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
      if (c !== 0) { if (s && Math.sign(c) !== s) return false; s = Math.sign(c); }
    }
    return true;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (dentro(x, y, quad)) g[y * W + x] = 230;
  for (const [x, y] of extra) g[y * W + x] = 255;
  return g;
}
const cerca = (p, [x, y], tol = 4) => Math.hypot(p.x - x, p.y - y) <= tol;

test('papel torcido: devuelve sus 4 esquinas en orden TL, TR, BR, BL', () => {
  const q = [[52, 36], [196, 52], [184, 284], [40, 268]];
  const r = esquinasPapel(imagen(240, 320, q), 240, 320);
  assert.ok(r, 'encuentra el papel');
  q.forEach((esq, i) => assert.ok(cerca(r[i], esq), `esquina ${i}: ${JSON.stringify(r[i])} vs ${esq}`));
});

test('un brillo suelto fuera del papel no cuenta', () => {
  const q = [[60, 60], [180, 60], [180, 260], [60, 260]];
  const r = esquinasPapel(imagen(240, 320, q, [[5, 5], [230, 310], [6, 300]]), 240, 320);
  q.forEach((esq, i) => assert.ok(cerca(r[i], esq), `esquina ${i}: ${JSON.stringify(r[i])}`));
});

test('sin papel claro (imagen lisa o papel diminuto) = null, y se usa el método antiguo', () => {
  assert.equal(esquinasPapel(new Float32Array(240 * 320).fill(120), 240, 320), null);
  assert.equal(esquinasPapel(imagen(240, 320, [[100, 100], [110, 100], [110, 110], [100, 110]]), 240, 320), null);
});
