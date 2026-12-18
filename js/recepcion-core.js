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

// Clave de línea: el EAN sin ceros delante; un código sin dígitos (Code128 de la cámara) va tal cual para no juntarse con otro
export const claveDe = (ean) => { const n = normEan(ean); return n ? 'e' + n : 'c' + String(ean ?? '').trim(); };

// ¿Esta línea es la de ese código? Su EAN o uno de los códigos que se le han asociado (genéricos del pedido)
export function tieneCodigo(l, ean) {
  const k = claveDe(ean);
  return !!((l.ean && claveDe(l.ean) === k) || (Array.isArray(l.codigos) && l.codigos.some((c) => claveDe(c) === k)));
}

export function lineaDe(rec, ean) {
  return rec.lineas.find((l) => tieneCodigo(l, ean)) || null;
}

// Precio que manda: el de la tienda elegida en la recepción (TF = Tenerife); sin elegir todavía, el de la PDA
export function tiendaPrecio(rec, tiendaPda) {
  if (rec && rec.tienda) return rec.tienda === 'TF' ? 'tf' : 'bcn';
  return tiendaPda === 'tf' ? 'tf' : 'bcn';
}

const conProducto = (l, producto, tiendaPda) => (producto
  ? { ...l, ref: l.ref || producto.ref || '', nombre: l.nombre || producto.name || '', problema: problemaDe(producto, tiendaPda) }
  : { ...l, problema: problemaDe(null, tiendaPda) });

// n = cantidad que ha llegado (la ficha de cantidad); por defecto 1 lectura
export function sumaLectura(rec, ean, producto, tiendaPda, n = 1) {
  const key = claveDe(ean);
  const k = entero(n) || 1;
  const i = rec.lineas.findIndex((l) => tieneCodigo(l, ean));
  let linea;
  if (i >= 0) {
    const l = rec.lineas[i];
    linea = { ...l, uds: l.uds + k };
    if (producto && (l.problema === 'sin_alta' || !l.ref)) linea = conProducto(linea, producto, tiendaPda);
  } else {
    linea = conProducto({ key, ean: String(ean).trim(), ref: '', nombre: '', uds: k, esperado: '', nota: '', problema: '' }, producto, tiendaPda);
    if (rec.pedido) linea = { ...linea, esperado: 0, noPedido: true };   // con pedido cargado, lo que no casa con él NO está pedido
  }
  const lineas = i >= 0 ? rec.lineas.map((l, j) => (j === i ? linea : l)) : [...rec.lineas, linea];
  return { rec: { ...rec, lineas }, linea };
}

// Vuelve a mirar el precio de cada línea con código (p. ej. al cambiar la tienda a TF). buscar(ean) → producto | null
export function recalculaProblemas(rec, buscar, tiendaPda) {
  const t = tiendaPrecio(rec, tiendaPda);
  return { ...rec, lineas: rec.lineas.map((l) => {
    if (!l.ean) return l;
    const p = buscar(l.ean);
    if (!p && l.problema === '' && !l.ref) return l;   // escrito a mano sin estar en la base: no se inventa nada
    return conProducto(l, p, t);
  }) };
}

export function fijaLinea(rec, key, cambios) {
  return { ...rec, lineas: rec.lineas.map((l) => {
    if (l.key !== key) return l;
    const n = { ...l, ...cambios };
    if ('uds' in cambios) n.uds = entero(cambios.uds);
    if ('esperado' in cambios) n.esperado = esperadoDe(cambios.esperado);
    if (l.delPedido || l.noPedido) n.esperado = l.esperado;   // con pedido cargado, lo pedido no se toca (Jose, 18-12-2026)
    if ('nombre' in cambios) n.nombre = limpiaNombre(cambios.nombre);
    if ('nota' in cambios) n.nota = String(cambios.nota ?? '').trim();
    return n;
  }) };
}

export function quitaLinea(rec, key) { return { ...rec, lineas: rec.lineas.filter((l) => l.key !== key) }; }

