// js/export-datos.js — hoja «¿Quién y de qué terminal?» que sale en CADA export. Empieza siempre vacía a propósito: la PDA la
// usa cada día una persona distinta y nadie se acuerda de cambiar el nombre o la terminal en Resumen (Jose, 14-12-2026).
import { openSheet, closeSheet, esc } from './ui.js';
import { TERMINALS } from './terminales.js';
import { TIPOS, SIN_DATOS, USERS_KEY, limpiaNombre, faltaDato, textoBoton, recuerdaUsuario } from './export-core.js';

function usuarios() {
  let l = [];
  try { l = JSON.parse(localStorage.getItem(USERS_KEY) || '[]'); } catch (e) {}
  // El nombre que ya tenía la PDA se ofrece como uno más, nunca se da por bueno
  const todos = recuerdaUsuario(l, '');
  const actual = limpiaNombre(localStorage.getItem('ic_user'));
  return actual && !todos.some((u) => u.toLowerCase() === actual.toLowerCase()) ? recuerdaUsuario([...todos.slice(0, 5), actual], '') : todos;
}

// opciones: { titulo, accion, conTipo, resumen, aviso } · onOk(datos) con datos = { user, terminal, tipo, destino }
export function pedirDatosExport({ titulo, accion = 'Exportar', conTipo = false, resumen = '', aviso = '', pregunta = '¿Quién ha contado?', preguntaTerm = '¿De qué terminal es?' }, onOk) {
  const d = { ...SIN_DATOS };
  const us = usuarios();
  const terms = (campo) => `<div class="xd-fila">${TERMINALS.map((t) => `<button type="button" class="xd-op" data-${campo}="${t}">${t}</button>`).join('')}</div>`;

  openSheet(`
    <div class="ph-title">${esc(titulo)}</div>
    ${resumen ? `<div class="xd-resumen">${esc(resumen)}</div>` : ''}
    ${aviso ? `<div class="xd-aviso">⚠️ ${esc(aviso)}</div>` : ''}
    <label class="xd-label" for="xd-user">${esc(pregunta)}</label>
    <input id="xd-user" type="text" autocomplete="off" autocapitalize="words" maxlength="30" placeholder="Escribe tu nombre…">
    ${us.length ? `<div class="xd-users">${us.map((u, i) => `<button type="button" class="xd-op" data-user="${i}">${esc(u)}</button>`).join('')}</div>` : ''}
    <div class="xd-label">${esc(preguntaTerm)}</div>
    ${terms('term')}
    ${conTipo ? `
    <div class="xd-label">¿Qué es?</div>
    <div class="xd-fila">${Object.entries(TIPOS).map(([k, t]) => `<button type="button" class="xd-op" data-tipo="${k}">${t.label}</button>`).join('')}</div>
    <div id="xd-destino" hidden><div class="xd-label">¿A qué terminal va?</div>${terms('dest')}</div>` : ''}
    <button type="button" id="xd-ok" class="add-btn" disabled></button>
  `);

  const box = document.getElementById('sheet-content');
  const inp = document.getElementById('xd-user');
  const ok  = document.getElementById('xd-ok');

  const pinta = () => {
    const marca = (sel, on) => box.querySelectorAll(sel).forEach((b) => { const s = on(b); b.classList.toggle('on', s); b.setAttribute('aria-pressed', s); });
    marca('[data-user]', (b) => us[+b.dataset.user].toLowerCase() === limpiaNombre(d.user).toLowerCase());
    marca('[data-term]', (b) => b.dataset.term === d.terminal);
    marca('[data-tipo]', (b) => b.dataset.tipo === d.tipo);
    marca('[data-dest]', (b) => b.dataset.dest === d.destino);
    const dest = document.getElementById('xd-destino');
    if (dest) dest.hidden = d.tipo !== 'traspaso';
    const falta = faltaDato(d, conTipo);
    ok.disabled = !!falta;
    ok.textContent = falta || textoBoton(d, accion);
  };

  inp.addEventListener('input', () => { d.user = inp.value; pinta(); });
  box.querySelectorAll('[data-user]').forEach((b) => b.addEventListener('click', () => { d.user = inp.value = us[+b.dataset.user]; pinta(); }));
  box.querySelectorAll('[data-term]').forEach((b) => b.addEventListener('click', () => { d.terminal = b.dataset.term; pinta(); }));
  box.querySelectorAll('[data-dest]').forEach((b) => b.addEventListener('click', () => { d.destino = b.dataset.dest; pinta(); }));
  box.querySelectorAll('[data-tipo]').forEach((b) => b.addEventListener('click', () => {
    d.tipo = b.dataset.tipo;
    if (d.tipo !== 'traspaso') d.destino = '';
    pinta();
  }));
  ok.addEventListener('click', () => {
    if (faltaDato(d, conTipo)) return;
    const datos = { ...d, user: limpiaNombre(d.user) };
    localStorage.setItem('ic_user', datos.user);
    localStorage.setItem(USERS_KEY, JSON.stringify(recuerdaUsuario(us, datos.user)));
    closeSheet();
    onOk(datos);
  });
  pinta();
}
