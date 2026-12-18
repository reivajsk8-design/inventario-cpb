// js/recepcion-pedido-core.js — lógica PURA de «comparar la Recepción con el pedido» (sin DOM; tests/recepcion-pedido-core.test.mjs).
// Jose, 18-12-2026: un albarán = un pedido = un proveedor. El pedido llega del historial de la PDA ('ioh') o del Excel que
// exporta la pestaña Pedidos (lo manda la chica por correo y se abre en la PDA que cuenta). Lo pedido va en `esperado`.

import { tieneCodigo, claveDe, problemaDe, tiendaPrecio } from './recepcion-core.js';

const txt = (v) => (v == null ? '' : String(v)).trim();
const norm = (s) => txt(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ');
const cant = (v) => { const n = Math.trunc(Number(String(v ?? '').replace(',', '.'))); return Number.isFinite(n) && n > 0 ? n : 0; };
const p2 = (n) => String(n).padStart(2, '0');

// Columnas por nombre (sin mayúsculas ni acentos): los dos Excels de pedidos-core (Barcelona y Tenerife)
const COLS = {
  ref: ['ref', 'codigo proxium'],
  ean: ['ean'],
  nombre: ['nombre'],
  qty: ['cantidad pedida'],
  prov: ['proveedor del pedido', 'familia'],
  user: ['usuario'],
  terminal: ['terminal'],
};

// pedido_GAVI_FASHION_TermE_Stanislava_04-10-2026.xlsx → proveedor «GAVI FASHION», fecha «04/10/2026»
function delNombre(nombreArchivo) {
  const base = txt(nombreArchivo).replace(/\.[^.]+$/, '');
  const m = /^pedido_(.+?)(?:_Term[^_]*)?_[^_]+_(\d{2})-(\d{2})-(\d{4})$/i.exec(base);
  if (!m) return { proveedor: '', fecha: '' };
  return { proveedor: m[1].replace(/_/g, ' ').trim(), fecha: `${m[2]}/${m[3]}/${m[4]}` };
}

// filas = sheet_to_json(header:1). Devuelve {ok, pedido} o {ok:false, error}
export function leePedidoFilas(filas, nombreArchivo = '') {
  const rows = Array.isArray(filas) ? filas : [];
  let cab = -1, idx = null;
  for (let i = 0; i < Math.min(rows.length, 15) && cab < 0; i++) {
    const celdas = (rows[i] || []).map(norm);
    if (!celdas.includes('cantidad pedida')) continue;
    cab = i;
    idx = {};
    for (const [k, nombres] of Object.entries(COLS)) {
      for (const n of nombres) { const j = celdas.indexOf(n); if (j >= 0) { idx[k] = j; break; } }
    }
  }
  if (cab < 0) return { ok: false, error: 'Este Excel no es un pedido: no tiene la columna «Cantidad pedida».' };
  if (idx.ref == null && idx.ean == null) return { ok: false, error: 'Este Excel no tiene la columna de referencia ni la de EAN.' };
  const col = (r, k) => (idx[k] == null ? '' : txt(r[idx[k]]));
  const porClave = new Map();
  let user = '', terminal = '', prov = '';
  for (const r of rows.slice(cab + 1)) {
    if (!Array.isArray(r)) continue;
    const qty = cant(r[idx.qty]);
    const ref = col(r, 'ref'), ean = col(r, 'ean').replace(/\.0+$/, '');
    if (!qty || (!ref && !ean)) continue;
    user = user || col(r, 'user'); terminal = terminal || col(r, 'terminal'); prov = prov || col(r, 'prov');
    const clave = ref ? 'r' + ref : 'e' + ean;
    const ya = porClave.get(clave);
    if (ya) ya.qty += qty;
    else porClave.set(clave, { ref, ean, nombre: col(r, 'nombre'), qty });
  }
  if (!porClave.size) return { ok: false, error: 'El pedido no tiene ningún artículo con cantidad.' };
  const dn = delNombre(nombreArchivo);
  return { ok: true, pedido: { origen: 'excel', nombre: txt(nombreArchivo), proveedor: prov || dn.proveedor, user, terminal, fecha: dn.fecha,
    lineas: [...porClave.values()] } };
}

// Entrada del historial de Pedidos de esta PDA (pedidos-core nuevaEntradaHistorial) → mismo formato
export function pedidoDeHistorial(e) {
  const f = txt(e && e.fecha).split('-');
  const fecha = f.length === 3 ? `${f[2]}/${f[1]}/${f[0]}` : txt(e && e.fecha);
  const porClave = new Map();
  for (const l of (e && e.lineas) || []) {
    const qty = cant(l.qty), ref = txt(l.ref), ean = txt(l.ean);
    if (!qty || (!ref && !ean)) continue;
    const clave = ref ? 'r' + ref : 'e' + ean;
    const ya = porClave.get(clave);
    if (ya) ya.qty += qty; else porClave.set(clave, { ref, ean, nombre: txt(l.name), qty });
  }
  return { origen: 'historial', nombre: `${txt(e && e.proveedor)} · ${fecha}${e && e.hora ? ' ' + e.hora : ''}`, proveedor: txt(e && e.proveedor),
    user: txt(e && e.user), terminal: txt(e && e.terminal), fecha, lineas: [...porClave.values()] };
}

// ── Cargar / quitar el pedido en la recepción ────────────────────
// Lo pedido va en `esperado` (bloqueado en la UI). buscarRef(ref) → producto de la base | null.
// conservar(key) → true para no borrar un pendiente (p. ej. porque tiene fotos); los que tienen nota se quedan siempre
export function quitaPedido(rec, conservar = () => false) {
  const lineas = rec.lineas.filter((l) => !(l.delPedido && l.uds === 0 && !l.nota && !conservar(l.key))).map((l) => {
    const n = { ...l };
    if (l.delPedido || l.noPedido) n.esperado = 'esperadoAlbaran' in l ? l.esperadoAlbaran : '';   // vuelve lo que ponía el albarán
    delete n.delPedido; delete n.noPedido; delete n.esperadoAlbaran;
    return n;
  });
  return { ...rec, pedido: null, lineas };
}

// productosDe(ean) → todos los productos de la base con ese código (opcional: el mismo EAN puede estar en Barcelona y en Tenerife)
// Las líneas juntadas dejan su clave en `fusion` (la pantalla mueve sus fotos a la línea que queda).
export function cargaPedido(rec, pedido, buscarRef, tiendaPda, productosDe = () => []) {
  const r0 = rec.pedido ? quitaPedido(rec) : rec;
  const t = tiendaPrecio(r0, tiendaPda);
  const lineas = r0.lineas.map((l) => ({ ...l }));
  const usadas = new Set();
  const claves = new Set(lineas.map((l) => l.key));
  const quitar = new Set();
  const guardaAlb = (l) => ('esperadoAlbaran' in l ? l.esperadoAlbaran : l.esperado);
  for (const pl of pedido.lineas || []) {
    const p = pl.ref ? buscarRef(pl.ref) : null;
    const ean = txt(pl.ean) || txt(p && p.ean);
    const casa = (l, j) => !usadas.has(j) && !quitar.has(j) && ((ean && tieneCodigo(l, ean)) || (pl.ref && l.ref === pl.ref)
      || (pl.ref && l.ean && productosDe(l.ean).some((x) => x && x.ref === pl.ref)));
    const idx = lineas.map((l, j) => (casa(l, j) ? j : -1)).filter((j) => j >= 0);
    if (idx.length) {
      // lo ya leído de ese artículo (EAN principal, EANs extra…) se junta en una sola línea del pedido
      const [i, ...resto] = idx;
      const l = lineas[i];
      let n = { ...l, ref: l.ref || pl.ref, nombre: l.nombre || (p && p.name) || pl.nombre, esperado: pl.qty, esperadoAlbaran: guardaAlb(l), delPedido: true,
        codigos: [...(l.codigos || [])] };
      for (const j of resto) {
        const o = lineas[j];
        n.uds += o.uds;
        for (const c of [o.ean, ...(o.codigos || [])]) if (c && !tieneCodigo(n, c)) n.codigos.push(c);
        if (o.nota) n.nota = n.nota ? `${n.nota}; ${o.nota}` : o.nota;
        if (!n.problema && o.problema) n.problema = o.problema;
        n.fusion = [...(n.fusion || []), o.key];
        quitar.add(j);
      }
      delete n.noPedido;
      lineas[i] = n;
      usadas.add(i);
      continue;
    }
    let key = ean ? claveDe(ean) : 'p' + pl.ref;
    for (let n = 2; claves.has(key); n++) key = `${ean ? claveDe(ean) : 'p' + pl.ref}_${n}`;
    claves.add(key);
    lineas.push({ key, ean, ref: pl.ref, nombre: (p && p.name) || pl.nombre, uds: 0, esperado: pl.qty, nota: '',
      problema: p ? problemaDe(p, t) : 'sin_alta', delPedido: true, codigos: [] });
    usadas.add(lineas.length - 1);
  }
  lineas.forEach((l, j) => { if (!usadas.has(j) && !quitar.has(j)) { l.esperadoAlbaran = guardaAlb(l); l.esperado = 0; l.noPedido = true; } });
  const meta = { origen: pedido.origen, nombre: pedido.nombre, proveedor: pedido.proveedor, user: pedido.user, terminal: pedido.terminal,
    fecha: pedido.fecha, lineas: (pedido.lineas || []).length, uds: (pedido.lineas || []).reduce((a, l) => a + l.qty, 0) };
  return { ...r0, proveedor: txt(r0.proveedor) || txt(pedido.proveedor), pedido: meta, lineas: lineas.filter((_, j) => !quitar.has(j)) };
}

// ── Casar lo leído ───────────────────────────────────────────────
// productos = TODOS los de la base que casan con el código leído (un EAN puede estar en Barcelona y en Tenerife)
export function lineaPorProductos(rec, productos) {
  for (const p of productos || []) {
    const l = rec.lineas.find((x) => x.delPedido && x.ref && x.ref === p.ref);
    if (l) return l.key;
  }
  return null;
}

// Asocia un código a una línea (genéricos: imanes, chanclas…). Sin EAN, pasa a ser su EAN; si no, se añade a `codigos`.
export function asociaCodigo(rec, key, ean) {
  const e = txt(ean);
  return { ...rec, lineas: rec.lineas.map((l) => {
    if (l.key !== key || !e || tieneCodigo(l, e)) return l;
    if (!l.ean && !l.delPedido) return { ...l, ean: e };   // en una línea del pedido el código va aparte: sigue siendo su ref de Proxium
    return { ...l, codigos: [...(l.codigos || []), e] };
  }) };
}

export function sumaEnLinea(rec, key, n = 1) {
  const k = cant(n) || 1;
  let linea = null;
  const lineas = rec.lineas.map((l) => (l.key === key ? (linea = { ...l, uds: l.uds + k }) : l));
  return { rec: { ...rec, lineas }, linea };
}

// Para «Es de una línea del pedido…»: lo pedido que no ha llegado entero; primero lo que no tiene código de barras
export function pendientesElegibles(rec) {
  const sinCod = (l) => !l.ean && !(l.codigos && l.codigos.length);
  return rec.lineas.filter((l) => l.delPedido && l.uds < l.esperado)
    .sort((a, b) => (sinCod(b) - sinCod(a)) || String(a.nombre).localeCompare(String(b.nombre), 'es'));
}

export function progresoPedido(rec) {
  if (!rec.pedido) return null;
  const ls = rec.lineas.filter((l) => l.delPedido);
  return { articulos: ls.length, llegados: ls.filter((l) => l.uds > 0).length, completos: ls.filter((l) => l.uds === l.esperado).length,
    uds: ls.reduce((a, l) => a + l.uds, 0), udsPedidas: ls.reduce((a, l) => a + l.esperado, 0) };
}
