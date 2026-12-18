// js/albaranes.js
import { openDB } from './db.js';
import { toast, esc, setNavTitle } from './ui.js';

import { TERMINALS, TERM_COLORS, defaultTerminal } from './terminales.js';   // D, MSC, E, TF
import { getTienda } from './tienda.js';
import { openCropEditor } from './recorte.js';
import { abrirRecepcion, cerrarRecepcion, hayRecepcionAMedias, ultimasEnviadas } from './recepcion.js';
let _photos = [];
let _lineas = [];

// ── IndexedDB helpers ─────────────────────────────────────────────
function idbReq(req) {
  return new Promise((res, rej) => {
    req.onsuccess = e => res(e.target.result);
    req.onerror   = e => rej(e.target.error);
  });
}

async function getAll() {
  const db   = await openDB();
  const list = await idbReq(db.transaction('albaranes').objectStore('albaranes').getAll());
  return list.sort((a, b) => b.id - a.id);
}

async function saveAlb(alb) {
  const db = await openDB();
  return idbReq(db.transaction('albaranes', 'readwrite').objectStore('albaranes').put(alb));
}

async function removeAlb(id) {
  const db = await openDB();
  await idbReq(db.transaction('albaranes', 'readwrite').objectStore('albaranes').delete(id));
  await idbReq(db.transaction('albaran_photos', 'readwrite').objectStore('albaran_photos').delete(id));
}

async function getPhoto(id) {
  const db  = await openDB();
  const rec = await idbReq(db.transaction('albaran_photos').objectStore('albaran_photos').get(id));
  if (!rec) return [];
  return Array.isArray(rec.data) ? rec.data : [rec.data]; // backward compat
}

async function savePhoto(id, data) {
  const db = await openDB();
  return idbReq(db.transaction('albaran_photos', 'readwrite').objectStore('albaran_photos').put({ id, data }));
}

// ── Mount / Unmount ───────────────────────────────────────────────
export async function mount() {
  cerrarRecepcion();   // «Actualizar base de datos» vuelve a montar sin desmontar: suelta la pistola de Recepción
  await renderLista();
}

export function unmount() {
  cerrarRecepcion();
  const btn = document.getElementById('btn-nav-left');
  if (btn) { btn.textContent = ''; btn.onclick = null; }
  setNavTitle('Inventario CPB');
}

