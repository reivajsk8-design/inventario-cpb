// js/tabaco-core.js — lógica pura del control de tabaco del almacén (sin DOM). Tests: node --test tests/tabaco-core.test.mjs
export const TIPOS = ['inventario', 'salida', 'recepcion', 'entrada', 'anulacion', 'regularizacion'];
const RE_TABACO = /CART[OÓ]N|PICADURA|BOLSA|TEREA|HEETS|\bRYO\b|CIGAR|TABAC|POUCH|\bPUROS?\b/i;

export function esTabaco(p) {
  if (!p) return false;
  const fam = String(p.family || '').toUpperCase().trim();
  if (fam === 'TABACO CANARIO') return true;
  return fam === 'CISA' && RE_TABACO.test(String(p.name || ''));
}

export function nuevoId(prefijo = 'm') { return prefijo + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
export function nuevoSalt() { const a = new Uint8Array(8); globalThis.crypto.getRandomValues(a); return Array.from(a, b => b.toString(16).padStart(2, '0')).join(''); }
export async function sha256Hex(str) {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}
// Los PIN se guardan derivados con PBKDF2 (60.000 vueltas de SHA-256): así, aunque alguien
// copie el estado del móvil, probar los 10.000 PIN de 4 dígitos deja de ser instantáneo.
// Devuelve 32 bytes en hexadecimal (64 caracteres), igual que antes.
export async function hashPin(pin, salt) {
  const enc = new TextEncoder();
  const clave = await globalThis.crypto.subtle.importKey('raw', enc.encode(String(pin)), 'PBKDF2', false, ['deriveBits']);
  const bits = await globalThis.crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(String(salt)), iterations: 60000 }, clave, 256);
  return Array.from(new Uint8Array(bits), b => b.toString(16).padStart(2, '0')).join('');
}
export function pinValido(pin) { return /^\d{4,6}$/.test(String(pin)); }

export function nuevoEstado(terminal, admin) {
  return { v: 1, terminal, creado: new Date().toISOString(), admin, personas: [], ajustes: { horasAvisoVale: 2, recepcion: false },
    movs: [], stock: {}, seq: 0, lastHash: '0', salidaEnCurso: null, entradaEnCurso: null, inventarioEnCurso: null };
}
// La recepción en tienda es opcional: apagada, quien saca el tabaco lo entra en tienda y la salida nace entregada
// (extra.sinRecepcion), sin quedar «en camino». Un estado antiguo sin la clave cuenta como apagada.
export function recepcionActiva(estado) { return !!(estado && estado.ajustes && estado.ajustes.recepcion); }

// Cambiar la terminal en Ajustes solo etiqueta los movimientos NUEVOS: el stock sigue siendo el de este móvil. Con
// movimientos ya hechos se pregunta antes ('' = no hace falta). La terminal que se nombra es la de los movimientos
// guardados, no la del ajuste: si ya se cambió una vez por error, el ajuste diría la que no es.
export function avisoCambioTerminal(estado, nueva) {
  if (!estado.movs.length || nueva === estado.terminal) return '';
  const deQuien = [...new Set(estado.movs.map(m => m.terminal))].join(' y ');
  return `Este móvil ya tiene stock de la Terminal ${deQuien}. Cambiar la terminal no cambia el stock. Para Tenerife, crea el control en un móvil nuevo.\n\n¿Cambiarla de todas formas?`;
}

// De dónde viene una entrada al almacén. En Tenerife el tabaco llega de dos proveedores: Casemates Iberia (que es
// CISA) y Cebelander S.L.; en las terminales de Barcelona, solo de CISA.
export function motivosEntrada(terminal) {
  return ['Llegada CISA', ...(terminal === 'TF' ? ['Llegada Cebelander'] : []), 'Vuelve de tienda', 'Otro'];
}

export function canonical(obj) {
  return JSON.stringify(obj, (k, v) => (v && typeof v === 'object' && !Array.isArray(v))
    ? Object.keys(v).sort().reduce((o, key) => { o[key] = v[key]; return o; }, {}) : v);
}

