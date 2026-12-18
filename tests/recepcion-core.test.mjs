import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOGISTICA_EMAIL, TIPOS_MOV, tiendaDeTerminal, nuevaRecepcion, problemaDe, sumaLectura, fijaLinea, quitaLinea,
  lineaManual, queLePasa, hayIncidencia, tiendaPrecio, recalculaProblemas, lineaDe, faltaDatoRec, asunto, cuerpo, mailtoUrl, csvRecepcion, nombreCsv,
  nombreFotoLinea, estadoLinea,
} from '../js/recepcion-core.js';
import { cargaPedido } from '../js/recepcion-pedido-core.js';

const AHORA = new Date(2026, 11, 18, 10, 32);
const PERF = { ref: 'PPRA264', name: 'PRADA PARADOXE EDP 90', ean: '3614273760164', pvp: 141, pvp_tf: null };
const SINPVP = { ref: 'PHER55', name: 'GOOD GIRL BLUSH SET 80', ean: '8411061134566', pvp: 0, pvp_tf: 0 };

const base = (o = {}) => ({ ...nuevaRecepcion(AHORA), tienda: 'TE', tipo: 'ENTRADA', doc: 'EXP-B-26205', proveedor: 'BSB', user: 'Ana', ...o });

test('constantes: correo de logística y los 7 tipos del escrito', () => {
  assert.equal(LOGISTICA_EMAIL, 'logisticacomportbcn@gmail.com');
  assert.deepEqual(TIPOS_MOV.map((t) => t.id), ['ENTRADA', 'DEVOLUCION', 'TRASPASO', 'PROBADOR', 'ROTURA', 'RECUENTO', 'OTRO']);
});

test('tienda: la terminal de la PDA se escribe como en el correo (D→TD, E→TE)', () => {
  assert.equal(tiendaDeTerminal('D'), 'TD');
  assert.equal(tiendaDeTerminal('E'), 'TE');
  assert.equal(tiendaDeTerminal('MSC'), 'MSC');
  assert.equal(tiendaDeTerminal('TF'), 'TF');
  assert.equal(tiendaDeTerminal('X'), '');
});

test('problemaDe: código sin alta, sin precio en ESA tienda, o bien', () => {
  assert.equal(problemaDe(null, 'bcn'), 'sin_alta');
  assert.equal(problemaDe(PERF, 'bcn'), '');
  assert.equal(problemaDe(PERF, 'tf'), 'sin_precio');        // en Tenerife manda pvp_tf
  assert.equal(problemaDe(SINPVP, 'bcn'), 'sin_precio');
});

test('sumaLectura: cada lectura suma 1 a su línea; el mismo EAN con o sin ceros es la misma línea', () => {
  let { rec, linea } = sumaLectura(base(), '3614273760164', PERF, 'bcn');
  assert.equal(linea.uds, 1);
  ({ rec, linea } = sumaLectura(rec, '03614273760164', PERF, 'bcn'));
  assert.equal(rec.lineas.length, 1);
  assert.equal(linea.uds, 2);
  assert.equal(linea.nombre, 'PRADA PARADOXE EDP 90');
  assert.equal(linea.ref, 'PPRA264');
  assert.equal(linea.problema, '');
});

test('sumaLectura: un código desconocido entra como línea «sin alta» sin nombre', () => {
  const { rec, linea } = sumaLectura(base(), '1234567890123', null, 'bcn');
  assert.equal(linea.problema, 'sin_alta');
  assert.equal(linea.nombre, '');
  assert.equal(rec.lineas[0].ean, '1234567890123');
  assert.equal(hayIncidencia(rec), true);
});

test('sumaLectura no muta la recepción de entrada', () => {
  const r0 = base();
  sumaLectura(r0, '3614273760164', PERF, 'bcn');
  assert.equal(r0.lineas.length, 0);
});