// ── Lista ─────────────────────────────────────────────────────────
async function renderLista() {
  setNavTitle('Albaranes');
  const leftBtn = document.getElementById('btn-nav-left');
  leftBtn.textContent = ''; leftBtn.onclick = null;

  const items = await getAll();
  const conf  = items.filter(a => a.estado === 'conforme').length;
  const inc   = items.filter(a => a.estado === 'incidencia').length;
  const pend  = items.filter(a => a.estado === 'pendiente').length;

  const medias = hayRecepcionAMedias();
  const ultimas = ultimasEnviadas(3);
  document.getElementById('main').innerHTML = `
    <div style="padding:12px">
      <button type="button" id="btn-recepcion" class="rc-entrada">
        <span class="rc-entrada-ico">📦</span>
        <span><span class="rc-entrada-tit">${medias ? 'Seguir la recepción a medias' : 'Recepción → correo a logística'}</span>
        <span class="rc-entrada-sub">Cuenta con la pistola y la PDA escribe el correo con el asunto bien puesto</span></span>
      </button>
      ${ultimas.length ? `<div class="rc-ultimas">${ultimas.map(u => `<div>✉️ ${esc(u.asunto)}</div>`).join('')}</div>` : ''}
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:16px">
        <div style="background:rgba(48,209,88,0.1);border-radius:12px;padding:12px;text-align:center">
          <div style="font-size:1.5rem;font-weight:800;color:var(--green)">${conf}</div>
          <div style="font-size:0.58rem;color:var(--green);font-weight:700;letter-spacing:0.04em">CONFORMES</div>
        </div>
        <div style="background:rgba(255,69,58,0.1);border-radius:12px;padding:12px;text-align:center">
          <div style="font-size:1.5rem;font-weight:800;color:var(--red)">${inc}</div>
          <div style="font-size:0.58rem;color:var(--red);font-weight:700;letter-spacing:0.04em">INCIDENCIAS</div>
        </div>
        <div style="background:rgba(255,159,10,0.1);border-radius:12px;padding:12px;text-align:center">
          <div style="font-size:1.5rem;font-weight:800;color:var(--amber)">${pend}</div>
          <div style="font-size:0.58rem;color:var(--amber);font-weight:700;letter-spacing:0.04em">PENDIENTES</div>
        </div>
      </div>
      ${items.length === 0
        ? `<div class="empty-state"><div class="icon">🚚</div><p>Sin albaranes.<br>Pulsa + para crear uno.</p></div>`
        : `<div class="prod-list">${items.map(albItemHTML).join('')}</div>`}
    </div>
    <button id="fab-alb" style="
      position:fixed;bottom:calc(72px + env(safe-area-inset-bottom));right:20px;
      width:56px;height:56px;border-radius:50%;
      background:var(--accent);color:#fff;font-size:1.8rem;font-weight:300;
      box-shadow:0 4px 20px rgba(10,132,255,0.4);
      display:flex;align-items:center;justify-content:center;z-index:20">+</button>
  `;

  document.querySelectorAll('[data-alb]').forEach(el => {
    el.addEventListener('click', async () => {
      const id  = parseInt(el.dataset.alb);
      const db  = await openDB();
      const alb = await idbReq(db.transaction('albaranes').objectStore('albaranes').get(id));
      _photos   = await getPhoto(id);
      if (alb) renderForm(alb);
    });
  });

  document.getElementById('btn-recepcion').addEventListener('click', () => {
    document.getElementById('fab-alb')?.remove();
    document.getElementById('main').innerHTML = '<div class="empty-state"><div class="icon">📦</div><p>Abriendo la recepción…</p></div>';
    abrirRecepcion(() => renderLista());
  });

  document.getElementById('fab-alb').addEventListener('click', () => {
    _photos = [];
    _lineas = [];
    renderForm(null);
  });
}

function estadoBadge(estado) {
  if (estado === 'conforme')
    return `<span style="background:rgba(48,209,88,0.15);color:var(--green);border-radius:8px;padding:3px 10px;font-size:0.62rem;font-weight:700;white-space:nowrap">✓ Conforme</span>`;
  if (estado === 'incidencia')
    return `<span style="background:rgba(255,69,58,0.15);color:var(--red);border-radius:8px;padding:3px 10px;font-size:0.62rem;font-weight:700;white-space:nowrap">⚠ Incidencia</span>`;
  return `<span style="background:rgba(255,159,10,0.15);color:var(--amber);border-radius:8px;padding:3px 10px;font-size:0.62rem;font-weight:700;white-space:nowrap">· Pendiente</span>`;
}

function albItemHTML(alb) {
  const fecha = new Date(alb.id).toLocaleDateString('es', { day: '2-digit', month: 'short', year: 'numeric' });
  const incLineas   = (alb.lineas || []).filter(l => l.inc !== null && l.inc !== undefined).length;
  const totalLineas = (alb.lineas || []).length;
  return `
    <div class="prod-item" data-alb="${alb.id}" style="align-items:flex-start">
      <div style="flex:1;min-width:0">
        <div class="prod-name">Alb. ${esc(alb.numero || '—')}</div>
        <div class="prod-meta">${esc(alb.terminal)} · ${esc(alb.nombre)} · ${fecha}</div>
        ${alb.proveedor ? `<div class="prod-meta">${esc(alb.proveedor)}</div>` : ''}
        ${incLineas > 0
          ? `<div class="prod-meta" style="color:var(--red);margin-top:2px">⚠ ${incLineas} artículo${incLineas > 1 ? 's' : ''} con incidencia</div>`
          : totalLineas > 0
            ? `<div class="prod-meta" style="margin-top:2px">${totalLineas} artículo${totalLineas > 1 ? 's' : ''}</div>`
            : ''}
        ${alb.notas ? `<div class="prod-meta" style="color:var(--amber);margin-top:2px">📝 ${esc(alb.notas)}</div>` : ''}
      </div>
      ${estadoBadge(alb.estado)}
    </div>`;
}

