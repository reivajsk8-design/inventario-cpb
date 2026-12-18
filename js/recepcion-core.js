// js/recepcion-core.js — lógica PURA de «📦 Recepción → correo a logística» (sin DOM; tests/recepcion-core.test.mjs).
// Jose, 18-12-2026: cada albarán o movimiento se avisa a logisticacomportbcn@gmail.com con el asunto
// «TIENDA · TIPO · DOCUMENTO · PROVEEDOR · OK/INCIDENCIA». La PDA cuenta, avisa al momento de los códigos sin alta
// o sin precio (lo que acababa cobrado con «1 VARIOS») y escribe el correo sola para que nadie se equivoque.
import { precioMostrado } from './tienda-core.js';
import { nombreValido, limpiaNombre, fechaCorta } from './export-core.js';

export const LOGISTICA_EMAIL = 'logisticacomportbcn@gmail.com';

export const TIPOS_MOV = [
  { id: 'ENTRADA',    label: 'Entrada' },
  { id: 'DEVOLUCION', label: 'Devolución' },
  { id: 'TRASPASO',   label: 'Traspaso' },
  { id: 'PROBADOR',   label: 'Probador' },
  { id: 'ROTURA',     label: 'Rotura' },
  { id: 'RECUENTO',   label: 'Recuento' },
  { id: 'OTRO',       label: 'Otro' },
];

// En la app las terminales son D/E/MSC/TF; en el correo se escriben TD/TE/MSC/TF (como en el escrito a las tiendas)
const TIENDA_TERM = { D: 'TD', E: 'TE', MSC: 'MSC', TF: 'TF' };
export const TIENDAS_LOG = ['TE', 'TD', 'MSC', 'TF'];
export function tiendaDeTerminal(t) { return TIENDA_TERM[t] || ''; }

const normEan = (e) => String(e ?? '').replace(/\D/g, '').replace(/^0+/, '');
const entero = (v) => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
const esperadoDe = (v) => (v === '' || v == null || !Number.isFinite(Number(v))) ? '' : entero(v);

export function nuevaRecepcion(ahora = new Date()) {
  return { inicio: ahora.getTime(), tienda: '', tipo: '', doc: '', proveedor: '', user: '', bultosPapel: '', bultosRecibidos: '',
    lineas: [], observaciones: '', marcaIncidencia: false, seq: 0 };
}

// '' = bien · 'sin_alta' = el código no existe en la base · 'sin_precio' = existe pero sin precio en ESTA tienda (bcn/tf)
export function problemaDe(producto, tiendaPda) {
  if (!producto) return 'sin_alta';
  return precioMostrado(producto, tiendaPda).falta ? 'sin_precio' : '';
}

export function sumaLectura(rec, ean, producto, tiendaPda) {
  const key = 'e' + normEan(ean);
  const i = rec.lineas.findIndex((l) => l.key === key);
  let linea;
  if (i >= 0) {
    const l = rec.lineas[i];
    linea = { ...l, uds: l.uds + 1 };
    if (producto && l.problema === 'sin_alta') Object.assign(linea, { ref: producto.ref || '', nombre: producto.name || l.nombre, problema: problemaDe(producto, tiendaPda) });
  } else {
    linea = { key, ean: String(ean).trim(), ref: producto ? producto.ref || '' : '', nombre: producto ? producto.name || '' : '',
      uds: 1, esperado: '', nota: '', problema: problemaDe(producto, tiendaPda) };
  }
  const lineas = i >= 0 ? rec.lineas.map((l, j) => (j === i ? linea : l)) : [...rec.lineas, linea];
  return { rec: { ...rec, lineas }, linea };
}

