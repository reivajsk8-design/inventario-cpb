import test from 'node:test';
import assert from 'node:assert/strict';
import { leePedidoFilas, pedidoDeHistorial, cargaPedido, quitaPedido, lineaPorProductos, asociaCodigo, sumaEnLinea, pendientesElegibles, progresoPedido } from '../js/recepcion-pedido-core.js';
import { nuevaRecepcion, sumaLectura, lineaDe, tieneCodigo as tieneCod } from '../js/recepcion-core.js';

const CAB_BCN = ['Usuario', 'Terminal', 'REF', 'Nombre', 'EAN', 'Ref. Proveedor', 'Familia', 'Cantidad pedida', 'Coste'];
const CAB_TF = ['Usuario', 'Terminal', 'Código Proxium', 'Nombre', 'EAN', 'Proveedor del pedido', 'Código del proveedor', 'Familia (Barcelona)', 'Cantidad pedida', 'Coste'];

test('leePedidoFilas: formato de Barcelona', () => {
  const r = leePedidoFilas([
    CAB_BCN,
    ['Stanislava', 'E', 'GAV-001', 'Imán Sagrada Familia', '8400000000011', 'G1', 'GAVI FASHION', 24, 0.5],
    ['Stanislava', 'E', 'GAV-002', 'Llavero Barça', '', 'G2', 'GAVI FASHION', '12', 0.4],
    ['', '', '', '', '', '', '', '', ''],
  ], 'pedido_GAVI_FASHION_TermE_Stanislava_04-10-2026.xlsx');
  assert.equal(r.ok, true);
  assert.equal(r.pedido.origen, 'excel');
  assert.equal(r.pedido.proveedor, 'GAVI FASHION');
  assert.equal(r.pedido.user, 'Stanislava');
  assert.equal(r.pedido.terminal, 'E');
  assert.equal(r.pedido.fecha, '04/10/2026');
  assert.equal(r.pedido.nombre, 'pedido_GAVI_FASHION_TermE_Stanislava_04-10-2026.xlsx');
  assert.deepEqual(r.pedido.lineas, [
    { ref: 'GAV-001', ean: '8400000000011', nombre: 'Imán Sagrada Familia', qty: 24 },
    { ref: 'GAV-002', ean: '', nombre: 'Llavero Barça', qty: 12 },
  ]);
});

test('leePedidoFilas: formato de Tenerife, cabecera desplazada y proveedor de la columna', () => {
  const r = leePedidoFilas([
    ['Pedido de Tenerife'], [],
    CAB_TF,
    ['Oleg', 'TF', 'TF-IKD-01', 'IMANES CASA KIKO', '', 'IKEBANA DESIGN', 'K-1', '', 50, 0.3],
    ['Oleg', 'TF', 'TF-IKD-01', 'IMANES CASA KIKO', '', 'IKEBANA DESIGN', 'K-1', '', 10, 0.3],
    ['Oleg', 'TF', 'TF-IKD-02', 'CHANCLAS', '', 'IKEBANA DESIGN', 'K-2', '', 0, 2],
    ['Oleg', 'TF', 'TF-IKD-03', 'LLAVEROS', '', 'IKEBANA DESIGN', 'K-3', '', '', 1],
  ], 'pedido_IKEBANA_TermTF_Oleg_01-12-2026.xlsx');
  assert.equal(r.ok, true);
  assert.equal(r.pedido.proveedor, 'IKEBANA DESIGN');
  assert.deepEqual(r.pedido.lineas, [{ ref: 'TF-IKD-01', ean: '', nombre: 'IMANES CASA KIKO', qty: 60 }]);
});

test('leePedidoFilas: sin columna de cantidad o sin líneas → error claro', () => {
  const a = leePedidoFilas([['REF', 'Nombre'], ['X', 'y']], 'x.xlsx');
  assert.equal(a.ok, false);
  assert.match(a.error, /Cantidad pedida/);
  const b = leePedidoFilas([CAB_BCN, ['a', 'E', 'R', 'n', '', '', 'F', 0, 0]], 'x.xlsx');
  assert.equal(b.ok, false);
  assert.match(b.error, /ningún artículo/);
  assert.equal(leePedidoFilas([], 'x.xlsx').ok, false);
});