export function normLineas(lineas) {
  const out = [];
  for (const l of lineas || []) {
    if (!l || !l.ref) continue;
    const qty = Math.trunc(Number(l.qty));
    if (!(qty > 0)) continue;
    out.push({ ref: String(l.ref).trim(), name: String(l.name || '').trim(), ean: String(l.ean || '').trim(), qty });
  }
  return out;
}
export function totalLineas(lineas) { return (lineas || []).reduce((a, l) => a + (Number(l.qty) || 0), 0); }

export function hashDe(mov) { const { hash, ...resto } = mov; return sha256Hex(resto.prevHash + '|' + canonical(resto)); }

export async function crearMovimiento(estado, { tipo, persona, lineas, nota = '', extra = {}, ts = null }) {
  if (!TIPOS.includes(tipo)) throw new Error('Tipo de movimiento desconocido: ' + tipo);
  const mov = { id: nuevoId(), seq: (estado.seq || 0) + 1, ts: ts || new Date().toISOString(), tipo, terminal: estado.terminal,
    persona: { id: persona.id, nombre: persona.nombre }, lineas: normLineas(lineas), nota: String(nota || ''), extra: extra || {}, prevHash: estado.lastHash || '0' };
  mov.hash = await hashDe(mov);
  return mov;
}

export async function verificarCadena(movs) {
  let prev = '0';
  for (let i = 0; i < movs.length; i++) {
    const m = movs[i];
    if (m.seq !== i + 1) return { ok: false, rotoEn: m.seq, motivo: 'falta o sobra un movimiento' };
    if (m.prevHash !== prev) return { ok: false, rotoEn: m.seq, motivo: 'el eslabón anterior no coincide' };
    if (await hashDe(m) !== m.hash) return { ok: false, rotoEn: m.seq, motivo: 'contenido modificado' };
    prev = m.hash;
  }
  return { ok: true, rotoEn: null, ultimo: prev, n: movs.length };
}

export function indexarPorId(movs) { const o = {}; for (const m of movs) o[m.id] = m; return o; }

export function aplicarMovimiento(stock, mov, porId = {}) {
  const s = { ...stock };
  const suma = (lineas, signo) => { for (const l of lineas) s[l.ref] = (s[l.ref] || 0) + signo * l.qty; };
  const e = mov.extra || {};
  if (mov.tipo === 'inventario') {
    if (e.completo) for (const r of Object.keys(s)) s[r] = 0;
    for (const l of mov.lineas) s[l.ref] = l.qty;
    for (const r of e.ceros || []) s[r] = 0;
  } else if (mov.tipo === 'salida') suma(mov.lineas, -1);
  else if (mov.tipo === 'entrada') suma(mov.lineas, +1);
  else if (mov.tipo === 'anulacion') {
    const a = porId[e.anulaId];
    if (a && a.tipo === 'salida') suma(a.lineas, +1);
    if (a && a.tipo === 'entrada') suma(a.lineas, -1);
  }
  for (const r of Object.keys(s)) if (s[r] === 0) delete s[r];
  return s;
}
export function calcularStock(movs) { const porId = indexarPorId(movs); return movs.reduce((s, m) => aplicarMovimiento(s, m, porId), {}); }

export function infoRefs(movs) {
  const o = {};
  for (const m of movs) for (const l of m.lineas) o[l.ref] = { name: l.name || (o[l.ref] && o[l.ref].name) || '', ean: l.ean || (o[l.ref] && o[l.ref].ean) || '' };
  return o;
}

export function diferenciasInventario(stock, contado, completo, info = {}) {
  const refs = new Set([...Object.keys(contado), ...(completo ? Object.keys(stock) : [])]);
  const out = [];
  for (const ref of refs) {
    const teorico = stock[ref] || 0, c = Math.max(0, Math.trunc(Number(contado[ref] ?? 0)));
    out.push({ ref, name: (info[ref] && info[ref].name) || '', ean: (info[ref] && info[ref].ean) || '', teorico, contado: c, dif: c - teorico });
  }
  return out.sort((a, b) => a.ref.localeCompare(b.ref));
}
// Pedido esperado contra lo contado al recibir: primero lo que falta (lo no contado cuenta como 0), luego lo que sobra, luego lo cuadrado.
export function diferenciasPedido(esperado, contado, info = {}) {
  const pedido = new Map((esperado || []).map(l => [l.ref, l]));
  const out = [];
  for (const ref of new Set([...pedido.keys(), ...Object.keys(contado || {})])) {
    const l = pedido.get(ref), src = l || info[ref] || {}, esp = l ? l.qty : 0;
    const recibido = Math.max(0, Math.trunc(Number((contado || {})[ref] ?? 0)));
    out.push({ ref, name: src.name || '', ean: src.ean || '', esperado: esp, recibido, dif: recibido - esp, sinContar: !!l && !Object.prototype.hasOwnProperty.call(contado || {}, ref) });
  }
  const grupo = d => d.dif < 0 ? 0 : d.dif > 0 ? 1 : 2;
  return out.sort((a, b) => grupo(a) - grupo(b) || (grupo(a) === 0 ? a.dif - b.dif : grupo(a) === 1 ? b.dif - a.dif : a.ref.localeCompare(b.ref)));
}

