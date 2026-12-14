// js/pedidos-export.js — hoja «⬇ Exportar pedido» (un Excel POR PROVEEDOR; al exportar, sus líneas salen del pedido
// y quedan en el historial) y hoja «📜 Historial de pedidos» (ver, repetir sumando al pedido en curso, volver a
// descargar el Excel, borrar). El historial vive en este dispositivo (localStorage 'ioh'), como el propio pedido.
// La lógica pura está en pedidos-core.js. Pedido de Jose del 23-09-2026 (la encargada mezclaba proveedores en un pedido).
import { pedirDatosExport } from './export-datos.js';
import { openSheet, closeSheet, toast, esc } from './ui.js';
import { agruparPorProveedor, filasExcel, nombreArchivo, nuevaEntradaHistorial, recortaHistorial,
         quitarDelPedido, repetirEnPedido, fechaHoy, fmtFecha, HIST_KEY, HIST_MAX, pedidoUnico, filasExcelTF } from './pedidos-core.js';
import { PROVEEDORES_TF } from './proveedores-tf.js';
import { getEquivs, getAlias } from './equivs.js';

import { defaultTerminal } from './terminales.js';
import { getTienda } from './tienda.js';
const getOrders   = () => JSON.parse(localStorage.getItem('io') || '{}');
const saveOrders  = (o) => localStorage.setItem('io', JSON.stringify(o));
const getTerminal = () => defaultTerminal(getTienda(), localStorage.getItem('itp'));
const setTerminal = (t) => localStorage.setItem('itp', t);
const getUser     = () => localStorage.getItem('ic_user') || '';
const sleep       = (ms) => new Promise((r) => setTimeout(r, ms));

export function getHistory() {
  try { const h = JSON.parse(localStorage.getItem(HIST_KEY) || '[]'); return Array.isArray(h) ? h : []; }
  catch { return []; }
}
function saveHistory(h) { localStorage.setItem(HIST_KEY, JSON.stringify(recortaHistorial(h, HIST_MAX))); }

// SheetJS se carga solo cuando hace falta (igual que hacía Resumen)
function ensureXLSX() {
  return new Promise((resolve, reject) => {
    if (window.XLSX) return resolve(window.XLSX);
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    s.onload  = () => resolve(window.XLSX);
    s.onerror = () => reject(new Error('No se pudo cargar la librería de Excel (¿sin internet?)'));
    document.head.appendChild(s);
  });
}
// modo 'tf' = pedido único de Tenerife (columnas con el proveedor del pedido y su código); si no, el Excel por familia de siempre
async function descargaExcel(lineas, proveedor, terminal, user, fechaIso, modo) {
  const XLSX = await ensureXLSX();
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(modo === 'tf' ? filasExcelTF(lineas, user, terminal, proveedor) : filasExcel(lineas, user, terminal)), 'pedido');
  const nombre = nombreArchivo(proveedor, terminal, user, fechaIso || fechaHoy());
  XLSX.writeFile(wb, nombre);
  return nombre;
}

// Exporta un grupo (proveedor): Excel → historial → fuera del pedido en curso
async function exportarGrupo(g, terminal, onChange, modo) {
  const user = getUser();
  try { await descargaExcel(g.lines, g.family, terminal, user, null, modo); }
  catch (e) { toast(e.message || 'No se pudo generar el Excel', 'red', 4000); return false; }
  const ent = nuevaEntradaHistorial(g, terminal, user); if (modo === 'tf') ent.modo = 'tf';
  const h = getHistory(); h.unshift(ent); saveHistory(h);
  saveOrders(quitarDelPedido(getOrders(), g.lines.map((l) => l.ref)));
  toast(modo === 'tf' ? `Pedido para ${g.family}: ${g.refs} refs · ${g.uds} uds → Excel. Guardado en el historial; el pedido queda a cero.`
                      : `${g.family}: ${g.refs} refs · ${g.uds} uds → Excel. Guardado en el historial y quitado del pedido.`, 'green', 3400);
  if (onChange) onChange();
  return true;
}