test('leePedidoFilas: sin proveedor en las filas lo saca del nombre; EAN numérico de Excel como texto', () => {
  const r = leePedidoFilas([
    ['REF', 'Nombre', 'EAN', 'Cantidad pedida'],
    ['OLE-1', 'Plato', 8412345678901, 6],
  ], 'pedido_OLE_MOSAIC_TermE_Ana_10-12-2026.xlsx');
  assert.equal(r.pedido.proveedor, 'OLE MOSAIC');
  assert.equal(r.pedido.lineas[0].ean, '8412345678901');
});

test('pedidoDeHistorial: la entrada del historial de la PDA en el mismo formato', () => {
  const p = pedidoDeHistorial({ id: 'x', ts: 1, fecha: '2026-12-04', hora: '10:00', terminal: 'E', user: 'Stanislava', proveedor: 'GAVI FASHION', refs: 2, uds: 30,
    lineas: [{ ref: 'GAV-001', name: 'Imán', ean: '8400000000011', proxium: 'G1', family: 'GAVI FASHION', qty: 24, cost: 0.5 },
      { ref: 'GAV-002', name: 'Llavero', ean: '', proxium: 'G2', family: 'GAVI FASHION', qty: 6, cost: 0.4 }] });
  assert.deepEqual(p, { origen: 'historial', nombre: 'GAVI FASHION · 04/12/2026 10:00', proveedor: 'GAVI FASHION', user: 'Stanislava', terminal: 'E', fecha: '04/12/2026',
    lineas: [{ ref: 'GAV-001', ean: '8400000000011', nombre: 'Imán', qty: 24 }, { ref: 'GAV-002', ean: '', nombre: 'Llavero', qty: 6 }] });
});

const AHORA = new Date(2026, 11, 18, 10, 0);
const base = () => ({ ...nuevaRecepcion(AHORA), tienda: 'TE', tipo: 'ENTRADA', doc: 'ALB-77', proveedor: '', user: 'Arseni' });
const IMAN = { ref: 'GAV-001', name: 'IMAN SAGRADA FAMILIA', ean: '8400000000011', pvp: 3.5 };
const LLAV = { ref: 'GAV-002', name: 'LLAVERO BARCA', ean: '8400000000028', pvp: 4 };
const DB = [IMAN, LLAV];
const buscarRef = (r) => DB.find((p) => p.ref === r) || null;
const PED = { origen: 'excel', nombre: 'pedido_GAVI.xlsx', proveedor: 'GAVI FASHION', user: 'Stanislava', terminal: 'E', fecha: '04/12/2026',
  lineas: [{ ref: 'GAV-001', ean: '8400000000011', nombre: 'Imán', qty: 24 }, { ref: 'GAV-002', ean: '', nombre: 'Llavero', qty: 12 }, { ref: 'GAV-NEW', ean: '', nombre: 'Espejo nuevo', qty: 5 }] };

test('cargaPedido: cada línea pedida entra con su cantidad, 0 llegadas, datos de la base y el proveedor', () => {
  const rec = cargaPedido(base(), PED, buscarRef, 'bcn');
  assert.equal(rec.proveedor, 'GAVI FASHION');
  assert.deepEqual(rec.pedido, { origen: 'excel', nombre: 'pedido_GAVI.xlsx', proveedor: 'GAVI FASHION', user: 'Stanislava', terminal: 'E', fecha: '04/12/2026', lineas: 3, uds: 41 });
  assert.equal(rec.lineas.length, 3);
  const [a, b, c] = rec.lineas;
  assert.deepEqual([a.ref, a.ean, a.nombre, a.uds, a.esperado, a.delPedido, a.problema], ['GAV-001', '8400000000011', 'IMAN SAGRADA FAMILIA', 0, 24, true, '']);
  assert.equal(b.ean, '8400000000028');   // el EAN de la base si el pedido no lo traía
  assert.deepEqual([c.ref, c.ean, c.nombre, c.problema], ['GAV-NEW', '', 'Espejo nuevo', 'sin_alta']);
  assert.equal(new Set(rec.lineas.map((l) => l.key)).size, 3);
  assert.equal(cargaPedido({ ...base(), proveedor: 'GAVI' }, PED, buscarRef, 'bcn').proveedor, 'GAVI');
});

