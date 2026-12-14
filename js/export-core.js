// js/export-core.js — lógica PURA de «¿quién, de qué terminal y qué es?» antes de exportar (sin DOM; tests/export-core.test.mjs).
// Las PDA pasan de mano en mano: el nombre y la terminal se preguntan en CADA export, nunca se heredan del anterior (14-12-2026).
import { TERMINALS } from './terminales.js';

export const USERS_KEY = 'ic_users';   // últimos nombres usados en esta PDA (para tocarlos en vez de escribir)
export const USERS_MAX = 6;
export const SIN_DATOS = { user: '', terminal: '', tipo: '', destino: '' };
export const TIPOS = {
  inventario: { label: 'Inventario', texto: 'INVENTARIO', fichero: 'conteos' },      // «conteos_…» es el nombre de siempre
  devolucion: { label: 'Devolución', texto: 'DEVOLUCIÓN', fichero: 'devolucion' },
  traspaso:   { label: 'Traspaso',   texto: 'TRASPASO',   fichero: 'traspaso' },
};

export function limpiaNombre(s) { return String(s ?? '').replace(/\s+/g, ' ').trim(); }

// Al menos dos letras: así un código leído con la pistola en la casilla no cuela como nombre
export function nombreValido(s) { return (limpiaNombre(s).match(/\p{L}/gu) || []).length >= 2; }

// Primer dato que falta, en palabras ('' = todo listo)
export function faltaDato(d, conTipo) {
  if (!nombreValido(d.user)) return 'Escribe quién ha contado';
  if (!TERMINALS.includes(d.terminal)) return 'Elige la terminal';
  if (!conTipo) return '';
  if (!TIPOS[d.tipo]) return 'Elige qué es';
  if (d.tipo === 'traspaso') {
    if (!TERMINALS.includes(d.destino)) return 'Elige a qué terminal va';
    if (d.destino === d.terminal) return 'El destino tiene que ser otra terminal';
  }
  return '';
}

// Columna «Tipo» del Excel
export function tipoTexto(d) {
  const t = TIPOS[d.tipo]; if (!t) return '';
  return d.tipo === 'traspaso' ? `${t.texto} a ${d.destino}` : t.texto;
}

export function textoBoton(d, accion) {
  const quien = limpiaNombre(d.user), t = TIPOS[d.tipo];
  if (d.tipo === 'traspaso') return `${accion} ${t.texto} ${d.terminal} → ${d.destino} · ${quien}`;
  return `${accion}${t ? ' ' + t.texto : ''} · Terminal ${d.terminal} · ${quien}`;
}

const safe = (s) => String(s ?? '').replace(/[\\/:*?"<>|]/g, '').trim().replace(/\s+/g, '_');

export function fechaCorta(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()}`;
}

export function nombreFichero(base, d, familia, ahora = new Date()) {
  const t = TIPOS[d.tipo];
  const term = d.tipo === 'traspaso' ? `${d.terminal}_a_${d.destino}` : d.terminal;
  return [t ? t.fichero : base, term, safe(familia), safe(d.user) || 'export', fechaCorta(ahora)].filter(Boolean).join('_') + '.xlsx';
}

export function recuerdaUsuario(lista, user) {
  const buenos = (Array.isArray(lista) ? lista : []).filter((x) => typeof x === 'string' && nombreValido(x));
  const u = limpiaNombre(user);
  if (!nombreValido(u)) return buenos.slice(0, USERS_MAX);
  return [u, ...buenos.filter((x) => x.toLowerCase() !== u.toLowerCase())].slice(0, USERS_MAX);
}

// Qué se va a exportar, y cuánto de ello se contó otro día (puede ser del compañero anterior)
export function resumenConteos(counts, ahora = new Date()) {
  const hoy = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime();
  let refs = 0, uds = 0, otroDia = 0, min = Infinity;
  for (const v of Object.values(counts || {})) {
    const n = !v ? 0 : ('almacen' in v || 'tienda' in v) ? (v.almacen || 0) + (v.tienda || 0) : (v.qty || 0);
    if (n <= 0) continue;
    refs++; uds += n;
    if (v.ts && v.ts < hoy) { otroDia++; min = Math.min(min, v.ts); }
  }
  return { refs, uds, otroDia, desde: otroDia ? fechaCorta(new Date(min)) : '' };
}