// ── Formulario ────────────────────────────────────────────────────
function renderForm(alb) {
  const defTerm   = alb?.terminal || defaultTerminal(getTienda(), localStorage.getItem('itr'));
  const defNombre = alb?.nombre   || localStorage.getItem('ic_user') || '';
  let _estado     = alb?.estado   ?? 'conforme';
  let _terminal   = defTerm;
  _lineas = alb?.lineas ? alb.lineas.map(l => ({ ...l })) : [];

  setNavTitle(alb ? `Alb. ${alb.numero || '—'}` : 'Nuevo Albarán');
  const leftBtn = document.getElementById('btn-nav-left');
  leftBtn.textContent = '←';
  leftBtn.onclick     = () => renderLista();

  document.getElementById('main').innerHTML = `
    <div style="padding:16px;padding-bottom:32px">

      <div class="qty-label" style="margin-bottom:8px">DATOS DEL ALBARÁN</div>
      <div style="background:var(--surface);border-radius:var(--radius-md);overflow:hidden;margin-bottom:16px">
        <input id="alb-numero" type="text" placeholder="Nº Albarán *"
          style="width:100%;padding:13px 14px;font-size:0.88rem;color:var(--text);border-bottom:0.5px solid var(--separator)"
          value="${esc(alb?.numero || '')}">
        <input id="alb-nombre" type="text" placeholder="Tu nombre *"
          style="width:100%;padding:13px 14px;font-size:0.88rem;color:var(--text);border-bottom:0.5px solid var(--separator)"
          value="${esc(defNombre)}">
        <input id="alb-proveedor" type="text" placeholder="Proveedor (opcional)"
          style="width:100%;padding:13px 14px;font-size:0.88rem;color:var(--text)"
          value="${esc(alb?.proveedor || '')}">
      </div>

      <div class="qty-label" style="margin-bottom:8px">TERMINAL</div>
      <div style="display:flex;gap:8px;margin-bottom:16px">
        ${TERMINALS.map(t => termBtn(t, t === defTerm)).join('')}
      </div>

      <div class="qty-label" style="margin-bottom:8px">PÁGINAS DEL ALBARÁN</div>
      <div id="photos-list" style="margin-bottom:8px"></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:16px">
        <label style="background:var(--surface);border:1px solid var(--separator);border-radius:var(--radius-md);padding:14px 10px;text-align:center;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:6px">
          <span style="font-size:1.3rem">📁</span>
          <span style="font-size:0.72rem;color:var(--text2);font-weight:600">Subir foto</span>
          <input type="file" accept="image/*" id="inp-gallery" style="display:none">
        </label>
        <label style="background:var(--surface);border:1px solid var(--separator);border-radius:var(--radius-md);padding:14px 10px;text-align:center;cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:6px">
          <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" style="width:26px;height:26px;color:var(--text2)"><path stroke-linecap="round" stroke-linejoin="round" d="M6.827 6.175A2.31 2.31 0 0 1 5.186 7.23c-.38.054-.757.112-1.134.175C2.999 7.58 2.25 8.507 2.25 9.574V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18V9.574c0-1.067-.75-1.994-1.802-2.169a47.865 47.865 0 0 0-1.134-.175 2.31 2.31 0 0 1-1.64-1.055l-.822-1.316a2.192 2.192 0 0 0-1.736-1.039 48.774 48.774 0 0 0-5.232 0 2.192 2.192 0 0 0-1.736 1.039l-.821 1.316Z"/><path stroke-linecap="round" stroke-linejoin="round" d="M16.5 12.75a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM18.75 10.5h.008v.008h-.008V10.5Z"/></svg>
          <span style="font-size:0.72rem;color:var(--text2);font-weight:600">Tomar foto</span>
          <input type="file" accept="image/*" capture="environment" id="inp-camera" style="display:none">
        </label>
      </div>

      <div class="qty-label" style="margin-bottom:8px">ARTÍCULOS DEL ALBARÁN</div>
      <div id="lineas-list" style="margin-bottom:6px"></div>
      <button id="btn-add-linea" style="
        width:100%;padding:11px;border-radius:var(--radius-md);
        background:var(--surface);border:1px dashed var(--separator);
        color:var(--text3);font-size:0.82rem;font-weight:600;margin-bottom:16px">
        + Añadir artículo
      </button>

      <div class="qty-label" style="margin-bottom:8px">ESTADO</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:16px">
        ${estadoBtn('conforme',   '✅ Conforme',   'var(--green)', 'rgba(48,209,88,0.12)',  _estado === 'conforme')}
        ${estadoBtn('incidencia', '⚠️ Incidencia', 'var(--red)',   'rgba(255,69,58,0.12)',  _estado === 'incidencia')}
      </div>

      <div class="qty-label" style="margin-bottom:8px">NOTAS</div>
      <textarea id="alb-notas" rows="3"
        style="width:100%;background:var(--surface);border-radius:var(--radius-md);padding:12px 14px;color:var(--text);font-size:0.85rem;resize:none;margin-bottom:20px"
        placeholder="Incidencias, observaciones…">${alb?.notas || ''}</textarea>

      <button id="btn-alb-save" style="
        width:100%;padding:15px;border-radius:var(--radius-md);
        background:linear-gradient(135deg,#0A84FF,#5E5CE6);
        color:#fff;font-size:0.9rem;font-weight:800;
        box-shadow:0 4px 20px rgba(10,132,255,0.3);
        margin-bottom:${alb ? '10px' : '0'}">
        📄 ${alb ? 'Guardar y generar PDF' : 'Guardar albarán'}
      </button>
      ${alb ? `
        <button id="btn-alb-pdf" style="
          width:100%;padding:13px;border-radius:var(--radius-md);
          background:rgba(10,132,255,0.1);color:var(--accent);
          font-size:0.82rem;font-weight:700;margin-bottom:10px">
          📄 Solo generar PDF
        </button>
        <button id="btn-alb-delete" style="
          width:100%;padding:12px;border-radius:var(--radius-md);
          background:rgba(255,69,58,0.1);color:var(--red);font-size:0.8rem;font-weight:600">
          🗑 Eliminar albarán
        </button>` : ''}
    </div>
  `;

  // Terminal
  document.querySelectorAll('[data-term]').forEach(btn => {
    btn.addEventListener('click', () => {
      _terminal = btn.dataset.term;
      document.querySelectorAll('[data-term]').forEach(b => {
        const on = b.dataset.term === _terminal;
        const c  = TERM_COLORS[b.dataset.term];
        b.style.background = on ? c.bg    : c.bgOff;
        b.style.color      = on ? c.color : c.colorOff;
      });
    });
  });

  // Estado
  document.querySelectorAll('[data-estado]').forEach(btn => {
    btn.addEventListener('click', () => {
      _estado = btn.dataset.estado;
      const isConf = _estado === 'conforme';
      const cf = document.querySelector('[data-estado="conforme"]');
      const ic = document.querySelector('[data-estado="incidencia"]');
      setEstadoStyle(cf, isConf,  'var(--green)', 'rgba(48,209,88,0.12)');
      setEstadoStyle(ic, !isConf, 'var(--red)',   'rgba(255,69,58,0.12)');
    });
  });

  // Foto — añadir nueva página
  ['inp-gallery', 'inp-camera'].forEach(inputId => {
    document.getElementById(inputId)?.addEventListener('change', e => {
      const file = e.target.files[0];
      if (!file) return;
      e.target.value = '';
      const reader = new FileReader();
      reader.onload = ev => { _photos.push(ev.target.result); renderPhotoList(); };
      reader.readAsDataURL(file);
    });
  });

  function renderPhotoList() {
    const container = document.getElementById('photos-list');
    if (!container) return;
    if (_photos.length === 0) { container.innerHTML = ''; return; }

    container.innerHTML = _photos.map((src, i) => `
      <div style="background:var(--surface);border-radius:12px;margin-bottom:8px;overflow:hidden">
        <img src="${esc(src)}" style="width:100%;max-height:160px;object-fit:cover;display:block">
        <div style="padding:8px 10px;display:flex;align-items:center;gap:6px">
          <span style="font-size:0.68rem;color:var(--text3);font-weight:700">
            Pág. ${i+1} / ${_photos.length}
          </span>
          <div style="display:flex;gap:4px;margin-left:auto">
            ${i > 0 ? `<button data-up="${i}" style="padding:5px 9px;border-radius:8px;background:var(--surface2);color:var(--text2);font-size:0.8rem">↑</button>` : ''}
            ${i < _photos.length-1 ? `<button data-down="${i}" style="padding:5px 9px;border-radius:8px;background:var(--surface2);color:var(--text2);font-size:0.8rem">↓</button>` : ''}
            <button data-adjust="${i}" style="padding:5px 10px;border-radius:8px;background:rgba(10,132,255,0.12);color:var(--accent);font-size:0.75rem;font-weight:700">✂️</button>
            <button data-remove="${i}" style="padding:5px 10px;border-radius:8px;background:rgba(255,69,58,0.1);color:var(--red);font-size:0.75rem">🗑</button>
          </div>
        </div>
      </div>`).join('');

    container.querySelectorAll('[data-up]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = +btn.dataset.up;
        [_photos[i-1], _photos[i]] = [_photos[i], _photos[i-1]];
        renderPhotoList();
      });
    });
    container.querySelectorAll('[data-down]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = +btn.dataset.down;
        [_photos[i], _photos[i+1]] = [_photos[i+1], _photos[i]];
        renderPhotoList();
      });
    });
    container.querySelectorAll('[data-adjust]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = +btn.dataset.adjust;
        openCropEditor(_photos[i], corrected => {
          _photos[i] = corrected;
          renderPhotoList();
          toast('Foto ajustada ✓', 'green');
        });
      });
    });
    container.querySelectorAll('[data-remove]').forEach(btn => {
      btn.addEventListener('click', () => {
        _photos.splice(+btn.dataset.remove, 1);
        renderPhotoList();
      });
    });
  }

  renderPhotoList();

  // Líneas del albarán
  function renderLineas() {
    const container = document.getElementById('lineas-list');
    if (!container) return;
    if (_lineas.length === 0) { container.innerHTML = ''; return; }

    container.innerHTML = _lineas.map((ln, i) => {
      const hasInc = ln.inc !== null && ln.inc !== undefined;
      return `
        <div style="
          border-radius:10px;padding:10px 12px;margin-bottom:8px;
          ${hasInc
            ? 'background:rgba(255,69,58,0.13);border:2px solid rgba(255,69,58,0.55);animation:inc-flash 0.35s ease-out'
            : 'background:var(--surface);border:1px solid transparent'}">
          ${hasInc ? `
            <div style="margin-bottom:8px">
              <span style="font-size:0.6rem;font-weight:800;color:var(--red);letter-spacing:0.07em">⚠ INCIDENCIA</span>
            </div>` : ''}
          <div style="display:flex;gap:6px;align-items:center;margin-bottom:${hasInc ? '8px' : '0'}">
            <input data-ln="${i}" data-field="desc" type="text" placeholder="Descripción del artículo *"
              style="flex:1;min-width:0;font-size:0.82rem;font-weight:${hasInc ? '700' : '400'};
                color:${hasInc ? 'var(--red)' : 'var(--text)'};
                background:${hasInc ? 'rgba(255,69,58,0.08)' : 'transparent'};
                border:${hasInc ? '1.5px solid rgba(255,69,58,0.5)' : '0;border-bottom:1px solid var(--separator)'};
                border-radius:${hasInc ? '7px' : '0'};
                padding:${hasInc ? '6px 9px' : '4px 2px'}"
              value="${(ln.desc || '').replace(/"/g, '&quot;')}">
            <input data-ln="${i}" data-field="qty" type="number" inputmode="numeric" placeholder="Cant."
              style="width:58px;font-size:0.82rem;text-align:center;
                color:${hasInc ? 'var(--red)' : 'var(--text)'};
                background:${hasInc ? 'rgba(255,69,58,0.08)' : 'transparent'};
                border:${hasInc ? '1.5px solid rgba(255,69,58,0.5)' : '0;border-bottom:1px solid var(--separator)'};
                border-radius:${hasInc ? '7px' : '0'};
                padding:${hasInc ? '6px 4px' : '4px 2px'}"
              value="${ln.qty != null ? ln.qty : ''}">
            <button data-ln-inc="${i}" style="
              padding:4px 8px;border-radius:8px;font-size:0.8rem;font-weight:700;flex-shrink:0;
              background:${hasInc ? 'rgba(255,69,58,0.25)' : 'var(--surface2)'};
              color:${hasInc ? 'var(--red)' : 'var(--text3)'}">⚠</button>
            <button data-ln-del="${i}" style="
              padding:4px 8px;border-radius:8px;font-size:0.8rem;flex-shrink:0;
              background:${hasInc ? 'rgba(255,69,58,0.15)' : 'var(--surface2)'};
              color:${hasInc ? 'rgba(255,69,58,0.7)' : 'var(--text3)'}">🗑</button>
          </div>
          ${hasInc ? `
            <textarea data-ln="${i}" data-field="inc" rows="2"
              style="width:100%;font-size:0.78rem;color:var(--red);
                background:rgba(255,69,58,0.08);border:1.5px solid rgba(255,69,58,0.45);
                border-radius:8px;padding:6px 8px;resize:none"
              placeholder="Describe la incidencia…">${ln.inc || ''}</textarea>
          ` : ''}
        </div>`;
    }).join('');

    container.querySelectorAll('input[data-ln], textarea[data-ln]').forEach(inp => {
      inp.addEventListener('input', () => {
        const i = +inp.dataset.ln;
        const field = inp.dataset.field;
        _lineas[i][field] = field === 'qty' ? (inp.value ? +inp.value : null) : inp.value;
      });
    });

    container.querySelectorAll('[data-ln-inc]').forEach(btn => {
      btn.addEventListener('click', () => {
        const i = +btn.dataset.lnInc;
        _lineas[i].inc = (_lineas[i].inc !== null && _lineas[i].inc !== undefined) ? null : '';
        renderLineas();
      });
    });

    container.querySelectorAll('[data-ln-del]').forEach(btn => {
      btn.addEventListener('click', () => {
        _lineas.splice(+btn.dataset.lnDel, 1);
        renderLineas();
      });
    });
  }

  renderLineas();

  document.getElementById('btn-add-linea').addEventListener('click', () => {
    _lineas.push({ desc: '', qty: null, inc: null });
    renderLineas();
    setTimeout(() => {
      const inputs = document.querySelectorAll('#lineas-list input[data-field="desc"]');
      if (inputs.length) inputs[inputs.length - 1].focus();
    }, 50);
  });

  // Guardar
  document.getElementById('btn-alb-save').addEventListener('click', async () => {
    const saved = await doSave(alb, _terminal, _estado);
    if (saved) {
      await generatePDF(saved, _photos);
      await renderLista();
    }
  });

  document.getElementById('btn-alb-pdf')?.addEventListener('click', async () => {
    if (!alb) return;
    await generatePDF(alb, _photos);
  });

  document.getElementById('btn-alb-delete')?.addEventListener('click', async () => {
    if (!confirm(`¿Eliminar el albarán ${alb?.numero}?`)) return;
    await removeAlb(alb.id);
    toast('Albarán eliminado', 'amber');
    await renderLista();
  });
}