test('cargaPedido sobre lo ya contado: se reparte en sus líneas; lo demás queda NO PEDIDO', () => {
  let { rec } = sumaLectura(base(), '8400000000011', IMAN, 'bcn', 6);
  ({ rec } = sumaLectura(rec, '9999999999994', null, 'bcn', 2));
  rec = cargaPedido(rec, PED, buscarRef, 'bcn');
  assert.equal(rec.lineas.length, 4);
  const iman = rec.lineas.find((l) => l.ref === 'GAV-001');
  assert.deepEqual([iman.uds, iman.esperado, iman.delPedido], [6, 24, true]);
  const raro = rec.lineas.find((l) => l.ean === '9999999999994');
  assert.deepEqual([raro.noPedido, raro.esperado, raro.delPedido], [true, 0, undefined]);
});

test('con pedido, lo leído que no está en el pedido entra como NO PEDIDO; sin pedido, como siempre', () => {
  const rec = cargaPedido(base(), PED, buscarRef, 'bcn');
  const { linea } = sumaLectura(rec, '7000000000005', null, 'bcn', 3);
  assert.deepEqual([linea.noPedido, linea.esperado, linea.uds], [true, 0, 3]);
  const sin = sumaLectura(base(), '7000000000005', null, 'bcn', 3).linea;
  assert.equal(sin.noPedido, undefined);
  assert.equal(sin.esperado, '');
});

test('lineaPorProductos: casa por la ref de cualquiera de los productos que casan con el código', () => {
  const rec = cargaPedido(base(), PED, buscarRef, 'bcn');
  const otro = { ref: 'TF-X', name: 'otro', ean: '8400000000028' };
  assert.equal(lineaPorProductos(rec, [otro, LLAV]), rec.lineas[1].key);
  assert.equal(lineaPorProductos(rec, [otro]), null);
  assert.equal(lineaPorProductos(rec, []), null);
});

test('asociaCodigo: un genérico junta varios códigos y la 2ª lectura casa sola', () => {
  let rec = cargaPedido(base(), PED, buscarRef, 'bcn');
  const k = rec.lineas[2].key;   // Espejo nuevo, sin EAN
  rec = asociaCodigo(rec, k, '5000000000017');
  rec = asociaCodigo(rec, k, '5000000000024');
  rec = asociaCodigo(rec, k, '0005000000000024');   // el mismo con ceros: no se repite
  const l = rec.lineas[2];
  assert.equal(l.ean, '');   // la línea del pedido sigue siendo su ref; los códigos van aparte (revisión 1)
  assert.deepEqual(l.codigos, ['5000000000017', '5000000000024']);
  assert.equal(lineaDe(rec, '5000000000024').key, k);
  ({ rec } = sumaLectura(rec, '5000000000024', null, 'bcn', 2));
  assert.equal(rec.lineas[2].uds, 2);
  assert.equal(rec.lineas.length, 3);
  const r2 = sumaEnLinea(rec, k, 4);
  assert.equal(r2.linea.uds, 6);
  assert.equal(r2.rec.lineas[2].uds, 6);
});

test('pendientesElegibles: lo pedido que no ha llegado entero, primero lo que no tiene código', () => {
  let rec = cargaPedido(base(), PED, buscarRef, 'bcn');
  ({ rec } = sumaLectura(rec, '8400000000011', IMAN, 'bcn', 24));
  assert.deepEqual(pendientesElegibles(rec).map((l) => l.ref), ['GAV-NEW', 'GAV-002']);
});