export function anulados(movs) { const s = new Set(); for (const m of movs) if (m.tipo === 'anulacion') s.add((m.extra || {}).anulaId); return s; }

export function valesPendientes(movs, ahora = Date.now(), horasAviso = 2) {
  const an = anulados(movs), recibidos = new Set(movs.filter(m => m.tipo === 'recepcion').map(m => m.extra.valeId));
  return movs.filter(m => m.tipo === 'salida' && !an.has(m.id) && !recibidos.has(m.id) && !(m.extra || {}).sinRecepcion)
    .map(m => { const horas = (ahora - Date.parse(m.ts)) / 36e5; return { ...m, horas, tarde: horas >= horasAviso }; });
}
export function siguienteVale(movs) { return 'V-' + String(movs.filter(m => m.tipo === 'salida').length + 1).padStart(4, '0'); }

// Un movimiento anulado (p. ej. la entrada de un pedido equivocado) ya no deja descuadres pendientes.
export function descuadres(movs) {
  const reg = new Map(), an = anulados(movs);
  for (const m of movs) if (m.tipo === 'regularizacion') for (const id of (m.extra || {}).descuadreIds || []) reg.set(id, m);
  const out = [];
  for (const m of movs) {
    if (an.has(m.id)) continue;
    for (const d of (m.extra || {}).diferencias || []) {
      if (!d.dif) continue;
      const id = m.id + ':' + d.ref, r = reg.get(id);
      const ped = m.tipo === 'entrada' && (m.extra || {}).pedido;
      out.push({ id, movId: m.id, seq: m.seq, ts: m.ts, tipo: ped ? 'pedido' : m.tipo === 'recepcion' ? 'transito' : 'inventario', ref: d.ref, name: d.name || '', ean: d.ean || '',
        dif: d.dif, persona: m.persona.nombre, vale: ped ? etiquetaPedido(ped) : (m.extra || {}).vale || '', estado: r ? 'regularizado' : 'pendiente', regularizadoTs: r ? r.ts : null, barco: r ? (r.extra.barco || '') : '' });
    }
  }
  return out;
}

export function parseFilasStock(rows) {
  const norm = v => String(v ?? '').trim(), low = v => norm(v).toLowerCase();
  const REF = ['ref', 'artículo', 'articulo', 'código', 'codigo'], QTY = ['almacén', 'almacen', 'cantidad', 'stock', 'disponible'], NOM = ['nombre', 'descripción', 'descripcion'];
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const h = (rows[i] || []).map(low);
    const iRef = h.findIndex(c => REF.includes(c)); if (iRef < 0) continue;
    // «Detalle del stock» de Proxium (Tenerife): la cantidad va en «Stock» y «Almacén» es el NÚMERO de almacén
    // (04-11-2026); en el export de Conteos no hay columna «Stock» a secas (es «Stock sistema») y manda «Almacén»
    const iQty = h.includes('stock') ? h.indexOf('stock') : QTY.map(q => h.indexOf(q)).find(x => x >= 0); if (iQty === undefined) continue;
    const iNom = NOM.map(q => h.indexOf(q)).find(x => x >= 0), iEan = h.indexOf('ean');
    const porRef = new Map();
    let saltadas = 0;
    for (const r of rows.slice(i + 1)) {
      const ref = norm(r[iRef]); if (!ref) continue;
      // Celda de cantidad VACÍA (el Excel no dice cuántos hay) no es lo mismo que un 0
      // («los he contado y no hay ninguno»): esa fila se salta, no se carga como cero.
      const cruda = r[iQty];
      if (cruda === '' || cruda === null || cruda === undefined || norm(cruda) === '') { saltadas++; continue; }
      const q = Math.trunc(Number(norm(cruda).replace(',', '.')));
      if (!Number.isFinite(q) || q < 0) { saltadas++; continue; }
      // el mismo artículo en varias filas (partidas de Proxium, o dos personas en Conteos) se suma;
      // Proxium pone varios EAN separados por «;»: se queda el primero
      const prev = porRef.get(ref);
      if (prev) { prev.qty += q; continue; }
      porRef.set(ref, { ref, name: iNom !== undefined ? norm(r[iNom]) : '', ean: iEan >= 0 ? norm(r[iEan]).split(';')[0].trim() : '', qty: q });
    }
    const todas = [...porRef.values()];
    return { lineas: todas.filter(l => l.qty > 0), ceros: todas.filter(l => l.qty === 0).map(l => l.ref), saltadas, cabecera: i + 1 };
  }
  throw new Error('No encontré la cabecera: espero "REF + Almacén" (export de Conteos), "Artículo + Cantidad" (Proxium) o "Código + Stock" (Detalle del stock de Proxium)');
}