// Artículo escrito a mano: lo que pone el albarán y no ha llegado, o algo sin código de barras.
// Si el EAN ya está en la lista, completa esa línea (lo del papel y lo leído son la misma línea).
export function lineaManual(rec, { ean = '', ref = '', nombre = '', esperado = '', uds = 0, nota = '' } = {}, producto, tiendaPda) {
  const e = String(ean).trim();
  const i = e ? rec.lineas.findIndex((l) => tieneCodigo(l, e)) : -1;
  if (i >= 0) {
    const l = rec.lineas[i];
    const n = { ...l, uds: l.uds + entero(uds) };
    if (esperado !== '' && esperado != null && !l.delPedido && !l.noPedido) n.esperado = esperadoDe(esperado);
    if (!l.nombre && limpiaNombre(nombre)) n.nombre = limpiaNombre(nombre);
    const nt = String(nota).trim();
    if (nt) n.nota = l.nota ? `${l.nota}; ${nt}` : nt;
    return { ...rec, lineas: rec.lineas.map((x, j) => (j === i ? n : x)) };
  }
  const seq = (rec.seq || 0) + 1;
  let linea = { key: e ? claveDe(e) : 'm' + seq, ean: e, ref, nombre: limpiaNombre(nombre), uds: entero(uds),
    esperado: esperadoDe(esperado), nota: String(nota).trim(), problema: '' };
  if (e && producto !== undefined) linea = conProducto(linea, producto, tiendaPda);
  if (rec.pedido) linea = { ...linea, esperado: 0, noPedido: true };   // no estaba en el pedido
  return { ...rec, seq, lineas: [...rec.lineas, linea] };
}

const TXT_PROBLEMA = {
  sin_alta: 'El código no está dado de alta en el sistema: dejado aparte, sin poner a la venta',
  sin_precio: 'Sale sin precio en el sistema: dejado aparte, sin poner a la venta',
};

// La columna «Qué pasa» ('' = esa línea está bien)
// (el «sin alta / sin precio» solo cuenta si ha llegado algo: lo pedido que no ha llegado no está en ninguna estantería)
export function queLePasa(l) {
  const partes = [];
  if (TXT_PROBLEMA[l.problema] && (l.uds > 0 || !l.delPedido)) partes.push(TXT_PROBLEMA[l.problema]);
  if (l.noPedido) { if (l.uds > 0) partes.push(`NO PEDIDO: apartar para devolver (${l.uds})`); }
  else if (l.esperado !== '' && l.esperado != null) {
    const d = l.uds - l.esperado;
    if (l.esperado > 0 && l.uds === 0) partes.push('No ha llegado');
    else if (d < 0) partes.push(`Falta ${-d}`);
    else if (d > 0) partes.push(l.esperado === 0 ? `Sobra ${d} (no viene en el albarán)` : `Sobra ${d}`);
  }
  if (l.nota) partes.push(l.nota);
  return partes.join('; ');
}

// Una palabra por línea (columna «Estado» de la lista adjunta)
export function estadoLinea(l) {
  if (l.noPedido && l.uds > 0) return 'NO PEDIDO';
  if (l.esperado !== '' && l.esperado != null && !l.noPedido) {
    if (l.esperado > 0 && l.uds === 0) return 'NO HA LLEGADO';
    if (l.uds < l.esperado) return 'FALTA';
    if (l.uds > l.esperado) return 'SOBRA';
  }
  if (l.uds > 0 && l.problema === 'sin_alta') return 'SIN ALTA';
  if (l.uds > 0 && l.problema === 'sin_precio') return 'SIN PRECIO';
  if (l.nota) return 'VER NOTA';
  return 'OK';
}

// Con pedido cargado, la columna `esperado` es lo pedido
export const etiquetaEsperado = (rec) => (rec && rec.pedido ? 'Pedido' : 'Pone el albarán');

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

// Nombre del archivo de una foto ligada a una línea (artículo nuevo): nuevo_<EAN>.jpg; si ya se usó, _2, _3…
// Sin código: articulo_<clave>.jpg. usados = Set de nombres ya puestos en esta recepción.
export function nombreFotoLinea(linea, usados = new Set()) {
  const cod = String(linea.ean || '').replace(/[^0-9A-Za-z-]/g, '');
  const base = cod ? `nuevo_${cod}` : `articulo_${String(linea.key || '').replace(/[^0-9A-Za-z-]/g, '')}`;
  let nombre = `${base}.jpg`, i = 1;
  while (usados.has(nombre)) nombre = `${base}_${++i}.jpg`;
  return nombre;
}