test('progresoPedido: artículos, llegados, completos y unidades', () => {
  let rec = cargaPedido(base(), PED, buscarRef, 'bcn');
  ({ rec } = sumaLectura(rec, '8400000000011', IMAN, 'bcn', 24));
  ({ rec } = sumaLectura(rec, '8400000000028', LLAV, 'bcn', 3));
  ({ rec } = sumaLectura(rec, '7000000000005', null, 'bcn', 1));
  assert.deepEqual(progresoPedido(rec), { articulos: 3, llegados: 2, completos: 1, uds: 27, udsPedidas: 41 });
  assert.equal(progresoPedido(base()), null);
  ({ rec } = sumaLectura(rec, '8400000000011', IMAN, 'bcn', 1));   // de más: ya no cuenta como «cuadra»
  assert.equal(progresoPedido(rec).completos, 0);
});

test('quitaPedido: fuera lo pedido sin llegar; lo contado se queda sin pedido', () => {
  let rec = cargaPedido(base(), PED, buscarRef, 'bcn');
  ({ rec } = sumaLectura(rec, '8400000000011', IMAN, 'bcn', 5));
  ({ rec } = sumaLectura(rec, '7000000000005', null, 'bcn', 1));
  rec = quitaPedido(rec);
  assert.equal(rec.pedido, null);
  assert.equal(rec.lineas.length, 2);
  for (const l of rec.lineas) { assert.equal(l.esperado, ''); assert.ok(!l.delPedido && !l.noPedido); }
});

test('cargar otro pedido sustituye al anterior', () => {
  let rec = cargaPedido(base(), PED, buscarRef, 'bcn');
  rec = cargaPedido(rec, { ...PED, nombre: 'otro', lineas: [{ ref: 'GAV-002', ean: '', nombre: 'Llavero', qty: 2 }] }, buscarRef, 'bcn');
  assert.equal(rec.lineas.length, 1);
  assert.equal(rec.pedido.nombre, 'otro');
  assert.equal(rec.lineas[0].esperado, 2);
});

test('a mano con pedido: lo nuevo es NO PEDIDO y lo pedido no cambia', async () => {
  const { lineaManual, fijaLinea } = await import('../js/recepcion-core.js');
  let r = cargaPedido(nuevaRecepcion(), { origen: 'excel', nombre: 'p.xlsx', lineas: [{ ref: 'G1', ean: '8400000000017', nombre: 'Imán', qty: 10 }] }, () => null, 'BCN');
  r = lineaManual(r, { nombre: 'Llavero raro', uds: 3, esperado: 5 });
  const nueva = r.lineas.at(-1);
  assert.equal(nueva.noPedido, true);
  assert.equal(nueva.esperado, 0);
  r = lineaManual(r, { ean: '8400000000017', uds: 2, esperado: 99 });
  const iman = r.lineas.find((l) => l.ref === 'G1');
  assert.equal(iman.uds, 2);
  assert.equal(iman.esperado, 10);
  r = fijaLinea(r, iman.key, { uds: 4, esperado: 1 });
  assert.equal(r.lineas.find((l) => l.ref === 'G1').esperado, 10);
  assert.equal(r.lineas.find((l) => l.ref === 'G1').uds, 4);
});

test('cuerpo: la fecha del pedido no se repite si ya va en el nombre', async () => {
  const { cuerpo } = await import('../js/recepcion-core.js');
  let r = { ...nuevaRecepcion(), tienda: 'TE', tipo: 'ENTRADA', proveedor: 'GAVI', user: 'Olga' };
  r = cargaPedido(r, pedidoDeHistorial({ fecha: '2026-12-04', hora: '10:30', user: 'Stanislava', proveedor: 'GAVI', lineas: [{ ref: 'G1', name: 'Imán', ean: '', qty: 2 }] }), () => null, 'BCN');
  const t = cuerpo(r, new Date(2026, 11, 18, 12, 0));
  assert.ok(t.includes('Pedido: GAVI · 04/12/2026 10:30 · de Stanislava · 1 artículos, 2 uds'), t);
});

