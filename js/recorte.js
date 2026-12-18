// js/recorte.js — editor de perspectiva estilo CamScanner (esquinas arrastrables + auto-detección + enderezado a A4).
// Antes vivía dentro de albaranes.js; ahora lo usan Albaranes y Recepción (18-12-2026).
import { esc } from './ui.js';
import { esquinasPapel } from './recorte-core.js';

// ── Editor de perspectiva (estilo CamScanner) ─────────────────────────
// opciones: { auto: detectar las esquinas al abrir, onCancel: al pulsar Cancelar }
export function openCropEditor(imgSrc, onDone, { auto = false, onCancel = null } = {}) {
  const ov = document.createElement('div');
  ov.style.cssText = 'position:fixed;inset:0;background:#000;z-index:900;display:flex;flex-direction:column;touch-action:none';
  ov.innerHTML = `
    <div style="background:#1C1C1E;padding:14px 16px;display:flex;justify-content:space-between;align-items:center;flex-shrink:0">
      <button id="c-cancel" style="color:#0A84FF;font-size:0.9rem">Cancelar</button>
      <span style="color:#fff;font-size:0.85rem;font-weight:700">Ajustar foto</span>
      <button id="c-apply" style="color:#0A84FF;font-size:0.9rem;font-weight:700">Aplicar</button>
    </div>
    <div id="c-wrap" style="flex:1;position:relative;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#111">
      <img id="c-img" src="${esc(imgSrc)}" style="max-width:100%;max-height:100%;object-fit:contain;display:block;user-select:none">
      <canvas id="c-cvs" style="position:absolute;touch-action:none"></canvas>
    </div>
    <div style="background:#1C1C1E;padding:10px;display:flex;align-items:center;justify-content:center;gap:16px;flex-shrink:0">
      <button id="c-auto" style="color:#0A84FF;font-size:0.78rem;font-weight:700;padding:6px 14px;background:rgba(10,132,255,0.15);border-radius:20px">🔍 Auto-detectar</button>
      <span style="color:#666;font-size:0.68rem">Arrastra las esquinas para ajustar</span>
    </div>`;
  document.body.appendChild(ov);

  const img = ov.querySelector('#c-img');
  const cvs = ov.querySelector('#c-cvs');
  const ctx = cvs.getContext('2d');

  const init = () => {
    const ir = img.getBoundingClientRect();
    const wr = ov.querySelector('#c-wrap').getBoundingClientRect();
    // Position canvas exactly over the image
    cvs.width  = ir.width;
    cvs.height = ir.height;
    cvs.style.cssText = `position:absolute;left:${ir.left - wr.left}px;top:${ir.top - wr.top}px;width:${ir.width}px;height:${ir.height}px;touch-action:none`;

    const pad = 18;
    const corners = [
      { x: pad,            y: pad },
      { x: ir.width - pad, y: pad },
      { x: ir.width - pad, y: ir.height - pad },
      { x: pad,            y: ir.height - pad },
    ];
    const R = 18;
    let drag = -1;

    function draw() {
      ctx.clearRect(0, 0, cvs.width, cvs.height);
      // Dim outside quad
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, cvs.width, cvs.height);
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (const c of corners) ctx.lineTo(c.x, c.y);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      // Border
      ctx.strokeStyle = '#0A84FF';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(corners[0].x, corners[0].y);
      for (const c of corners) ctx.lineTo(c.x, c.y);
      ctx.closePath();
      ctx.stroke();
      // Handles
      corners.forEach((c, i) => {
        ctx.fillStyle   = i === drag ? '#ffffff' : '#0A84FF';
        ctx.strokeStyle = '#fff';
        ctx.lineWidth   = 2;
        ctx.beginPath();
        ctx.arc(c.x, c.y, R, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      });
    }

    function pt(e) {
      const r = cvs.getBoundingClientRect();
      const t = e.touches ? e.touches[0] : e;
      return { x: t.clientX - r.left, y: t.clientY - r.top };
    }
    function nearest(p) {
      for (let i = 0; i < 4; i++)
        if (Math.hypot(corners[i].x - p.x, corners[i].y - p.y) < R + 8) return i;
      return -1;
    }

    cvs.addEventListener('mousedown',  e => { drag = nearest(pt(e)); draw(); });
    cvs.addEventListener('touchstart', e => { e.preventDefault(); drag = nearest(pt(e)); draw(); }, { passive: false });
    cvs.addEventListener('mousemove',  e => { if (drag < 0) return; Object.assign(corners[drag], pt(e)); draw(); });
    cvs.addEventListener('touchmove',  e => { e.preventDefault(); if (drag < 0) return; Object.assign(corners[drag], pt(e)); draw(); }, { passive: false });
    cvs.addEventListener('mouseup',  () => { drag = -1; draw(); });
    cvs.addEventListener('touchend', () => { drag = -1; draw(); });

    const detecta = () => {
      const detected = autoDetectCorners(img, ir.width, ir.height);
      detected.forEach((p, i) => { corners[i].x = p.x; corners[i].y = p.y; });
      draw();
    };
    if (auto) { try { detecta(); } catch (e) { draw(); } } else draw();

    ov.querySelector('#c-auto').addEventListener('click', detecta);

    ov.querySelector('#c-apply').addEventListener('click', async () => {
      const btn = ov.querySelector('#c-apply');
      btn.textContent = '…'; btn.disabled = true;
      await new Promise(r => setTimeout(r, 40));
      const scaleX = img.naturalWidth  / ir.width;
      const scaleY = img.naturalHeight / ir.height;
      const result = perspectiveCorrect(img, corners.map(c => [c.x * scaleX, c.y * scaleY]));
      document.body.removeChild(ov);
      onDone(result);
    });
  };

  img.complete ? init() : (img.onload = init);
  ov.querySelector('#c-cancel').addEventListener('click', () => { document.body.removeChild(ov); if (onCancel) onCancel(); });
}