// ── Proveedor del pedido único (Tenerife, 18-11-2026): allí un pedido lo sirve UN proveedor, elegido por la encargada ────────
const PROV_KEY = 'ipv';   // proveedor elegido para el pedido en curso (se recuerda en el dispositivo)
export function proveedorTF() { return localStorage.getItem(PROV_KEY) || ''; }
// v = nombre de la lista, '' (sin elegir) o '__otro__' (pide el nombre). Devuelve lo que queda guardado.
export function setProveedorTF(v, selEl) {
  if (v === '__otro__') {
    const n = (window.prompt('Nombre del proveedor:') || '').trim();
    if (!n) { if (selEl) selEl.value = proveedorTF(); return proveedorTF(); }
    v = n.toUpperCase();
  }
  localStorage.setItem(PROV_KEY, v || '');
  return v || '';
}
export function selectorProveedorHtml(id) {
  const cur = proveedorTF();
  const nombres = PROVEEDORES_TF.map((p) => p.nombre);
  const lista = (cur && !nombres.includes(cur) ? [cur] : []).concat(nombres);
  return `<select id="${id}" aria-label="Proveedor del pedido">
    <option value=""${cur ? '' : ' selected'}>— Elige el proveedor —</option>
    ${lista.map((n) => `<option value="${esc(n)}"${n === cur ? ' selected' : ''}>${esc(n)}</option>`).join('')}
    <option value="__otro__">✏️ Otro proveedor…</option>
  </select>`;
}

// Hoja «Excel del pedido» de Tenerife: todo el pedido en UN Excel para el proveedor elegido; al exportar, el pedido se vacía y queda
// en el historial con ese proveedor (para repetirlo). Las líneas sin código conocido de ese proveedor salen con la celda vacía.
function openExportSheetTF(all, onChange) {
  const pinta = () => {
    const prov = proveedorTF();
    const g = pedidoUnico(getOrders(), all, prov, getEquivs(), getAlias());
    if (!g.refs) { closeSheet(); toast('El pedido está vacío', 'amber'); return; }
    const term = getTerminal();
    openSheet(`
      <div class="ph-title">⬇ Excel del pedido</div>
      <div class="ph-sub">Un solo Excel con todo el pedido para el proveedor que elijas. Al exportarlo, el pedido se queda a cero y queda guardado en el historial para repetirlo.</div>
      <div class="xd-quien">👤 ${esc(getUser())} · Terminal ${term} <button type="button" id="ph-cambiar">Cambiar</button></div>
      <div class="ph-provbar"><span>Proveedor<br>del pedido</span>${selectorProveedorHtml('ph-prov')}</div>
      <div class="ph-list"><div class="ph-row">
        <div class="ph-info">
          <div class="ph-fam">${prov ? esc(prov) : 'Elige el proveedor arriba'}</div>
          <div class="ph-meta">${g.refs} refs · ${g.uds} uds${prov ? ` · ${g.conCodigo} de ${g.refs} con código del proveedor` : ''}</div>
        </div>
      </div></div>
      <button id="ph-tf" class="add-btn" ${prov ? '' : 'disabled style="opacity:0.4"'}>⬇ Excel del pedido</button>
      <div class="ph-meta" style="text-align:center;margin-top:8px">El Excel lleva el código Proxium y el código del proveedor de cada artículo (vacío si ese proveedor no lo tiene asociado).</div>
    `);
    const box = document.getElementById('sheet-content');
    document.getElementById('ph-cambiar').addEventListener('click', () => openExportSheet(all, onChange));
    document.getElementById('ph-prov')?.addEventListener('change', (e) => { setProveedorTF(e.target.value, e.target); pinta(); if (onChange) onChange(); });
    document.getElementById('ph-tf')?.addEventListener('click', async () => {
      const b = document.getElementById('ph-tf'); b.disabled = true; b.textContent = '…';
      await exportarGrupo(g, getTerminal(), onChange, 'tf');
      pinta();   // el pedido queda vacío → cierra la hoja
    });
  };
  pinta();
}