export function fijaLinea(rec, key, cambios) {
  return { ...rec, lineas: rec.lineas.map((l) => {
    if (l.key !== key) return l;
    const n = { ...l, ...cambios };
    if ('uds' in cambios) n.uds = entero(cambios.uds);
    if ('esperado' in cambios) n.esperado = esperadoDe(cambios.esperado);
    if ('nombre' in cambios) n.nombre = limpiaNombre(cambios.nombre);
    if ('nota' in cambios) n.nota = String(cambios.nota ?? '').trim();
    return n;
  }) };
}

export function quitaLinea(rec, key) { return { ...rec, lineas: rec.lineas.filter((l) => l.key !== key) }; }

// Artículo escrito a mano: lo que pone el albarán y no ha llegado, o algo sin código de barras
export function lineaManual(rec, { ean = '', ref = '', nombre = '', esperado = '', uds = 0, nota = '' } = {}) {
  const seq = (rec.seq || 0) + 1;
  const linea = { key: 'm' + seq, ean: String(ean).trim(), ref, nombre: limpiaNombre(nombre), uds: entero(uds),
    esperado: esperadoDe(esperado), nota: String(nota).trim(), problema: '' };
  return { ...rec, seq, lineas: [...rec.lineas, linea] };
}

const TXT_PROBLEMA = {
  sin_alta: 'El código no está dado de alta en el sistema: dejado aparte, sin poner a la venta',
  sin_precio: 'Sale sin precio en el sistema: dejado aparte, sin poner a la venta',
};

// La columna «Qué pasa» ('' = esa línea está bien)
export function queLePasa(l) {
  const partes = [];
  if (TXT_PROBLEMA[l.problema]) partes.push(TXT_PROBLEMA[l.problema]);
  if (l.esperado !== '' && l.esperado != null) {
    const d = l.uds - l.esperado;
    if (l.esperado > 0 && l.uds === 0) partes.push('No ha llegado');
    else if (d < 0) partes.push(`Falta ${-d}`);
    else if (d > 0) partes.push(l.esperado === 0 ? `Sobra ${d} (no viene en el albarán)` : `Sobra ${d}`);
  }
  if (l.nota) partes.push(l.nota);
  return partes.join('; ');
}

const bultosMal = (r) => r.bultosPapel !== '' && r.bultosRecibidos !== '' && r.bultosPapel != null && r.bultosRecibidos != null
  && Number(r.bultosPapel) !== Number(r.bultosRecibidos);

export function hayIncidencia(rec) {
  return !!rec.marcaIncidencia || bultosMal(rec) || rec.lineas.some((l) => queLePasa(l) !== '');
}

export function faltaDatoRec(rec) {
  if (!TIENDAS_LOG.includes(rec.tienda)) return 'Elige la tienda';
  if (!TIPOS_MOV.some((t) => t.id === rec.tipo)) return 'Elige qué es';
  if (!limpiaNombre(rec.doc)) return 'Escribe el nº de documento (o la fecha)';
  if (!limpiaNombre(rec.proveedor)) return 'Escribe el proveedor o el destino';
  if (!nombreValido(rec.user)) return 'Escribe quién lo ha contado';
  if (!rec.lineas.length && !String(rec.observaciones || '').trim()) return 'Lee al menos un artículo o escribe observaciones';
  return '';
}

// Dentro de un campo no puede ir «·»: rompería el orden del asunto al buscar
const campo = (s) => limpiaNombre(s).replace(/\s*·\s*/g, (m) => (m.trim() === m ? '-' : ' - '));

export function asunto(rec) {
  return [rec.tienda, rec.tipo, campo(rec.doc), campo(rec.proveedor), hayIncidencia(rec) ? 'INCIDENCIA' : 'OK'].join(' · ');
}

const hora = (d) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
const guion = (v) => (v === '' || v == null ? '—' : String(v));