function perspectiveCorrect(img, srcPts) {
  // srcPts: [[x,y] x4] TL,TR,BR,BL in natural image coords
  // Forzar proporción A4 portrait (210:297)
  const detectedW = Math.round(Math.hypot(srcPts[1][0]-srcPts[0][0], srcPts[1][1]-srcPts[0][1]));
  const outW = detectedW;
  const outH = Math.round(detectedW * (297 / 210)); // A4 portrait siempre

  // Cap output to 1600px max for performance
  const maxDim = 1600;
  const outScale = Math.min(1, maxDim / Math.max(outW, outH));
  const finalW = Math.round(outW * outScale);
  const finalH = Math.round(outH * outScale);

  // Scale source to 2000px max for sampling
  const maxSrc = 2000;
  const srcScale = Math.min(1, maxSrc / Math.max(img.naturalWidth, img.naturalHeight));
  const sampW = Math.round(img.naturalWidth  * srcScale);
  const sampH = Math.round(img.naturalHeight * srcScale);

  const srcC = document.createElement('canvas');
  srcC.width = sampW; srcC.height = sampH;
  srcC.getContext('2d').drawImage(img, 0, 0, sampW, sampH);
  const srcD = srcC.getContext('2d').getImageData(0, 0, sampW, sampH).data;

  const scaledSrc = srcPts.map(([x, y]) => [x * srcScale, y * srcScale]);
  const dstPts = [[0,0],[finalW,0],[finalW,finalH],[0,finalH]];
  const H = computeH(dstPts, scaledSrc);

  const outC = document.createElement('canvas');
  outC.width = finalW; outC.height = finalH;
  const outCtx = outC.getContext('2d');
  const outD = outCtx.createImageData(finalW, finalH);

  for (let y = 0; y < finalH; y++) {
    for (let x = 0; x < finalW; x++) {
      const w   = H[6]*x + H[7]*y + H[8];
      const sxf = (H[0]*x + H[1]*y + H[2]) / w;
      const syf = (H[3]*x + H[4]*y + H[5]) / w;
      if (sxf < 0 || syf < 0 || sxf >= sampW - 1 || syf >= sampH - 1) continue;
      const x0 = sxf | 0, y0 = syf | 0;
      const fx = sxf - x0, fy = syf - y0;
      const fx1 = 1 - fx, fy1 = 1 - fy;
      const i00 = (y0       * sampW + x0)     * 4;
      const i10 = (y0       * sampW + x0 + 1) * 4;
      const i01 = ((y0 + 1) * sampW + x0)     * 4;
      const i11 = ((y0 + 1) * sampW + x0 + 1) * 4;
      const di  = (y * finalW + x) * 4;
      outD.data[di]   = (srcD[i00]   * fx1*fy1 + srcD[i10]   * fx*fy1 + srcD[i01]   * fx1*fy + srcD[i11]   * fx*fy + 0.5) | 0;
      outD.data[di+1] = (srcD[i00+1] * fx1*fy1 + srcD[i10+1] * fx*fy1 + srcD[i01+1] * fx1*fy + srcD[i11+1] * fx*fy + 0.5) | 0;
      outD.data[di+2] = (srcD[i00+2] * fx1*fy1 + srcD[i10+2] * fx*fy1 + srcD[i01+2] * fx1*fy + srcD[i11+2] * fx*fy + 0.5) | 0;
      outD.data[di+3] = 255;
    }
  }
  outCtx.putImageData(outD, 0, 0);
  return outC.toDataURL('image/jpeg', 0.88);
}