// ── Hoja «Exportar pedido» ────────────────────────────────────────────────────
// Antes de nada pregunta quién hace el pedido y para qué terminal: no se hereda del pedido anterior (14-12-2026)
export function openExportSheet(all, onChange) {
  const n = Object.values(getOrders()).filter((q) => q > 0);
  if (!n.length) { toast('El pedido está vacío', 'amber'); return; }
  pedirDatosExport({ titulo: '⬇ Exportar pedido', accion: 'Continuar', pregunta: '¿Quién hace el pedido?', preguntaTerm: '¿Para qué terminal es?',
    resumen: `${n.length} artículo${n.length === 1 ? '' : 's'} · ${n.reduce((a, b) => a + b, 0)} unidades` }, (d) => {
    setTerminal(d.terminal);
    if (onChange) onChange();
    if (getTienda() === 'tf') openExportSheetTF(all, onChange);   // 🏝 Tenerife: un Excel para el proveedor elegido
    else openExportSheetBCN(all, onChange);
  });
}

function openExportSheetBCN(all, onChange) {
  const pinta = () => {
    const grupos = agruparPorProveedor(getOrders(), all);
    if (!grupos.length) { closeSheet(); toast('El pedido está vacío', 'amber'); return; }
    const term = getTerminal();
    const totalRefs = grupos.reduce((s, g) => s + g.refs, 0), totalUds = grupos.reduce((s, g) => s + g.uds, 0);
    openSheet(`
      <div class="ph-title">⬇ Exportar pedido</div>
      <div class="ph-sub">Un Excel por proveedor. Al exportarlo, sus líneas se quitan del pedido en curso y quedan guardadas en el historial.</div>
      <div class="xd-quien">👤 ${esc(getUser())} · Terminal ${term} <button type="button" id="ph-cambiar">Cambiar</button></div>
      <div class="ph-list">
        ${grupos.map((g, i) => `
          <div class="ph-row">
            <div class="ph-info">
              <div class="ph-fam">${esc(g.family)}</div>
              <div class="ph-meta">${g.refs} refs · ${g.uds} uds</div>
            </div>
            <button class="ph-dl" data-i="${i}">⬇ Excel</button>
          </div>`).join('')}
      </div>
      <div class="ph-meta" style="text-align:right;margin:2px 2px 10px">${grupos.length} proveedor${grupos.length === 1 ? '' : 'es'} · ${totalRefs} refs · ${totalUds} uds</div>
      ${grupos.length > 1 ? `<button id="ph-all" class="add-btn">⬇ Exportar todos (${grupos.length} archivos)</button>
        <div class="ph-meta" style="text-align:center;margin-top:8px">Si el móvil pregunta si permite varias descargas, di que sí.</div>` : ''}
    `);
    const box = document.getElementById('sheet-content');
    document.getElementById('ph-cambiar').addEventListener('click', () => openExportSheet(all, onChange));
    box.querySelectorAll('.ph-dl').forEach((b) => b.addEventListener('click', async () => {
      b.disabled = true; b.textContent = '…';
      await exportarGrupo(grupos[+b.dataset.i], getTerminal(), onChange);
      pinta();
    }));
    document.getElementById('ph-all')?.addEventListener('click', async () => {
      const btn = document.getElementById('ph-all'); btn.disabled = true;
      let n = 0;
      for (const g of grupos) {
        if (n > 0) await sleep(700);                 // Chrome/Android acepta descargas seguidas si van espaciadas
        btn.textContent = `Exportando ${g.family}… (${n + 1}/${grupos.length})`;
        if (!(await exportarGrupo(g, getTerminal(), onChange))) break;
        n++;
      }
      pinta();
    });
  };
  pinta();
}