const fotosDe = (fotosLinea, l) => (fotosLinea && fotosLinea[l.key]) || [];

// opciones: { maxContado: nº de líneas de «LO CONTADO» (por defecto todas), fotos: nº de fotos adjuntas,
//             fotosLinea: { claveDeLinea: [nombres de archivo] } (fotos del artículo nuevo) }
export function cuerpo(rec, ahora = new Date(), { maxContado = Infinity, fotos = 0, fotosLinea = null } = {}) {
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
    ...(rec.pedido ? [`Pedido: ${rec.pedido.nombre} · de ${limpiaNombre(rec.pedido.user) || '—'}${rec.pedido.fecha && !String(rec.pedido.nombre).includes(rec.pedido.fecha) ? ' · ' + rec.pedido.fecha : ''} · ${rec.pedido.lineas} artículos, ${rec.pedido.uds} uds`] : []),
    `Nº de cajas o bultos: según papel ${guion(rec.bultosPapel)} / recibidos ${guion(rec.bultosRecibidos)}`,
    `¿Se ha contado artículo por artículo? ${rec.lineas.length ? 'SÍ (con la PDA)' : 'NO'}`,
    '',
    `RESULTADO: ${hayIncidencia(rec) ? 'CON INCIDENCIAS' : 'TODO OK'}`,
  ];
  if (bultosMal(rec)) t.push(`(Bultos: según papel ${rec.bultosPapel}, recibidos ${rec.bultosRecibidos})`);
  const filaInc = (l) => {
    const f = fotosDe(fotosLinea, l);
    return `  ${l.ean || l.ref || '—'} | ${l.nombre || '(sin nombre)'} | ${guion(l.esperado)} | ${l.uds} | ${queLePasa(l)}${f.length ? ` | foto: ${f.join(', ')}` : ''}`;
  };
  if (inc.length) {
    t.push('', `INCIDENCIAS (${inc.length}):`, `  Código o EAN | Nombre del artículo | ${etiquetaEsperado(rec)} | Ha llegado | Qué pasa`);
    if (!rec.pedido) for (const l of inc) t.push(filaInc(l));
    else {
      // con pedido: lo que falta, lo que sobra y lo NO PEDIDO (lo que se devuelve) por separado
      const falta = inc.filter((l) => l.delPedido && l.uds < l.esperado);
      const sobra = inc.filter((l) => l.delPedido && l.uds > l.esperado);
      const nop = inc.filter((l) => l.noPedido && l.uds > 0);
      const otras = inc.filter((l) => !falta.includes(l) && !sobra.includes(l) && !nop.includes(l));
      const bloques = [
        ['FALTA', falta, 'pedido y no ha llegado o llega menos'],
        ['SOBRA', sobra, 'pedido, pero llega de más'],
        ['NO PEDIDO', nop, 'apartado para devolver al proveedor'],
        ['OTRAS', otras, 'otras incidencias'],
      ];
      for (const [tit, ls, exp] of bloques) {
        if (!ls.length) continue;
        t.push('', `  ${tit} (${ls.length}) — ${exp}:`);
        for (const l of ls) t.push(filaInc(l));
      }
    }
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

export function csvRecepcion(rec, { fotosLinea = null } = {}) {
  const filas = [['EAN', 'Código', 'Nombre', etiquetaEsperado(rec), 'Ha llegado', 'Qué pasa', 'Estado', 'Foto']];
  for (const l of rec.lineas) filas.push([[l.ean, ...(l.codigos || [])].filter(Boolean).join(' '), l.ref, l.nombre, l.esperado, l.uds, queLePasa(l), estadoLinea(l), fotosDe(fotosLinea, l).join(' ')]);
  return filas.map((f) => f.map(celda).join(';')).join('\r\n');
}

const seguro = (s) => limpiaNombre(s).replace(/[\\/:*?"<>|·]/g, '').trim().replace(/\s+/g, '_');

export function nombreCsv(rec, ahora = new Date()) {
  return [rec.tienda, rec.tipo, seguro(rec.doc), fechaCorta(ahora)].filter(Boolean).join('_') + '.csv';
}