// Pedido esperado: el Excel de compra de TransferScan (también sirve Conteos o Proxium). Las filas del
// mismo código se suman (dobles partidos, varias partidas); las que no traen código (artículo aún sin
// alta en Proxium) se cuentan en sinCodigo (y su descripción y cantidad en sinCodigoFilas, para poder
// decir cuáles son) y no se cargan. La columna se elige por prioridad de alias.
export function parseFilasPedido(rows) {
  const norm = v => String(v ?? '').trim(), low = v => norm(v).toLowerCase();
  const REF = ['código proxium', 'codigo proxium', 'ref', 'artículo', 'articulo', 'código', 'codigo'], QTY = ['unidades', 'almacén', 'almacen', 'cantidad', 'stock', 'disponible'], NOM = ['descripción', 'descripcion', 'nombre'];
  const col = (h, alias) => { for (const a of alias) { const x = h.indexOf(a); if (x >= 0) return x; } return -1; };
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const h = (rows[i] || []).map(low);
    const iRef = col(h, REF), iQty = col(h, QTY); if (iRef < 0 || iQty < 0) continue;
    const iNom = col(h, NOM), iEan = h.indexOf('ean');
    const porRef = new Map();
    let sinCodigo = 0, saltadas = 0;
    const sinCodigoFilas = [];
    for (const r of rows.slice(i + 1)) {
      const f = r || [], ref = norm(f[iRef]), cruda = norm(f[iQty]);
      const q = cruda === '' ? NaN : Math.trunc(Number(cruda.replace(',', '.'))), vale = Number.isFinite(q) && q > 0;
      if (!ref) { if (vale) { sinCodigo++; sinCodigoFilas.push({ name: iNom >= 0 ? norm(f[iNom]) : '', qty: q }); } continue; }
      if (!vale) { saltadas++; continue; }
      const name = iNom >= 0 ? norm(f[iNom]) : '', ean = iEan >= 0 ? norm(f[iEan]) : '';
      const l = porRef.get(ref);
      if (!l) { porRef.set(ref, { ref, name, ean, qty: q }); continue; }
      l.qty += q; if (!l.name) l.name = name; if (!l.ean) l.ean = ean;
    }
    return { lineas: [...porRef.values()], sinCodigo, sinCodigoFilas, saltadas, cabecera: i + 1 };
  }
  throw new Error('No encontré la cabecera: espero "Código Proxium + Unidades" (TransferScan), "REF + Almacén" (Conteos) o "Artículo + Cantidad" (Proxium)');
}
// Proveedor, factura y ARC desde el nombre que pone TransferScan: COMPRA_<prov>_FT<factura>_ARC-<arc>.xlsx
// El ARC acaba en el primer espacio, paréntesis o punto: se tolera el « (3)» que añade el navegador
// (Gmail/Android) a la segunda descarga del mismo archivo.
export function refPedidoDeNombre(nombre) {
  const m = /^COMPRA_([^_]+)_FT(.+?)_ARC-([^.\s()]+)(?:\s*\(\d+\))?\.xlsx?$/i.exec(String(nombre ?? ''));
  return m ? { proveedor: m[1], factura: m[2], arc: m[3] } : { proveedor: '', factura: '', arc: '' };
}