// ── Hoja «Historial de pedidos» ───────────────────────────────────────────────
export function openHistorySheet(all, onChange) {
  const pintaLista = () => {
    const h = getHistory();
    openSheet(`
      <div class="ph-title">📜 Historial de pedidos</div>
      <div class="ph-sub">Pedidos exportados desde este dispositivo (los ${HIST_MAX} últimos). Toca uno para verlo, repetirlo o descargarlo otra vez.</div>
      ${!h.length
        ? `<div class="empty-state"><div class="icon">📜</div><p>Todavía no hay pedidos exportados</p></div>`
        : `<div class="ph-list">${h.map((e, i) => `
            <button class="ph-row ph-btn" data-i="${i}">
              <div class="ph-info">
                <div class="ph-fam">${esc(e.proveedor)}</div>
                <div class="ph-meta">${fmtFecha(e.fecha)} ${esc(e.hora || '')}${e.terminal ? ' · Term. ' + esc(e.terminal) : ''}${e.user ? ' · ' + esc(e.user) : ''}</div>
              </div>
              <div class="ph-num">${e.refs}<small>refs</small></div>
              <div class="ph-num">${e.uds}<small>uds</small></div>
            </button>`).join('')}</div>`}
    `);
    document.getElementById('sheet-content').querySelectorAll('.ph-btn').forEach((b) =>
      b.addEventListener('click', () => pintaDetalle(getHistory()[+b.dataset.i])));
  };

  const pintaDetalle = (e) => {
    if (!e) { pintaLista(); return; }
    openSheet(`
      <button class="ph-back" id="ph-back">← Historial</button>
      <div class="ph-title">${esc(e.proveedor)}</div>
      <div class="ph-sub">${fmtFecha(e.fecha)} ${esc(e.hora || '')}${e.terminal ? ' · Term. ' + esc(e.terminal) : ''}${e.user ? ' · ' + esc(e.user) : ''} · ${e.refs} refs · ${e.uds} uds</div>
      <div class="prod-list ph-lines">
        ${(e.lineas || []).map((l) => `
          <div class="prod-item ph-line">
            <div style="flex:1;min-width:0">
              <div class="prod-name">${esc(l.name)}</div>
              <div class="ph-meta">${esc(l.ref)}${l.ean ? ' · ' + esc(l.ean) : ''}</div>
            </div>
            <div class="prod-qty-badge">${l.qty}<small>uds</small></div>
          </div>`).join('')}
      </div>
      <button id="ph-repeat" class="add-btn">🔁 Repetir pedido</button>
      <div class="ph-meta" style="text-align:center;margin:6px 0 12px">Añade estas líneas al pedido en curso (si algo ya estaba, se suma). Luego cambia lo que quieras y exporta.</div>
      <button id="ph-again" class="ph-secondary">⬇ Volver a descargar el Excel</button>
      <div id="ph-del-area"><button id="ph-del" class="ph-danger">🗑 Borrar del historial</button></div>
    `);
    document.getElementById('ph-back').addEventListener('click', pintaLista);
    document.getElementById('ph-repeat').addEventListener('click', () => {
      const r = repetirEnPedido(getOrders(), e.lineas, all);
      saveOrders(r.orders);
      if (e.modo === 'tf' && e.proveedor) setProveedorTF(e.proveedor);   // 🏝 el pedido repetido vuelve con su proveedor elegido
      const partes = [];
      if (r.anadidos)     partes.push(`${r.anadidos} añadido${r.anadidos === 1 ? '' : 's'} al pedido`);
      if (r.sumados)      partes.push(`${r.sumados} sumado${r.sumados === 1 ? '' : 's'} a lo que ya había`);
      if (r.desconocidos) partes.push(`${r.desconocidos} ya no está${r.desconocidos === 1 ? '' : 'n'} en el catálogo`);
      toast(`🔁 ${e.proveedor}: ${partes.join(' · ') || 'nada que añadir'}`, 'green', 3800);
      closeSheet();
      if (onChange) onChange();
    });
    document.getElementById('ph-again').addEventListener('click', async () => {
      const b = document.getElementById('ph-again'); b.disabled = true;
      try { await descargaExcel(e.lineas, e.proveedor, e.terminal || getTerminal(), e.user || getUser(), e.fecha, e.modo); toast('Excel descargado de nuevo', 'green'); }
      catch (err) { toast(err.message || 'No se pudo generar el Excel', 'red', 4000); }
      b.disabled = false;
    });
    document.getElementById('ph-del').addEventListener('click', () => {
      const area = document.getElementById('ph-del-area');
      area.innerHTML = `<div class="ph-confirm"><span>¿Borrar este pedido del historial?</span>
        <button id="ph-del-no" class="ph-secondary" style="flex:1;margin:0">Cancelar</button>
        <button id="ph-del-si" class="ph-danger" style="flex:1;margin:0">Sí, borrar</button></div>`;
      document.getElementById('ph-del-no').addEventListener('click', () => pintaDetalle(e));
      document.getElementById('ph-del-si').addEventListener('click', () => {
        saveHistory(getHistory().filter((x) => x.id !== e.id));
        toast('Pedido borrado del historial', 'amber');
        if (onChange) onChange();
        pintaLista();
      });
    });
  };

  pintaLista();
}
