import test from 'node:test';
import assert from 'node:assert/strict';
import { limpiaNombre, nombreValido, faltaDato, tipoTexto, nombreFichero, textoBoton, recuerdaUsuario, resumenConteos, SIN_DATOS } from '../js/export-core.js';

const AHORA = new Date(2026, 11, 16, 12, 0);

test('nombre: se limpia y exige letras (un EAN pistoleado no vale)', () => {
  assert.equal(limpiaNombre('  Ana   María '), 'Ana María');
  assert.equal(nombreValido('Tatiana'), true);
  for (const n of ['', '   ', 'A', '8410113009197', '...', null]) assert.equal(nombreValido(n), false, String(n));
});

test('faltaDato: no deja pasar hasta tener nombre, terminal y tipo', () => {
  const ok = { user: 'Ana', terminal: 'D', tipo: 'devolucion', destino: '' };
  assert.equal(faltaDato(SIN_DATOS, true), 'Escribe quién ha contado');
  assert.equal(faltaDato({ ...ok, terminal: '' }, true), 'Elige la terminal');
  assert.equal(faltaDato({ ...ok, terminal: 'XX' }, true), 'Elige la terminal');
  assert.equal(faltaDato({ ...ok, tipo: '' }, true), 'Elige qué es');
  assert.equal(faltaDato({ ...ok, tipo: '' }, false), '');
  assert.equal(faltaDato(ok, true), '');
});

test('traspaso: exige destino y que sea otra terminal', () => {
  const t = { user: 'Olga', terminal: 'E', tipo: 'traspaso', destino: '' };
  assert.equal(faltaDato(t, true), 'Elige a qué terminal va');
  assert.equal(faltaDato({ ...t, destino: 'E' }, true), 'El destino tiene que ser otra terminal');
  assert.equal(faltaDato({ ...t, destino: 'D' }, true), '');
});

test('nombre del archivo: el inventario conserva «conteos_…»; los demás dicen lo que son', () => {
  const b = { user: 'Ana María', terminal: 'D', destino: '' };
  assert.equal(nombreFichero('conteos', { ...b, tipo: 'inventario' }, 'LICORES', AHORA), 'conteos_D_LICORES_Ana_María_16-12-2026.xlsx');
  assert.equal(nombreFichero('conteos', { ...b, tipo: 'devolucion' }, 'beauty Brands', AHORA), 'devolucion_D_beauty_Brands_Ana_María_16-12-2026.xlsx');
  assert.equal(nombreFichero('conteos', { ...b, terminal: 'E', tipo: 'traspaso', destino: 'D' }, 'VARIOS', AHORA), 'traspaso_E_a_D_VARIOS_Ana_María_16-12-2026.xlsx');
  assert.equal(nombreFichero('comparativa_stock', { ...b, tipo: '' }, '', AHORA), 'comparativa_stock_D_Ana_María_16-12-2026.xlsx');
  assert.equal(nombreFichero('conteos', { user: 'A/na:', terminal: 'E', tipo: 'inventario' }, 'V&B / X', AHORA), 'conteos_E_V&B_X_Ana_16-12-2026.xlsx');
});

test('texto de la columna Tipo y del botón', () => {
  assert.equal(tipoTexto({ tipo: 'inventario' }), 'INVENTARIO');
  assert.equal(tipoTexto({ tipo: 'traspaso', destino: 'D' }), 'TRASPASO a D');
  assert.equal(textoBoton({ user: 'Tatiana', terminal: 'D', tipo: 'devolucion' }, 'Exportar'), 'Exportar DEVOLUCIÓN · Terminal D · Tatiana');
  assert.equal(textoBoton({ user: 'Olga', terminal: 'E', tipo: 'traspaso', destino: 'D' }, 'Exportar'), 'Exportar TRASPASO E → D · Olga');
  assert.equal(textoBoton({ user: 'Ana', terminal: 'MSC', tipo: '' }, 'Continuar'), 'Continuar · Terminal MSC · Ana');
});

test('últimos nombres: el más reciente primero, sin repetir (da igual mayúsculas), máximo 6', () => {
  assert.deepEqual(recuerdaUsuario(['Olga', 'ana'], 'Ana'), ['Ana', 'Olga']);
  assert.equal(recuerdaUsuario(['aa', 'bb', 'cc', 'dd', 'ee', 'ff'], 'Nuevo').length, 6);
  assert.deepEqual(recuerdaUsuario(null, 'Ana'), ['Ana']);
  assert.deepEqual(recuerdaUsuario(['Ana', '8410113009197', 7], ''), ['Ana']);
});

test('resumen: artículos, unidades y cuántos se contaron otro día', () => {
  const hoy = new Date(2026, 11, 16, 8).getTime(), antes = new Date(2026, 11, 14, 23, 59).getTime();
  const r = resumenConteos({ a: { almacen: 2, tienda: 3, ts: hoy }, b: { qty: 4, ts: antes }, c: { almacen: 0, tienda: 0, ts: antes }, d: { tienda: 1 } }, AHORA);
  assert.deepEqual(r, { refs: 3, uds: 10, otroDia: 1, desde: '14-12-2026' });
  assert.deepEqual(resumenConteos({}, AHORA), { refs: 0, uds: 0, otroDia: 0, desde: '' });
});