// De quién es un pedido, por el nombre de su Excel: 'Llegada CISA' (CISA o Casemates), 'Llegada Cebelander' o ''
// si no se puede saber (no lo dice, o nombra a los dos). Con '' hay que preguntarlo: nunca se da por hecho.
export function motivoDePedido(pedido) {
  const p = pedido || {};
  const t = ` ${p.proveedor || ''} ${p.archivo || ''} `.toUpperCase().replace(/[^A-Z0-9]+/g, ' ');   // palabras sueltas: «PRECISA» no es CISA
  const cisa = / (CISA|CASEMATES?) /.test(t), cebelander = / CEBELANDER /.test(t);
  return cisa === cebelander ? '' : cisa ? 'Llegada CISA' : 'Llegada Cebelander';
}

// Lo que se ofrece al preguntar de quién es un pedido: los motivos de su terminal, menos lo que vuelve de tienda.
export function motivosPedido(terminal) {
  return motivosEntrada(terminal).filter(m => m !== 'Vuelve de tienda');
}

// Cómo se nombra un pedido en pantalla y en el Excel: por su factura si la hay; si no, por el archivo.
export function etiquetaPedido(pedido) {
  const p = pedido || {}, ft = String(p.factura ?? '').trim();
  return ft ? 'FT ' + ft : String(p.archivo ?? '');
}