// opciones: { maxContado: nº de líneas de «LO CONTADO» (por defecto todas), fotos: nº de fotos adjuntas }
export function cuerpo(rec, ahora = new Date(), { maxContado = Infinity, fotos = 0 } = {}) {
  const ini = new Date(rec.inicio || ahora.getTime());
  const inc = rec.lineas.filter((l) => queLePasa(l));
  const uds = rec.lineas.reduce((s, l) => s + l.uds, 0);
  const t = [
    `Tienda: ${rec.tienda}`,
    `Tipo: ${rec.tipo}`,
    `Fecha y hora: ${fechaCorta(ini)} ${hora(ini)}`,
    `Quién lo ha recibido o contado: ${limpiaNombre(rec.user)}`,
    `Documento: ${limpiaNombre(rec.doc)}`,
    `Proveedor / destino: ${limpiaNombre(rec.proveedor)}`,
    `Nº de cajas o bultos: según papel ${guion(rec.bultosPapel)} / recibidos ${guion(rec.bultosRecibidos)}`,
    `¿Se ha contado artículo por artículo? ${rec.lineas.length ? 'SÍ (con la PDA)' : 'NO'}`,
    '',
    `RESULTADO: ${hayIncidencia(rec) ? 'CON INCIDENCIAS' : 'TODO OK'}`,
  ];
  if (bultosMal(rec)) t.push(`(Bultos: según papel ${rec.bultosPapel}, recibidos ${rec.bultosRecibidos})`);
  if (inc.length) {
    t.push('', `INCIDENCIAS (${inc.length}):`, '  Código o EAN | Nombre del artículo | Pone el albarán | Ha llegado | Qué pasa');
    for (const l of inc) t.push(`  ${l.ean || l.ref || '—'} | ${l.nombre || '(sin nombre)'} | ${guion(l.esperado)} | ${l.uds} | ${queLePasa(l)}`);
  }
  const llegado = rec.lineas.filter((l) => l.uds > 0);
  if (llegado.length) {
    t.push('', `LO CONTADO (${llegado.length} artículos, ${uds} uds):`, '  EAN | Nombre | Uds');
    const n = Math.min(llegado.length, maxContado);
    for (const l of llegado.slice(0, n)) t.push(`  ${l.ean || l.ref || '—'} | ${l.nombre || '(sin nombre)'} | ${l.uds}`);
    if (n < llegado.length) t.push(`  … y ${llegado.length - n} artículos más (lista completa en el archivo adjunto)`);
  }
  t.push('', `Observaciones: ${String(rec.observaciones || '').trim() || '—'}`);
  if (fotos > 0) t.push(`Fotos adjuntas: ${fotos}`);
  t.push('', '— Enviado desde la PDA (Inventario CPB)');
  return t.join('\n');
}

const MAX_CUERPO_MAILTO = 6000;   // un enlace mailto muy largo lo corta Android o Gmail

export function mailtoUrl(rec, ahora = new Date(), opciones = {}) {
  let max = rec.lineas.length, body = cuerpo(rec, ahora, { ...opciones, maxContado: max });
  while (body.length > MAX_CUERPO_MAILTO && max > 0) {
    max = Math.floor(max / 2);
    body = cuerpo(rec, ahora, { ...opciones, maxContado: max });
  }
  return `mailto:${LOGISTICA_EMAIL}?subject=${encodeURIComponent(asunto(rec))}&body=${encodeURIComponent(body)}`;
}

const celda = (v) => { const s = String(v ?? ''); return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export function csvRecepcion(rec) {
  const filas = [['EAN', 'Código', 'Nombre', 'Pone el albarán', 'Ha llegado', 'Qué pasa']];
  for (const l of rec.lineas) filas.push([l.ean, l.ref, l.nombre, l.esperado, l.uds, queLePasa(l)]);
  return filas.map((f) => f.map(celda).join(';')).join('\r\n');
}

const seguro = (s) => limpiaNombre(s).replace(/[\\/:*?"<>|·]/g, '').trim().replace(/\s+/g, '_');

export function nombreCsv(rec, ahora = new Date()) {
  return [rec.tienda, rec.tipo, seguro(rec.doc), fechaCorta(ahora)].filter(Boolean).join('_') + '.csv';
}