test('fijaLinea / quitaLinea: corregir cantidad, lo que pone el albarán y la nota', () => {
  let { rec, linea } = sumaLectura(base(), '3614273760164', PERF, 'bcn');
  rec = fijaLinea(rec, linea.key, { uds: 0, esperado: 2 });
  assert.equal(rec.lineas[0].uds, 0);
  assert.equal(queLePasa(rec.lineas[0]), 'No ha llegado');
  rec = fijaLinea(rec, linea.key, { uds: 1 });
  assert.equal(queLePasa(rec.lineas[0]), 'Falta 1');
  rec = fijaLinea(rec, linea.key, { uds: 3 });
  assert.equal(queLePasa(rec.lineas[0]), 'Sobra 1');
  rec = fijaLinea(rec, linea.key, { uds: 2, nota: '1 caja aplastada' });
  assert.equal(queLePasa(rec.lineas[0]), '1 caja aplastada');
  rec = fijaLinea(rec, linea.key, { uds: -4 });
  assert.equal(rec.lineas[0].uds, 0, 'nunca negativo');
  rec = quitaLinea(rec, linea.key);
  assert.equal(rec.lineas.length, 0);
});

test('queLePasa: sin alta y sin precio se explican solos; con nota se juntan', () => {
  const l = { ean: '1', nombre: '', uds: 1, esperado: '', nota: '', problema: 'sin_alta' };
  assert.match(queLePasa(l), /no está dado de alta/i);
  assert.match(queLePasa({ ...l, problema: 'sin_precio' }), /sin precio/i);
  assert.match(queLePasa({ ...l, nota: 'edición Navidad' }), /no está dado de alta.*edición Navidad/i);
  assert.equal(queLePasa({ ...l, problema: '', esperado: 1 }), '');
});

test('lineaManual: artículo que no ha llegado (sin leer) y no se duplica la clave', () => {
  let rec = lineaManual(base(), { ean: '3614273760164', nombre: 'Prada Paradoxe 90', esperado: 2, uds: 0 });
  rec = lineaManual(rec, { nombre: 'Cofre MK sin código', esperado: 1, uds: 1, nota: 'sin cargo' });
  assert.equal(rec.lineas.length, 2);
  assert.notEqual(rec.lineas[0].key, rec.lineas[1].key);
  assert.equal(queLePasa(rec.lineas[0]), 'No ha llegado');
  assert.equal(hayIncidencia(rec), true);
});

test('hayIncidencia: todo cuadra = OK; bultos distintos o marcada a mano = INCIDENCIA', () => {
  let { rec } = sumaLectura(base(), '3614273760164', PERF, 'bcn');
  assert.equal(hayIncidencia(rec), false);
  assert.equal(hayIncidencia({ ...rec, bultosPapel: 5, bultosRecibidos: 4 }), true);
  assert.equal(hayIncidencia({ ...rec, bultosPapel: 5, bultosRecibidos: 5 }), false);
  assert.equal(hayIncidencia({ ...rec, bultosPapel: 5, bultosRecibidos: '' }), false);
  assert.equal(hayIncidencia({ ...rec, marcaIncidencia: true }), true);
});

test('faltaDatoRec: pide tienda, tipo, documento, proveedor, quién y algo que contar', () => {
  const ok = sumaLectura(base(), '3614273760164', PERF, 'bcn').rec;
  assert.equal(faltaDatoRec({ ...ok, tienda: '' }), 'Elige la tienda');
  assert.equal(faltaDatoRec({ ...ok, tipo: '' }), 'Elige qué es');
  assert.equal(faltaDatoRec({ ...ok, doc: ' ' }), 'Escribe el nº de documento (o la fecha)');
  assert.equal(faltaDatoRec({ ...ok, proveedor: '' }), 'Escribe el proveedor o el destino');
  assert.equal(faltaDatoRec({ ...ok, user: '84100' }), 'Escribe quién lo ha contado');
  assert.equal(faltaDatoRec({ ...ok, lineas: [] }), 'Lee al menos un artículo o escribe observaciones');
  assert.equal(faltaDatoRec({ ...ok, lineas: [], observaciones: 'Llegan 3 cajas, se cuentan mañana' }), '');
  assert.equal(faltaDatoRec(ok), '');
});