// ── arreglos de la revisión (18-12-2026) ──
test('revisión 1: asociar un código a una línea genérica no le cambia el EAN (sigue «sin código»)', () => {
  let r = cargaPedido(nuevaRecepcion(), { origen: 'excel', nombre: 'p', lineas: [{ ref: 'R1', ean: '', nombre: 'Imanes', qty: 10 }] }, () => ({ ref: 'R1', name: 'Imanes', pvp: 3 }), 'bcn');
  const k = r.lineas[0].key;
  r = asociaCodigo(r, k, '7000000000005');
  assert.equal(r.lineas[0].ean, '');
  assert.deepEqual(r.lineas[0].codigos, ['7000000000005']);
  assert.equal(lineaDe(r, '7000000000005').key, k);
});

test('revisión 2: al cargar el pedido junta en su línea todo lo ya leído del mismo artículo', () => {
  const P = { R2: { ref: 'R2', name: 'Llavero', ean: '8400000000111', pvp: 5 } };
  let r = nuevaRecepcion();
  ({ rec: r } = sumaLectura(r, '8400000000111', P.R2, 'bcn', 3));
  ({ rec: r } = sumaLectura(r, '8400000000222', P.R2, 'bcn', 2));   // EAN extra del mismo artículo
  r = cargaPedido(r, { origen: 'excel', nombre: 'p', lineas: [{ ref: 'R2', ean: '', nombre: 'Llavero', qty: 5 }] }, (ref) => P[ref] || null, 'bcn');
  assert.equal(r.lineas.length, 1);
  assert.equal(r.lineas[0].uds, 5);
  assert.equal(r.lineas[0].delPedido, true);
  assert.ok(!r.lineas.some((l) => l.noPedido));
  assert.ok(tieneCod(r.lineas[0], '8400000000222'));
});

test('revisión 2b: casa lo leído con el artículo de la otra tienda que comparte el EAN', () => {
  const BCN = { ref: 'R9', name: 'Taza', ean: '8400000000999', pvp: 5 }, TF = { ref: 'TF-R9', name: 'Taza TF', ean: '8400000000999', pvp: 5 };
  let r = nuevaRecepcion();
  ({ rec: r } = sumaLectura(r, '8400000000999', TF, 'bcn', 4));
  r = cargaPedido(r, { origen: 'excel', nombre: 'p', lineas: [{ ref: 'R9', ean: '', nombre: 'Taza', qty: 4 }] }, (ref) => (ref === 'R9' ? BCN : null), 'bcn', () => [BCN, TF]);
  assert.equal(r.lineas.length, 1);
  assert.equal(r.lineas[0].uds, 4);
  assert.equal(r.lineas[0].delPedido, true);
});

test('revisión 5: quitar el pedido devuelve lo que ponía el albarán', async () => {
  const { fijaLinea } = await import('../js/recepcion-core.js');
  let r = nuevaRecepcion();
  ({ rec: r } = sumaLectura(r, '8400000000111', { ref: 'R2', name: 'Llavero', pvp: 5 }, 'bcn', 3));
  r = fijaLinea(r, r.lineas[0].key, { esperado: 6 });
  r = cargaPedido(r, { origen: 'excel', nombre: 'p', lineas: [{ ref: 'R2', ean: '', nombre: 'Llavero', qty: 5 }] }, () => null, 'bcn');
  assert.equal(r.lineas[0].esperado, 5);
  r = quitaPedido(r);
  assert.equal(r.lineas[0].esperado, 6);
});

test('revisión 6: quitar el pedido no borra un pendiente con nota (ni el que se pida conservar)', () => {
  let r = cargaPedido(nuevaRecepcion(), { origen: 'excel', nombre: 'p', lineas: [{ ref: 'A', ean: '', nombre: 'A', qty: 1 }, { ref: 'B', ean: '', nombre: 'B', qty: 1 }, { ref: 'C', ean: '', nombre: 'C', qty: 1 }] }, () => null, 'bcn');
  const [a, b] = r.lineas;
  r = { ...r, lineas: r.lineas.map((l) => (l.key === a.key ? { ...l, nota: 'caja abierta' } : l)) };
  const q = quitaPedido(r, (k) => k === b.key);
  assert.deepEqual(q.lineas.map((l) => l.ref).sort(), ['A', 'B']);
});
