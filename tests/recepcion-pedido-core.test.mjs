import test from 'node:test';
import assert from 'node:assert/strict';
import { leePedidoFilas, pedidoDeHistorial } from '../js/recepcion-pedido-core.js';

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