function computeH(src, dst) {
  // 8x8 DLT homography: maps src points to dst points
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u*x, -u*y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v*x, -v*y]); b.push(v);
  }
  const h = gaussElim(A, b);
  return [...h, 1];
}

// ── Auto-detección de esquinas del documento ──────────────────────
function autoDetectCorners(img, displayW, displayH) {
  // Downscale para procesar rápido
  const S = 600;
  const scale = Math.min(1, S / Math.max(img.naturalWidth, img.naturalHeight));
  const W = (img.naturalWidth  * scale) | 0;
  const H = (img.naturalHeight * scale) | 0;

  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  c.getContext('2d').drawImage(img, 0, 0, W, H);
  const px = c.getContext('2d').getImageData(0, 0, W, H).data;

  // Grayscale
  const gray = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++)
    gray[i] = 0.299*px[i*4] + 0.587*px[i*4+1] + 0.114*px[i*4+2];

  // 1º: el papel como mancha clara más grande (sigue la inclinación del folio); si no hay papel claro, el método antiguo
  const papel = esquinasPapel(gray, W, H);
  if (papel) return papel.map((p) => ({ x: p.x * (displayW / W), y: p.y * (displayH / H) }));

  // Gaussian 3×3
  const blur = new Float32Array(W * H);
  for (let y = 1; y < H-1; y++) {
    for (let x = 1; x < W-1; x++) {
      blur[y*W+x] = (
        gray[(y-1)*W+(x-1)] + 2*gray[(y-1)*W+x] + gray[(y-1)*W+(x+1)] +
        2*gray[y*W+(x-1)]   + 4*gray[y*W+x]     + 2*gray[y*W+(x+1)] +
        gray[(y+1)*W+(x-1)] + 2*gray[(y+1)*W+x] + gray[(y+1)*W+(x+1)]
      ) / 16;
    }
  }

  // Sobel magnitude
  const edges = new Float32Array(W * H);
  for (let y = 1; y < H-1; y++) {
    for (let x = 1; x < W-1; x++) {
      const gx = -blur[(y-1)*W+(x-1)] + blur[(y-1)*W+(x+1)]
                 -2*blur[y*W+(x-1)]   + 2*blur[y*W+(x+1)]
                 -blur[(y+1)*W+(x-1)] + blur[(y+1)*W+(x+1)];
      const gy = -blur[(y-1)*W+(x-1)] - 2*blur[(y-1)*W+x] - blur[(y-1)*W+(x+1)]
                 +blur[(y+1)*W+(x-1)] + 2*blur[(y+1)*W+x] + blur[(y+1)*W+(x+1)];
      edges[y*W+x] = Math.sqrt(gx*gx + gy*gy);
    }
  }

  // Proyecciones (ignorar 5% del borde para evitar el marco de la foto)
  const mX = (W * 0.05) | 0, mY = (H * 0.05) | 0;
  const rowSum = new Float32Array(H);
  const colSum = new Float32Array(W);
  for (let y = mY; y < H-mY; y++)
    for (let x = mX; x < W-mX; x++) {
      rowSum[y] += edges[y*W+x];
      colSum[x] += edges[y*W+x];
    }

  // Pico de cada proyección en su mitad correspondiente
  const peak = (arr, from, to) => {
    let maxV = 0, maxI = from;
    for (let i = from; i < to; i++) if (arr[i] > maxV) { maxV = arr[i]; maxI = i; }
    return maxI;
  };
  const topRow    = peak(rowSum, mY,            (H * 0.50) | 0);
  const bottomRow = peak(rowSum, (H * 0.50)|0,   H - mY);
  const leftCol   = peak(colSum, mX,            (W * 0.50) | 0);
  const rightCol  = peak(colSum, (W * 0.50)|0,   W - mX);

  // Convertir a coordenadas del canvas de visualización
  const sx = displayW / W, sy = displayH / H;
  return [
    { x: leftCol  * sx, y: topRow    * sy },  // TL
    { x: rightCol * sx, y: topRow    * sy },  // TR
    { x: rightCol * sx, y: bottomRow * sy },  // BR
    { x: leftCol  * sx, y: bottomRow * sy },  // BL
  ];
}

function gaussElim(A, b) {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  for (let col = 0; col < n; col++) {
    let max = col;
    for (let r = col+1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[max][col])) max = r;
    [M[col], M[max]] = [M[max], M[col]];
    for (let r = col+1; r < n; r++) {
      const f = M[r][col] / M[col][col];
      for (let j = col; j <= n; j++) M[r][j] -= f * M[col][j];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n-1; i >= 0; i--) {
    x[i] = M[i][n];
    for (let j = i+1; j < n; j++) x[i] -= M[i][j] * x[j];
    x[i] /= M[i][i];
  }
  return x;
}