function termBtn(t, active) {
  const c = TERM_COLORS[t];
  return `<button data-term="${t}" style="
    flex:1;padding:12px;border-radius:var(--radius-md);font-size:0.85rem;font-weight:800;
    background:${active ? c.bg : c.bgOff};
    color:${active ? c.color : c.colorOff}">
    • Term. ${t}
  </button>`;
}

function estadoBtn(val, label, color, bg, active) {
  return `<button data-estado="${val}" style="
    padding:14px;border-radius:var(--radius-md);font-size:0.85rem;font-weight:700;
    border:2px solid ${active ? color : 'var(--separator)'};
    background:${active ? bg : 'var(--surface)'};
    color:${active ? color : 'var(--text3)'}">
    ${label}
  </button>`;
}

function setEstadoStyle(btn, active, color, bg) {
  btn.style.borderColor = active ? color : 'var(--separator)';
  btn.style.background  = active ? bg    : 'var(--surface)';
  btn.style.color       = active ? color : 'var(--text3)';
}

async function doSave(existing, terminal, estado) {
  const numero    = document.getElementById('alb-numero').value.trim();
  const nombre    = document.getElementById('alb-nombre').value.trim();
  const proveedor = document.getElementById('alb-proveedor').value.trim();
  const notas     = document.getElementById('alb-notas')?.value.trim() || '';

  if (!numero) { toast('Introduce el número de albarán', 'red'); return null; }
  if (!nombre) { toast('Introduce tu nombre', 'red'); return null; }

  const id  = existing?.id || Date.now();
  const lineas = _lineas.filter(l => l.desc?.trim());
  const obj = { id, numero, nombre, proveedor, terminal, estado, notas, lineas, fecha: new Date().toISOString() };

  await saveAlb(obj);
  if (_photos.length) await savePhoto(id, _photos);
  localStorage.setItem('ic_user', nombre);
  localStorage.setItem('itr', terminal);
  toast('Albarán guardado', 'green');
  return obj;
}