test('asunto: TIENDA · TIPO · DOC · PROVEEDOR · OK/INCIDENCIA, sin puntos medios dentro de los campos', () => {
  const ok = sumaLectura(base(), '3614273760164', PERF, 'bcn').rec;
  assert.equal(asunto(ok), 'TE · ENTRADA · EXP-B-26205 · BSB · OK');
  const mal = sumaLectura(base({ tienda: 'TD', doc: ' Albarán  2453536 ', proveedor: 'AHEMBO' }), '999', null, 'bcn').rec;
  assert.equal(asunto(mal), 'TD · ENTRADA · Albarán 2453536 · AHEMBO · INCIDENCIA');
  assert.equal(asunto({ ...ok, doc: 'A · B', proveedor: 'x·y' }), 'TE · ENTRADA · A - B · x-y · OK');
});

test('cuerpo: sigue la plantilla del escrito, con incidencias y lo contado', () => {
  let { rec } = sumaLectura(base({ bultosPapel: 3, bultosRecibidos: 3 }), '3614273760164', PERF, 'bcn');
  rec = sumaLectura(rec, '1234567890123', null, 'bcn').rec;
  rec = fijaLinea(rec, rec.lineas[1].key, { nombre: 'Lattafa Yara set Navidad', esperado: 1 });
  const t = cuerpo(rec, AHORA);
  assert.match(t, /^Tienda: TE$/m);
  assert.match(t, /^Tipo: ENTRADA$/m);
  assert.match(t, /^Fecha y hora: 18-12-2026 10:32$/m);
  assert.match(t, /^Quién lo ha recibido o contado: Ana$/m);
  assert.match(t, /^Documento: EXP-B-26205$/m);
  assert.match(t, /^Proveedor \/ destino: BSB$/m);
  assert.match(t, /^Nº de cajas o bultos: según papel 3 \/ recibidos 3$/m);
  assert.match(t, /^¿Se ha contado artículo por artículo\? SÍ \(con la PDA\)$/m);
  assert.match(t, /^RESULTADO: CON INCIDENCIAS$/m);
  assert.match(t, /1234567890123 \| Lattafa Yara set Navidad \| 1 \| 1 \| .*no está dado de alta/);
  assert.match(t, /LO CONTADO \(2 artículos, 2 uds\)/);
  assert.match(t, /3614273760164 \| PRADA PARADOXE EDP 90 \| 1/);
});

