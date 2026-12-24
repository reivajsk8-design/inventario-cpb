// Tenerife (TF) en el control de tabaco del almacén. node --test tests/tabaco-terminales.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { TERMINALS, TERM_COLORS, chipsTerminales, terminalInicialTabaco } from '../js/terminales.js';
import { nuevoEstado, crearMovimiento, verificarCadena, calcularStock, siguienteVale, resumenDia, nombreArchivo, filasExcelHistorico, avisoCambioTerminal, motivosEntrada, detalleMov } from '../js/tabaco-core.js';

const ANA = { id: 'p_ana', nombre: 'Ana' };
const L = (ref, qty) => ({ ref, name: 'CARTON ' + ref, ean: '', qty });
async function anotar(estado, datos) {
  const m = await crearMovimiento(estado, datos);
  estado.movs.push(m); estado.seq = m.seq; estado.lastHash = m.hash; estado.stock = calcularStock(estado.movs);
  return m;
}

test('chipsTerminales: salen las cuatro terminales de la lista única y solo va marcada la elegida', () => {
  const html = chipsTerminales('E');
  assert.deepEqual([...html.matchAll(/data-t="([^"]+)"/g)].map(m => m[1]), TERMINALS);
  assert.deepEqual([...html.matchAll(/class="chip on"[^>]*data-t="([^"]+)"/g)].map(m => m[1]), ['E']);
});

test('chipsTerminales: D, MSC y E se pintan exactamente igual que antes de añadir Tenerife', () => {
  assert.ok(chipsTerminales('E').startsWith('<button class="chip off" data-t="D">Term. D</button><button class="chip off" data-t="MSC">Term. MSC</button><button class="chip on" data-t="E">Term. E</button>'));
});

test('chipsTerminales: TF lleva el verde que ya usa Pedidos, marcada y sin marcar', () => {
  const tf = activa => /<button[^>]*data-t="TF"[^>]*>/.exec(chipsTerminales(activa))[0];
  assert.ok(tf('TF').includes(`background:${TERM_COLORS.TF.bg};color:${TERM_COLORS.TF.color}`));
  assert.ok(tf('E').includes(`background:${TERM_COLORS.TF.bgOff};color:${TERM_COLORS.TF.colorOff}`));
});

test('terminalInicialTabaco: en una PDA de Tenerife viene marcada TF; en las demás, E como siempre', () => {
  assert.equal(terminalInicialTabaco('tf'), 'TF');
  assert.equal(terminalInicialTabaco('bcn'), 'E');
  assert.equal(terminalInicialTabaco(null), 'E');
});

test('avisoCambioTerminal: sin movimientos, o si se toca la misma terminal, no pregunta', async () => {
  const e = nuevoEstado('D', {});
  assert.equal(avisoCambioTerminal(e, 'TF'), '');
  await anotar(e, { tipo: 'entrada', persona: ANA, lineas: [L('MARG40', 3)], extra: { motivo: 'Otro' } });
  assert.equal(avisoCambioTerminal(e, 'D'), '');
});

test('avisoCambioTerminal: con movimientos avisa de que el stock no cambia, diciendo de qué terminal es', async () => {
  const e = nuevoEstado('E', {});
  await anotar(e, { tipo: 'entrada', persona: ANA, lineas: [L('MARG40', 3)], extra: { motivo: 'Otro' } });
  const aviso = avisoCambioTerminal(e, 'TF');
  assert.ok(aviso.startsWith('Este móvil ya tiene stock de la Terminal E. Cambiar la terminal no cambia el stock. Para Tenerife, crea el control en un móvil nuevo.'), aviso);
  // si se cambió a TF por error, el stock sigue siendo de la E: no puede decir «de la Terminal TF»
  e.terminal = 'TF';
  assert.match(avisoCambioTerminal(e, 'D'), /ya tiene stock de la Terminal E\./);
});

test('un control creado con TF empieza vacío y todo lo suyo sale como TF, con el registro íntegro', async () => {
  const e = nuevoEstado('TF', {});
  assert.deepEqual([e.movs, e.stock, siguienteVale(e.movs)], [[], {}, 'V-0001']);
  await anotar(e, { tipo: 'inventario', persona: ANA, lineas: [L('MARG40', 10)], extra: { completo: true, ceros: [], diferencias: [] } });
  await anotar(e, { tipo: 'entrada', persona: ANA, lineas: [L('MARG40', 5)], extra: { motivo: 'Otro' } });
  const s = await anotar(e, { tipo: 'salida', persona: ANA, lineas: [L('MARG40', 4)], extra: { vale: siguienteVale(e.movs), destino: 'tienda', sinRecepcion: true } });
  assert.deepEqual(e.movs.map(m => m.terminal), ['TF', 'TF', 'TF']);
  assert.deepEqual(e.stock, { MARG40: 11 });
  assert.equal((await verificarCadena(e.movs)).ok, true);
  assert.match(resumenDia(e.movs, s.ts, e.terminal), /Tabaco almacén · Terminal TF ·/);
  assert.match(nombreArchivo('historico', e.terminal), /^historico_tabaco_TF_\d\d-\d\d-\d{4}\.xlsx$/);
  assert.equal(filasExcelHistorico(e.movs, { ok: true }).length, 4);
});

test('cambiar la terminal no toca lo ya registrado: mismos eslabones, mismo stock y registro íntegro', async () => {
  const e = nuevoEstado('E', {});
  await anotar(e, { tipo: 'entrada', persona: ANA, lineas: [L('MARG40', 3)], extra: { motivo: 'Otro' } });
  const antes = JSON.stringify(e.movs);
  e.terminal = 'TF';
  assert.equal(JSON.stringify(e.movs), antes);
  await anotar(e, { tipo: 'salida', persona: ANA, lineas: [L('MARG40', 1)], extra: { vale: 'V-0001' } });
  assert.deepEqual(e.movs.map(m => m.terminal), ['E', 'TF']);
  assert.equal((await verificarCadena(e.movs)).ok, true);
});

test('motivosEntrada: en TF se añade «Llegada Cebelander»; en las demás terminales, los tres de siempre', () => {
  assert.deepEqual(motivosEntrada('TF'), ['Llegada CISA', 'Llegada Cebelander', 'Vuelve de tienda', 'Otro']);
  for (const t of ['D', 'MSC', 'E']) assert.deepEqual(motivosEntrada(t), ['Llegada CISA', 'Vuelve de tienda', 'Otro']);
});

test('una entrada de Cebelander suma al stock y su motivo sale en el detalle y en el Excel', async () => {
  const e = nuevoEstado('TF', {});
  const m = await anotar(e, { tipo: 'entrada', persona: ANA, lineas: [L('CI-CAMB20', 7)], extra: { motivo: motivosEntrada('TF')[1] } });
  assert.deepEqual(e.stock, { 'CI-CAMB20': 7 });
  assert.equal(detalleMov(m), 'Llegada Cebelander');
  assert.equal(filasExcelHistorico(e.movs, { ok: true })[1][12], 'Llegada Cebelander');
  assert.equal((await verificarCadena(e.movs)).ok, true);
});