// ── PDF ───────────────────────────────────────────────────────────
async function generatePDF(alb, photos) {
  try {
    if (!window.jspdf) {
      await new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src    = 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js';
        s.onload = res; s.onerror = rej;
        document.head.appendChild(s);
      });
    }
    const { jsPDF } = window.jspdf;
    const doc  = new jsPDF({ unit: 'mm', format: 'a4' });
    const W    = doc.internal.pageSize.getWidth();
    const H    = doc.internal.pageSize.getHeight();
    const isInc = alb.estado === 'incidencia';
    const [hR, hG, hB] = isInc ? [255, 69, 58] : [10, 132, 255];

    const drawHeader = (pageNum, total) => {
      doc.setFillColor(hR, hG, hB);
      doc.rect(0, 0, W, 28, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(18); doc.setFont(undefined, 'bold');
      doc.text('ALBARÁN CPB', 14, 12);
      doc.setFontSize(10); doc.setFont(undefined, 'normal');
      doc.text(`Nº ${alb.numero}${isInc ? '  ⚠ INCIDENCIA' : ''}`, 14, 21);
      doc.text(`${new Date(alb.fecha).toLocaleDateString('es')}  ${pageNum}/${total}`, W - 14, 21, { align: 'right' });
      doc.setTextColor(0, 0, 0);
    };

    const photoList = Array.isArray(photos) ? photos.filter(Boolean) : (photos ? [photos] : []);
    const totalPages = Math.max(1, photoList.length);

    // Pág. 1 — datos del albarán
    drawHeader(1, totalPages);
    let y = 38;
    const campo = (label, val) => {
      doc.setFont(undefined, 'bold'); doc.setFontSize(8.5);
      doc.text(label, 14, y);
      doc.setFont(undefined, 'normal');
      doc.text(String(val || '—'), 55, y);
      y += 7;
    };
    campo('Terminal:', `Terminal ${alb.terminal}`);
    campo('Revisado por:', alb.nombre);
    campo('Proveedor:', alb.proveedor || 'No especificado');
    campo('Estado:', isInc ? '⚠ INCIDENCIA' : '✓ CONFORME');
    if (alb.notas) campo('Notas:', alb.notas);

    // Líneas del albarán
    const lineas = (alb.lineas || []).filter(l => l.desc?.trim());
    if (lineas.length) {
      y += 3;
      doc.setFontSize(8.5); doc.setFont(undefined, 'bold'); doc.setTextColor(0, 0, 0);
      doc.text('ARTÍCULOS DEL ALBARÁN:', 14, y); y += 5;
      doc.setDrawColor(150, 150, 150); doc.setLineWidth(0.3);
      doc.line(14, y, W - 14, y); y += 4;

      lineas.forEach(ln => {
        if (y > H - 40) return;
        const hasInc = ln.inc !== null && ln.inc !== undefined;
        doc.setTextColor(hasInc ? 255 : 0, hasInc ? 69 : 0, hasInc ? 58 : 0);
        doc.setFont(undefined, hasInc ? 'bold' : 'normal');
        doc.setFontSize(8);
        const qty = ln.qty != null ? `  ×${ln.qty}` : '';
        doc.text(`${hasInc ? '⚠ ' : '• '}${ln.desc}${qty}`, 18, y, { maxWidth: W - 32 });
        y += 5;
        if (hasInc && ln.inc) {
          doc.setFont(undefined, 'normal'); doc.setFontSize(7.5);
          doc.text(`    ${ln.inc}`, 18, y, { maxWidth: W - 32 });
          y += 4.5;
        }
      });
      doc.setTextColor(0, 0, 0);
      y += 4;
    }

    // Primera foto en la pág. de datos (si existe)
    if (photoList.length > 0) {
      y += 4;
      try {
        const src  = photoList[0];
        const img  = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
        const maxW = W - 28;
        const maxH = H - y - 14;
        const ratio = img.naturalHeight / img.naturalWidth;
        const iH    = Math.min(maxW * ratio, maxH);
        const iW    = iH / ratio;
        doc.addImage(src, 'JPEG', 14, y, iW, iH);
      } catch { /* foto no cargó */ }
    }

    // Páginas adicionales — una foto por página
    for (let p = 1; p < photoList.length; p++) {
      doc.addPage();
      drawHeader(p + 1, totalPages);
      try {
        const src  = photoList[p];
        const img  = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
        const maxW = W - 28;
        const maxH = H - 42;
        const ratio = img.naturalHeight / img.naturalWidth;
        const iH    = Math.min(maxW * ratio, maxH);
        const iW    = iH / ratio;
        doc.addImage(src, 'JPEG', 14, 34, iW, iH);
      } catch { /* foto no cargó */ }
    }

    const d    = new Date(alb.fecha);
    const fecha = `${String(d.getDate()).padStart(2,'0')}-${String(d.getMonth()+1).padStart(2,'0')}-${d.getFullYear()}`;
    const nombre = (alb.nombre || '').replace(/\s+/g, '_');
    doc.save(`albaran_${alb.terminal}_${nombre}_${fecha}.pdf`);
    toast('PDF generado ✓', 'green');
  } catch (err) {
    toast('Error al generar PDF', 'red');
    console.error(err);
  }
}