test('cuerpo: todo bien = TODO OK y sin bloque de incidencias', () => {
  const { rec } = sumaLectura(base(), '3614273760164', PERF, 'bcn');
  const t = cuerpo(rec, AHORA);
  assert.match(t, /^RESULTADO: TODO OK$/m);
  assert.doesNotMatch(t, /INCIDENCIAS \(/);
  assert.match(t, /^Nº de cajas o bultos: según papel — \/ recibidos —$/m);
});

test('mailtoUrl: destinatario, asunto y cuerpo codificados', () => {
  const { rec } = sumaLectura(base(), '3614273760164', PERF, 'bcn');
  const u = mailtoUrl(rec, AHORA);
  assert.ok(u.startsWith('mailto:logisticacomportbcn@gmail.com?subject='));
  const q = new URLSearchParams(u.split('?')[1]);
  assert.equal(q.get('subject'), 'TE · ENTRADA · EXP-B-26205 · BSB · OK');
  assert.match(q.get('body'), /RESULTADO: TODO OK/);
  assert.doesNotMatch(u, /\+/, 'los espacios van como %20, no como +');
});

test('mailtoUrl: con cientos de artículos recorta LO CONTADO pero nunca las incidencias', () => {
  let rec = base();
  for (let i = 0; i < 400; i++) rec = sumaLectura(rec, String(8400000000000 + i), { ref: 'R' + i, name: 'ARTICULO ' + i, ean: String(8400000000000 + i), pvp: 5 }, 'bcn').rec;
  rec = sumaLectura(rec, '111', null, 'bcn').rec;
  const body = new URLSearchParams(mailtoUrl(rec, AHORA).split('?')[1]).get('body');
  assert.ok(body.length < 9000, 'cabe en un enlace de correo');
  assert.match(body, /111 \|/);
  assert.match(body, /y \d+ artículos más/);
});

test('csv y nombre de archivo para adjuntar', () => {
  let { rec } = sumaLectura(base(), '3614273760164', PERF, 'bcn');
  rec = fijaLinea(rec, rec.lineas[0].key, { esperado: 2, nota: 'caja "rota"; ver foto' });
  const c = csvRecepcion(rec);
  const filas = c.split('\r\n');
  assert.equal(filas[0], 'EAN;Código;Nombre;Pone el albarán;Ha llegado;Qué pasa;Estado;Foto');
  assert.equal(filas[1], '3614273760164;PPRA264;PRADA PARADOXE EDP 90;2;1;"Falta 1; caja ""rota""; ver foto";FALTA;');
  assert.equal(nombreCsv(rec, AHORA), 'TE_ENTRADA_EXP-B-26205_18-12-2026.csv');
});

test('cuerpo: LO CONTADO solo lleva lo que ha llegado (lo que no, va en incidencias)', () => {
  let { rec } = sumaLectura(base(), '3614273760164', PERF, 'bcn');
  rec = lineaManual(rec, { ean: '8411061139622', nombre: 'Good Girl Minis', esperado: 3, uds: 0 });
  const t = cuerpo(rec, AHORA);
  assert.match(t, /LO CONTADO \(1 artículos, 1 uds\)/);
  assert.match(t, /8411061139622 \| Good Girl Minis \| 3 \| 0 \| No ha llegado/);
  assert.doesNotMatch(t, /8411061139622 \| Good Girl Minis \| 0$/m);
});

test('a mano + pistola del mismo EAN = UNA línea (lo del papel y lo que llega se juntan)', () => {
  let rec = lineaManual(base(), { ean: '3614273760164', nombre: 'Prada Paradoxe 90', esperado: 2, uds: 0 });
  rec = sumaLectura(rec, '3614273760164', PERF, 'bcn').rec;
  rec = sumaLectura(rec, '03614273760164', PERF, 'bcn').rec;
  assert.equal(rec.lineas.length, 1);
  assert.equal(rec.lineas[0].uds, 2);
  assert.equal(rec.lineas[0].esperado, 2);
  assert.equal(rec.lineas[0].ref, 'PPRA264');
  assert.equal(hayIncidencia(rec), false);
});

test('escribir a mano un EAN ya leído completa esa línea, no la duplica', () => {
  let rec = sumaLectura(base(), '3614273760164', PERF, 'bcn').rec;
  rec = lineaManual(rec, { ean: '3614273760164', esperado: 3, uds: 0, nota: 'caja abierta' }, PERF, 'bcn');
  assert.equal(rec.lineas.length, 1);
  assert.equal(rec.lineas[0].uds, 1);
  assert.equal(rec.lineas[0].esperado, 3);
  assert.equal(queLePasa(rec.lineas[0]), 'Falta 2; caja abierta');
});

test('lineaManual con EAN desconocido o sin precio también lo marca', () => {
  assert.equal(lineaManual(base(), { ean: '999', nombre: 'x', uds: 1 }, null, 'bcn').lineas[0].problema, 'sin_alta');
  assert.equal(lineaManual(base(), { ean: '8411061134566', uds: 1 }, SINPVP, 'bcn').lineas[0].problema, 'sin_precio');
  assert.equal(lineaManual(base(), { nombre: 'Cofre sin código', uds: 1 }).lineas[0].problema, '');
});

test('códigos sin dígitos (Code128 de la cámara) no se juntan entre sí', () => {
  let rec = sumaLectura(base(), 'ABC-XYZ', null, 'bcn').rec;
  rec = sumaLectura(rec, 'QWE-RTY', null, 'bcn').rec;
  assert.equal(rec.lineas.length, 2);
  assert.deepEqual(rec.lineas.map((l) => l.ean), ['ABC-XYZ', 'QWE-RTY']);
});

test('tiendaPrecio: manda la tienda elegida (TF = precio Tenerife); sin elegir, la de la PDA', () => {
  assert.equal(tiendaPrecio({ tienda: 'TF' }, 'bcn'), 'tf');
  assert.equal(tiendaPrecio({ tienda: 'TE' }, 'tf'), 'bcn');
  assert.equal(tiendaPrecio({ tienda: '' }, 'tf'), 'tf');
  assert.equal(tiendaPrecio({ tienda: '' }, null), 'bcn');
});

test('recalculaProblemas: al cambiar a TF, lo que no tiene precio Tenerife pasa a incidencia', () => {
  let rec = sumaLectura(base(), '3614273760164', PERF, 'bcn').rec;
  rec = lineaManual(rec, { nombre: 'Cofre sin código', uds: 1 });
  assert.equal(hayIncidencia(rec), false);
  const buscar = (ean) => (ean === '3614273760164' ? PERF : null);
  const tf = recalculaProblemas({ ...rec, tienda: 'TF' }, buscar, 'bcn');
  assert.equal(tf.lineas[0].problema, 'sin_precio');
  assert.equal(tf.lineas[1].problema, '', 'sin código no se toca');
  assert.equal(recalculaProblemas(tf, buscar, 'bcn').lineas[0].problema, 'sin_precio');
  assert.equal(recalculaProblemas({ ...tf, tienda: 'TE' }, buscar, 'bcn').lineas[0].problema, '');
});

test('sumaLectura con cantidad: la ficha de cantidad suma N de golpe (y nunca 0 ni negativo)', () => {
  let { rec, linea } = sumaLectura(base(), '3614273760164', PERF, 'bcn', 12);
  assert.equal(linea.uds, 12);
  ({ rec, linea } = sumaLectura(rec, '3614273760164', PERF, 'bcn', 6));
  assert.equal(linea.uds, 18);
  ({ rec, linea } = sumaLectura(rec, '3614273760164', PERF, 'bcn', 0));
  assert.equal(linea.uds, 19, '0 o basura cuenta como 1');
  assert.equal(sumaLectura(base(), '999', null, 'bcn', 3).linea.uds, 3);
});

test('lineaDe: encuentra la línea de un EAN (con o sin ceros) o null', () => {
  const { rec } = sumaLectura(base(), '3614273760164', PERF, 'bcn', 4);
  assert.equal(lineaDe(rec, '03614273760164').uds, 4);
  assert.equal(lineaDe(rec, '999'), null);
});

test('nombreFotoLinea: nuevo_<EAN>.jpg, sin repetir; sin código articulo_<n>.jpg', () => {
  let { rec } = sumaLectura(base(), '3614229999990', null, 'bcn');
  const l = rec.lineas[0];
  const usados = new Set();
  const a = nombreFotoLinea(l, usados); usados.add(a);
  const b = nombreFotoLinea(l, usados); usados.add(b);
  assert.equal(a, 'nuevo_3614229999990.jpg');
  assert.equal(b, 'nuevo_3614229999990_2.jpg');
  rec = lineaManual(rec, { nombre: '', uds: 3 });
  const m = rec.lineas[1];
  assert.equal(nombreFotoLinea(m, usados), `articulo_${m.key}.jpg`);
  assert.equal(nombreFotoLinea({ key: 'cAB/C', ean: 'AB/C' }, new Set()), 'nuevo_ABC.jpg');
});

test('cuerpo y csv: la foto de cada línea se nombra en INCIDENCIAS y en la columna Foto', () => {
  let { rec } = sumaLectura(base(), '3614229999990', null, 'bcn', 6);
  ({ rec } = sumaLectura(rec, '3614273760164', PERF, 'bcn', 2));
  const k = rec.lineas[0].key;
  const fotosLinea = { [k]: ['nuevo_3614229999990.jpg', 'nuevo_3614229999990_2.jpg'] };
  const c = cuerpo(rec, AHORA, { fotos: 2, fotosLinea });
  assert.match(c, /3614229999990 \| \(sin nombre\) \| — \| 6 \| .*foto: nuevo_3614229999990\.jpg, nuevo_3614229999990_2\.jpg/);
  assert.doesNotMatch(c.split('LO CONTADO')[1], /foto:/);
  const filas = csvRecepcion(rec, { fotosLinea }).split('\r\n');
  assert.equal(filas[1].split(';').at(-1), 'nuevo_3614229999990.jpg nuevo_3614229999990_2.jpg');
  assert.equal(filas[2].split(';').at(-1), '');
  assert.doesNotMatch(cuerpo(rec, AHORA), /foto:/);
});

const PEDIDO = { origen: 'excel', nombre: 'pedido_GAVI.xlsx', proveedor: 'GAVI FASHION', user: 'Stanislava', terminal: 'E', fecha: '04/12/2026',
  lineas: [{ ref: 'PPRA264', ean: '3614273760164', nombre: 'Prada', qty: 2 }, { ref: 'GAV-9', ean: '', nombre: 'Imanes casa X', qty: 10 }, { ref: 'GAV-8', ean: '', nombre: 'Chanclas', qty: 4 }] };
const conPedido = () => {
  let rec = cargaPedido(base({ proveedor: '' }), PEDIDO, (r) => (r === 'PPRA264' ? PERF : null), 'bcn');
  ({ rec } = sumaLectura(rec, '3614273760164', PERF, 'bcn', 3));   // pedido 2, llegan 3 → SOBRA
  rec = fijaLinea(rec, rec.lineas[1].key, { uds: 6 });              // imanes: pedido 10, llegan 6 → FALTA
  ({ rec } = sumaLectura(rec, '7000000000005', null, 'bcn', 2));   // NO PEDIDO
  return rec;                                                       // chanclas: no han llegado
};

test('queLePasa con pedido: NO PEDIDO para devolver; lo pedido sin llegar no es «sin alta»', () => {
  const rec = conPedido();
  const [prada, imanes, chanclas, raro] = rec.lineas;
  assert.equal(queLePasa(prada), 'Sobra 1');
  assert.equal(queLePasa(imanes), 'El código no está dado de alta en el sistema: dejado aparte, sin poner a la venta; Falta 4');
  assert.equal(queLePasa(chanclas), 'No ha llegado');
  assert.equal(queLePasa(raro), 'El código no está dado de alta en el sistema: dejado aparte, sin poner a la venta; NO PEDIDO: apartar para devolver (2)');
});

test('estadoLinea: una palabra por línea para la lista', () => {
  const [prada, imanes, chanclas, raro] = conPedido().lineas;
  assert.deepEqual([estadoLinea(prada), estadoLinea(imanes), estadoLinea(chanclas), estadoLinea(raro)], ['SOBRA', 'FALTA', 'NO HA LLEGADO', 'NO PEDIDO']);
  let { rec } = sumaLectura(base(), '3614273760164', PERF, 'bcn');
  assert.equal(estadoLinea(rec.lineas[0]), 'OK');
  ({ rec } = sumaLectura(rec, '999', null, 'bcn'));
  assert.equal(estadoLinea(rec.lineas[1]), 'SIN ALTA');
  rec = fijaLinea(rec, rec.lineas[0].key, { nota: 'golpeada' });
  assert.equal(estadoLinea(rec.lineas[0]), 'VER NOTA');
});

test('cuerpo con pedido: dice el pedido y separa FALTA, SOBRA y NO PEDIDO', () => {
  const c = cuerpo(conPedido(), AHORA);
  assert.match(c, /Proveedor \/ destino: GAVI FASHION\nPedido: pedido_GAVI\.xlsx · de Stanislava · 04\/12\/2026 · 3 artículos, 16 uds\n/);
  assert.match(c, /Código o EAN \| Nombre del artículo \| Pedido \| Ha llegado \| Qué pasa/);
  const falta = c.indexOf('FALTA (2)'), sobra = c.indexOf('SOBRA (1)'), nop = c.indexOf('NO PEDIDO (1)');
  assert.ok(falta > 0 && sobra > falta && nop > sobra, c);
  assert.match(c.slice(falta, sobra), /Imanes casa X \| 10 \| 6 \|/);
  assert.match(c.slice(falta, sobra), /Chanclas \| 4 \| 0 \|/);
  assert.match(c.slice(sobra, nop), /PRADA PARADOXE EDP 90 \| 2 \| 3 \|/);
  assert.match(c.slice(nop), /7000000000005 \| \(sin nombre\) \| 0 \| 2 \|/);
  assert.doesNotMatch(c, /OTRAS/);
  const sin = cuerpo(base(), AHORA);
  assert.doesNotMatch(sin, /Pedido:|FALTA \(/);
});

test('csv con pedido: columna «Pedido» y estado', () => {
  const f = csvRecepcion(conPedido()).split('\r\n');
  assert.equal(f[0], 'EAN;Código;Nombre;Pedido;Ha llegado;Qué pasa;Estado;Foto');
  assert.deepEqual(f.slice(1).map((x) => x.split(';').at(-2)), ['SOBRA', 'FALTA', 'NO HA LLEGADO', 'NO PEDIDO']);
});
