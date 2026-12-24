// js/terminales.js — lista ÚNICA de terminales de la app (antes estaba repetida en Pedidos, Albaranes, Resumen y el export).
// D, MSC y E son las terminales de Barcelona; TF es la tienda de Tenerife (añadida el 07-10-2026).
// Módulo puro (sin imports): se prueba en tests/terminales.test.mjs.
export const TERMINALS = ['D', 'MSC', 'E', 'TF'];

export const TERM_COLORS = {
  D:   { bg: '#FF6B00', bgOff: 'rgba(255,107,0,0.12)',   color: '#fff',    colorOff: 'rgba(255,107,0,0.8)'   },
  MSC: { bg: '#FFD60A', bgOff: 'rgba(255,214,10,0.12)',  color: '#1a1a1a', colorOff: 'rgba(255,214,10,0.85)' },
  E:   { bg: '#0A84FF', bgOff: 'rgba(10,132,255,0.12)',  color: '#fff',    colorOff: 'rgba(10,132,255,0.8)'  },
  TF:  { bg: '#30D158', bgOff: 'rgba(48,209,88,0.12)',   color: '#0b2a14', colorOff: 'rgba(48,209,88,0.9)'   },
};

// Terminal por defecto: la guardada si es válida; si no, TF en una PDA de Tenerife y D en Barcelona.
export function defaultTerminal(tienda, saved) {
  if (saved && TERMINALS.includes(saved)) return saved;
  return tienda === 'tf' ? 'TF' : 'D';
}

// ── Control de tabaco del almacén ──
// Terminal que viene marcada al crear el control: TF en una PDA de Tenerife; en las demás, la E de siempre.
export function terminalInicialTabaco(tienda) { return tienda === 'tf' ? 'TF' : 'E'; }

// Botones de terminal del Tabaco (crear el control y Ajustes). TF lleva el verde de Pedidos; las demás, el estilo de siempre.
export function chipsTerminales(activa) {
  return TERMINALS.map(t => {
    const on = t === activa, c = TERM_COLORS[t];
    const color = t === 'TF' ? ` style="background:${on ? c.bg : c.bgOff};color:${on ? c.color : c.colorOff}"` : '';
    return `<button class="chip ${on ? 'on' : 'off'}" data-t="${t}"${color}>Term. ${t}</button>`;
  }).join('');
}