export function fmtFecha(iso) { const d = new Date(iso); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); }
export function fmtHora(iso) { const d = new Date(iso); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
export function mismoDia(a, b) { return fmtFecha(a) === fmtFecha(b); }

export function detalleMov(m) {
  const e = m.extra || {};
  switch (m.tipo) {
    case 'inventario': return (e.completo ? 'completo' : 'parcial') + (e.origen === 'excel' ? ' · Excel ' + (e.archivo || '') : '');
    case 'recepcion': return 'recibe ' + (e.vale || '') + (e.mismaPersona ? ' · MISMA PERSONA QUE SACÓ' : '');
    case 'entrada': return e.pedido ? `${e.motivo} · pedido ${etiquetaPedido(e.pedido)} · ${e.pedido.recibidoTotal} de ${e.pedido.esperadoTotal}` : e.motivo || '';
    case 'anulacion': return 'anula #' + e.anulaSeq + (e.motivo ? ': ' + e.motivo : '');
    case 'regularizacion': return (e.descuadreIds || []).length + ' descuadres · barco ' + (e.barco || '—');
    default: return e.destino ? 'a ' + e.destino : '';
  }
}

// En qué ha quedado un movimiento: anulado, el vale en camino o ya recibido (y si lo recibió
// quien lo sacó). Lo usan el histórico de la pantalla y la columna «Estado» del Excel.
export function estadoMov(m, movs) {
  if (anulados(movs).has(m.id)) return 'ANULADA';
  if (m.tipo === 'salida') return (m.extra || {}).sinRecepcion ? 'entregada' : movs.some(x => x.tipo === 'recepcion' && (x.extra || {}).valeId === m.id) ? 'recibido' : 'en camino';
  if (m.tipo === 'recepcion') return (m.extra || {}).mismaPersona ? 'recibido · misma persona' : 'recibido';
  return '';
}

// Texto de la recepción de un pedido (hoja «✅ Recepción registrada» y el texto que se comparte).
export function resumenRecepcion(m) {
  const e = m.extra || {}, p = e.pedido || {}, difs = e.diferencias || [];
  const arts = n => n + (n === 1 ? ' artículo' : ' artículos');
  const vineta = d => `• ${d.name} (${d.ref}): pedido ${d.esperado}, recibido ${d.recibido} (${d.dif > 0 ? '+' : ''}${d.dif})` + (d.sinContar ? ' · sin contar' : '');
  const lineas = ['📦 Recepción pedido' + (p.proveedor ? ' ' + p.proveedor : '') + ' · ' + etiquetaPedido(p) + (p.arc ? ' · ARC …' + String(p.arc).slice(-4) : ''),
    `Terminal ${m.terminal} · ${fmtFecha(m.ts)} ${fmtHora(m.ts)} · ${m.persona.nombre}`];
  if (!difs.length) lineas.push(`✅ Llegó todo · ${arts(p.nArticulos)} · ${p.recibidoTotal} uds`);
  else {
    const faltan = difs.filter(d => d.dif < 0), sobran = difs.filter(d => d.dif > 0);
    if (faltan.length) lineas.push('⚠ Faltan:', ...faltan.map(vineta));
    if (sobran.length) lineas.push('Sobran:', ...sobran.map(vineta));
  }
  if (m.nota) lineas.push('Incidencias: ' + m.nota);   // también cuando llegó todo (golpeados, bultos abiertos…)
  if (difs.length) lineas.push(`Recibido: ${p.recibidoTotal} de ${p.esperadoTotal} uds · ${arts(p.nArticulos)}`);
  lineas.push(`Registro #${m.seq} · ${m.hash.slice(0, 10)}`);
  return lineas.join('\n');
}

export function filasExcelHistorico(movs, integridad) {
  const filas = [['Fecha', 'Hora', 'Seq', 'Tipo', 'Vale', 'Persona', 'REF', 'Nombre', 'EAN', 'Cantidad', 'Nota', 'Estado', 'Detalle', 'Hash']];
  for (const m of [...movs].reverse()) {
    const base = [fmtFecha(m.ts), fmtHora(m.ts), m.seq, m.tipo, (m.extra || {}).vale || '', m.persona.nombre];
    const det = detalleMov(m), est = estadoMov(m, movs), h = (m.hash || '').slice(0, 12);
    if (!m.lineas.length) filas.push([...base, '', '', '', '', m.nota, est, det, h]);
    for (const l of m.lineas) filas.push([...base, l.ref, l.name, l.ean, l.qty, m.nota, est, det, h]);
  }
  if (integridad && !integridad.ok) filas.push([], ['⚠ REGISTRO ALTERADO', (integridad.problemas || []).join(' · ')]);
  return filas;
}
export function filasExcelRegularizacion(descs) {
  return [['Artículo', 'Nombre', 'EAN', 'Ajuste', 'Tipo', 'Fecha del descuadre', 'Quién contó', 'Vale', 'Barco'],
    ...descs.map(d => [d.ref, d.name, d.ean || '', d.dif, d.tipo, fmtFecha(d.ts), d.persona, d.vale || '', d.barco || ''])];
}

export function resumenDia(movs, fechaIso, terminal) {
  const dia = movs.filter(m => mismoDia(m.ts, fechaIso)), an = anulados(movs);
  const porPersona = {};
  for (const m of dia) if (m.tipo === 'salida' && !an.has(m.id)) { const p = porPersona[m.persona.nombre] = porPersona[m.persona.nombre] || { n: 0, uds: 0, vales: [] }; p.n++; p.uds += totalLineas(m.lineas); p.vales.push(m.extra.vale); }
  const entradas = dia.filter(m => m.tipo === 'entrada' && !an.has(m.id)).reduce((a, m) => a + totalLineas(m.lineas), 0);
  const inv = dia.filter(m => m.tipo === 'inventario').length;
  const stock = calcularStock(movs), total = Object.values(stock).reduce((a, b) => a + b, 0);
  const pend = valesPendientes(movs).length, desc = descuadres(movs).filter(d => d.estado === 'pendiente').length;
  const lineas = [`🚬 Tabaco almacén · Terminal ${terminal} · ${fmtFecha(fechaIso)}`];
  const nombres = Object.keys(porPersona).sort();
  lineas.push(nombres.length ? 'Salidas a tienda:' : 'Salidas a tienda: ninguna');
  for (const n of nombres) { const p = porPersona[n]; lineas.push(`• ${n}: ${p.n} salida${p.n === 1 ? '' : 's'} · ${p.uds} uds (${p.vales.join(', ')})`); }
  if (entradas) lineas.push(`Entradas al almacén: ${entradas} uds`);
  if (inv) lineas.push(`Inventarios hechos: ${inv}`);
  lineas.push(`Stock almacén: ${total} uds en ${Object.keys(stock).length} artículos`, `Vales sin recibir: ${pend}`, `Descuadres pendientes: ${desc}`);
  return lineas.join('\n');
}

export function nombreArchivo(tipo, terminal, fecha = new Date()) { return `${tipo}_tabaco_${terminal}_${fmtFecha(fecha.toISOString()).replace(/\//g, '-')}.xlsx`; }
