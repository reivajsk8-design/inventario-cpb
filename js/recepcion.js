// js/recepcion.js — pantalla «📦 Recepción → correo a logística» (se abre desde Albaranes). Lógica en recepcion-core.js.
// La pantalla de contar no tiene casillas de texto a propósito: la pistola escribe donde esté el foco, así que todo lo que
// se escribe va en hojas (el lector se pausa con una hoja abierta).
import { getAllProducts } from './db.js';
import { toast, esc, setNavTitle, openSheet, closeSheet } from './ui.js';
import { startScanner } from './scanner.js';
import { matchesEan } from './eans.js';
import { cameraSupported, openCamera, closeCamera, resumeCamera, beepOk, beepError } from './camera-scanner.js';
import { getTienda } from './tienda.js';
import { openCropEditor } from './recorte.js';
import { USERS_KEY, recuerdaUsuario, limpiaNombre, fechaCorta } from './export-core.js';
import {
  LOGISTICA_EMAIL, TIPOS_MOV, TIENDAS_LOG, nuevaRecepcion, problemaDe, lineaDe, sumaLectura, fijaLinea, quitaLinea, lineaManual, queLePasa,
  hayIncidencia, faltaDatoRec, tiendaPrecio, recalculaProblemas, asunto, cuerpo, mailtoUrl, csvRecepcion, nombreCsv, nombreFotoLinea,
} from './recepcion-core.js';

const KEY = 'irec';            // recepción a medias (sin fotos): sobrevive a cerrar la app
const KEY_HIST = 'irec_hist';  // últimas enviadas (solo el asunto y la fecha)
const PROVEEDORES = ['BSB', 'CISA', 'V&B', 'AHEMBO', 'Alfran'];

let _rec = null, _all = [], _fotos = [], _fotoN = 0, _onBack = null, _gen = 0;
let _ultCam = { ean: '', t: 0 };
const buscar = (ean) => _all.find((x) => matchesEan(x, ean)) || null;

const carga = (k, def) => { try { return JSON.parse(localStorage.getItem(k)) ?? def; } catch (e) { return def; } };
const guarda = () => localStorage.setItem(KEY, JSON.stringify(_rec));

export function hayRecepcionAMedias() { const r = carga(KEY, null); return !!(r && (r.lineas?.length || r.doc)); }

export async function abrirRecepcion(onBack) {
  const gen = ++_gen;
  _onBack = onBack;
  _all = await getAllProducts();
  if (gen !== _gen) return;
  _rec = carga(KEY, null) || nuevaRecepcion();
  pinta();
  startScanner(alLeer);
  if (!_rec.tienda && !_rec.lineas.length) hojaDatos();
}

export function cerrarRecepcion() {
  _gen++;
  closeCamera();
  startScanner(null);
}

// Las fotos viven en memoria hasta que se envía o se borra la recepción (salir a otra pestaña no las pierde)
function olvidaFotos() { _fotos.forEach((f) => URL.revokeObjectURL(f.url)); _fotos = []; _fotoN = 0; }

function salir() { cerrarRecepcion(); if (_onBack) _onBack(); }

// ── Lectura: como en Conteos, cada código abre la ficha para poner cuántas han llegado ──
const QUICK = [1, 6, 12, 24];   // perfumes de 1 en 1; licores en cajas de 6, 12 o 24 (Jose, 18-12-2026)

function alLeer(ean, desdeCamara = false) {
  if (desdeCamara) {
    // la cámara vuelve a ver el mismo código en el siguiente fotograma: el mismo EAN en menos de 1,5 s no cuenta
    const ahora = Date.now();
    if (ean === _ultCam.ean && ahora - _ultCam.t < 1500) { setTimeout(resumeCamera, 400); return; }
    _ultCam = { ean, t: ahora };
  }
  const p = buscar(ean), tienda = tiendaPrecio(_rec, getTienda());
  const problema = problemaDe(p, tienda);
  if (problema) beepError(); else beepOk();
  const seguir = () => { if (desdeCamara) setTimeout(resumeCamera, 600); };
  hojaCantidad(ean, p, problema, (n, conFoto) => {
    const { rec, linea } = sumaLectura(_rec, ean, p, tienda, n);
    _rec = rec; guarda(); pinta();
    toast(problema ? `⚠ Apuntado como incidencia · ${linea.uds} uds` : `+${n} ${linea.nombre} (llevas ${linea.uds})`, problema ? 'red' : 'green', 1600);
    if (conFoto) pideFoto({ linea: linea.key }, seguir); else seguir();
  }, seguir);
}

// Fotos ligadas a una línea (artículo nuevo): se nombran con su código para que en la oficina se sepa qué es cada una
const fotosDeLinea = (key) => _fotos.filter((f) => f.linea === key);
function fotosLinea() {
  const m = {};
  for (const f of _fotos) if (f.linea) (m[f.linea] = m[f.linea] || []).push(f.file.name);
  return m;
}

function hojaCantidad(ean, p, problema, onOk, onCancel) {
  const ya = lineaDe(_rec, ean);
  let qty = QUICK[0], manual = false, hecho = false;
  const sinAlta = problema === 'sin_alta';
  const conFoto = sinAlta && !(ya && fotosDeLinea(ya.key).length);   // artículo nuevo sin foto todavía: cantidad + foto en un toque
  openSheet(`
    ${problema ? `<div class="rc-alerta rc-alerta-mini">
      <div class="rc-alerta-tit">⚠️ ${sinAlta ? 'Este código no está dado de alta' : 'Este artículo sale SIN PRECIO'}</div>
      <p>No lo pongas en la estantería: déjalo aparte con una nota. Queda apuntado como <b>INCIDENCIA</b>.</p>
      ${sinAlta ? `<p class="rc-sub">${conFoto ? 'Pon cuántas han llegado y haz una 📸 foto del artículo: no hace falta escribir nada.' : '📸 Este artículo ya tiene foto.'}</p>` : ''}
    </div>` : ''}
    <div class="qty-sheet-product">
      <div class="prod-avatar">${esc(((p && p.family) || '?').slice(0, 2).toUpperCase())}</div>
      <div>
        <div class="qty-sheet-name">${esc(p ? p.name : (ya && ya.nombre) || 'Código sin alta')}</div>
        ${p ? `<div class="qty-sheet-meta">${esc(p.ref)} · ${esc(p.family || '')}</div>` : ''}
        <div class="qty-sheet-ean">EAN ${esc(ean)}</div>
        ${ya ? `<div class="rc-ya">Ya contadas: <b>${ya.uds}</b>${ya.esperado !== '' ? ` · pone el albarán: <b>${ya.esperado}</b>` : ''}</div>` : ''}
      </div>
    </div>
    <div class="qty-label">¿Cuántas han llegado?</div>
    <div class="qty-quick">${QUICK.map((q, i) => `<button class="qty-quick-btn${i === 0 ? ' active' : ''}" data-q="${q}">×${q}</button>`).join('')}</div>
    <div class="numpad-display-row"><div class="numpad-display" id="np-display">${qty}</div><button class="numpad-del" id="np-del">⌫</button></div>
    <div class="numpad">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button class="np-btn" data-n="${n}">${n}</button>`).join('')}
      <button class="np-btn zero" data-n="0">0</button>
      <button class="np-btn confirm" id="np-ok">✓</button>
    </div>
    <button class="add-btn" id="np-add"></button>
    ${conFoto ? '<button class="ph-secondary rc-ancho" id="np-sinfoto"></button>' : ''}
  `, () => { if (!hecho && onCancel) onCancel(); });
  const pintaQ = () => {
    document.getElementById('np-display').textContent = qty;
    document.getElementById('np-add').textContent = conFoto ? `📸 Han llegado ${qty} · hacer foto` : `Han llegado ${qty}`;
    const sf = document.getElementById('np-sinfoto');
    if (sf) sf.textContent = `Han llegado ${qty} · sin foto`;
  };
  document.querySelector('.qty-quick').onclick = (e) => {
    const b = e.target.closest('[data-q]'); if (!b) return;
    qty = +b.dataset.q; manual = false;
    document.querySelectorAll('.qty-quick-btn').forEach((x) => x.classList.toggle('active', x === b));
    pintaQ();
  };
  document.querySelector('.numpad').onclick = (e) => {
    if (e.target.id === 'np-ok') { ok(); return; }
    const n = e.target.dataset.n; if (n === undefined) return;
    qty = Math.min(parseInt((manual ? String(qty) : '') + n) || 0, 9999); manual = true;
    document.querySelectorAll('.qty-quick-btn').forEach((x) => x.classList.remove('active'));
    pintaQ();
  };
  document.getElementById('np-del').onclick = () => { qty = parseInt(String(qty).slice(0, -1)) || 0; manual = true; pintaQ(); };
  const ok = (foto = conFoto) => { if (qty <= 0) return; hecho = true; closeSheet(); onOk(qty, foto); };
  document.getElementById('np-add').onclick = () => ok();
  const sf = document.getElementById('np-sinfoto');
  if (sf) sf.onclick = () => ok(false);
  pintaQ();
}

// ── Pantalla principal ───────────────────────────────────────────
function pinta() {
  setNavTitle('Recepción');
  const left = document.getElementById('btn-nav-left');
  left.textContent = '‹ Albaranes'; left.onclick = salir;
  const r = _rec, inc = hayIncidencia(r), falta = faltaDatoRec(r);
  const uds = r.lineas.reduce((s, l) => s + l.uds, 0);
  const lineas = [...r.lineas].reverse();
  document.getElementById('main').innerHTML = `
    <div class="rc">
      <button type="button" class="rc-cab ${!(r.tienda && r.tipo) ? '' : inc ? 'mal' : 'bien'}" id="rc-datos">
        <span class="rc-cab-lab">Asunto del correo · toca para cambiar los datos</span>
        <span class="rc-cab-asunto">${esc(r.tienda && r.tipo ? asunto(r) : 'Faltan los datos del albarán')}</span>
        <span class="rc-cab-quien">${esc(limpiaNombre(r.user) || 'Sin nombre')}${r.bultosPapel !== '' || r.bultosRecibidos !== '' ? ` · bultos ${esc(r.bultosPapel === '' ? '—' : r.bultosPapel)} / ${esc(r.bultosRecibidos === '' ? '—' : r.bultosRecibidos)}` : ''}</span>
      </button>
      <div class="rc-pista">🔫 Pasa la pistola por el código de la <b>caja o la botella</b> (no el del albarán) y pon cuántas han llegado.</div>
      <div class="rc-botones">
        ${cameraSupported() ? '<button type="button" class="xd-op" id="rc-cam">📷 Cámara</button>' : ''}
        <button type="button" class="xd-op" id="rc-mano">＋ A mano</button>
        <button type="button" class="xd-op" id="rc-alb">📄 Albarán</button>
        <button type="button" class="xd-op" id="rc-foto">📸 Foto${_fotos.length ? ` (${_fotos.length})` : ''}</button>
        <button type="button" class="xd-op" id="rc-obs">📝 Notas${r.observaciones ? ' ✓' : ''}</button>
      </div>
      ${_fotos.length ? `<div class="rc-fotos">${_fotos.map((f, i) => `<button type="button" class="rc-foto" data-foto="${i}" style="background-image:url(${f.url})" aria-label="Foto ${i + 1}: ajustar o quitar">${f.albaran ? '<span class="rc-foto-tag">📄</span>' : ''}</button>`).join('')}</div>` : ''}
      <div class="rc-total">${r.lineas.length} artículos · ${uds} uds</div>
      ${lineas.length ? `<div class="rc-lista">${lineas.map(filaHTML).join('')}</div>`
        : '<div class="empty-state"><div class="icon">📦</div><p>Aún no has leído nada.<br>Pasa la pistola por el primer artículo.</p></div>'}
      <label class="rc-marca"><input type="checkbox" id="rc-marca" ${r.marcaIncidencia ? 'checked' : ''}> Hay una incidencia aunque todo cuadre (explícala en Notas)</label>
      <button type="button" class="add-btn" id="rc-enviar" ${falta ? 'disabled' : ''}>${esc(falta || (inc ? '✉️ Enviar correo · INCIDENCIA' : '✉️ Enviar correo · OK'))}</button>
      <button type="button" class="ph-danger rc-ancho" id="rc-borrar">Empezar otra (borra esta)</button>
    </div>`;

  document.getElementById('rc-datos').onclick = hojaDatos;
  document.getElementById('rc-mano').onclick = () => hojaLinea(null);
  document.getElementById('rc-foto').onclick = () => pideFoto({});
  document.getElementById('rc-alb').onclick = () => pideFoto({ albaran: true });
  document.getElementById('rc-obs').onclick = hojaNotas;
  document.getElementById('rc-enviar').onclick = hojaEnviar;
  document.getElementById('rc-borrar').onclick = confirmaBorrar;
  document.getElementById('rc-marca').onchange = (e) => { _rec = { ..._rec, marcaIncidencia: e.target.checked }; guarda(); pinta(); };
  const cam = document.getElementById('rc-cam');
  if (cam) cam.onclick = () => openCamera((ean) => alLeer(ean, true), toast);
  document.querySelectorAll('[data-linea]').forEach((b) => { b.onclick = () => hojaLinea(b.dataset.linea); });
  document.querySelectorAll('[data-foto]').forEach((b) => { b.onclick = () => quitaFoto(+b.dataset.foto); });
}

function filaHTML(l) {
  const que = queLePasa(l), nf = fotosDeLinea(l.key).length;
  const tit = l.nombre || (l.problema === 'sin_alta' ? '⚠ Código sin alta' : '(sin nombre)');
  return `<button type="button" class="rc-fila ${que ? 'mal' : ''}" data-linea="${esc(l.key)}">
    <span class="rc-fila-txt"><span class="rc-fila-nom">${nf ? `<span class="rc-fila-foto">📸${nf > 1 ? nf : ''}</span> ` : ''}${esc(tit)}</span>
      <span class="rc-fila-ean">${esc(l.ean || l.ref || 'sin código')}${l.esperado !== '' ? ` · albarán ${l.esperado}` : ''}</span>
      ${que ? `<span class="rc-fila-que">${esc(que)}</span>` : ''}</span>
    <span class="rc-fila-uds">${l.uds}</span></button>`;
}

// ── Hojas ────────────────────────────────────────────────────────
function hojaDatos() {
  const d = { ..._rec };
  const us = recuerdaUsuario(carga(USERS_KEY, []), '');
  openSheet(`
    <div class="ph-title">Datos del albarán o movimiento</div>
    <div class="xd-label">Tienda</div>
    <div class="xd-fila">${TIENDAS_LOG.map((t) => `<button type="button" class="xd-op" data-tienda="${t}">${t}</button>`).join('')}</div>
    <div class="xd-label">¿Qué es?</div>
    <div class="rc-tipos">${TIPOS_MOV.map((t) => `<button type="button" class="xd-op" data-tipo="${t.id}">${t.label}</button>`).join('')}</div>
    <label class="xd-label" for="rc-doc">Nº de albarán / expedición (tal cual viene)</label>
    <div class="rc-docfila"><input id="rc-doc" class="rc-in" type="text" autocomplete="off" maxlength="40" placeholder="EXP-B-26205, PT26.00312…">
      <button type="button" class="xd-op" id="rc-sinpapel">Sin papel</button></div>
    <label class="xd-label" for="rc-prov">Proveedor (o destino, si es traspaso)</label>
    <input id="rc-prov" class="rc-in" type="text" autocomplete="off" maxlength="30" placeholder="BSB, CISA…">
    <div class="xd-users">${PROVEEDORES.map((p) => `<button type="button" class="xd-op" data-prov="${esc(p)}">${esc(p)}</button>`).join('')}</div>
    <label class="xd-label" for="rc-user">¿Quién lo ha recibido o contado?</label>
    <input id="rc-user" class="rc-in" type="text" autocomplete="off" autocapitalize="words" maxlength="30" placeholder="Tu nombre…">
    ${us.length ? `<div class="xd-users">${us.map((u, i) => `<button type="button" class="xd-op" data-user="${i}">${esc(u)}</button>`).join('')}</div>` : ''}
    <div class="xd-label">Cajas o bultos</div>
    <div class="rc-docfila">
      <label class="rc-num"><span class="rc-sub">Según papel</span><input id="rc-bp" class="rc-in" type="number" inputmode="numeric" min="0" placeholder="—"></label>
      <label class="rc-num"><span class="rc-sub">Recibidos</span><input id="rc-br" class="rc-in" type="number" inputmode="numeric" min="0" placeholder="—"></label></div>
    <button type="button" class="add-btn" id="rc-dok">Listo, a contar</button>
  `);
  const box = document.getElementById('sheet-content');
  const $ = (id) => document.getElementById(id);
  $('rc-doc').value = d.doc || ''; $('rc-prov').value = d.proveedor || ''; $('rc-user').value = d.user || '';
  $('rc-bp').value = d.bultosPapel ?? ''; $('rc-br').value = d.bultosRecibidos ?? '';
  const marca = () => {
    box.querySelectorAll('[data-tienda]').forEach((b) => b.classList.toggle('on', b.dataset.tienda === d.tienda));
    box.querySelectorAll('[data-tipo]').forEach((b) => b.classList.toggle('on', b.dataset.tipo === d.tipo));
  };
  box.querySelectorAll('[data-tienda]').forEach((b) => { b.onclick = () => { d.tienda = b.dataset.tienda; marca(); }; });
  box.querySelectorAll('[data-tipo]').forEach((b) => { b.onclick = () => { d.tipo = b.dataset.tipo; marca(); }; });
  box.querySelectorAll('[data-prov]').forEach((b) => { b.onclick = () => { $('rc-prov').value = b.dataset.prov; }; });
  box.querySelectorAll('[data-user]').forEach((b) => { b.onclick = () => { $('rc-user').value = us[+b.dataset.user]; }; });
  $('rc-sinpapel').onclick = () => { $('rc-doc').value = fechaCorta(new Date()); };
  $('rc-dok').onclick = () => {
    const num = (v) => (v === '' ? '' : Math.max(0, Math.trunc(+v) || 0));
    _rec = { ..._rec, tienda: d.tienda, tipo: d.tipo, doc: limpiaNombre($('rc-doc').value), proveedor: limpiaNombre($('rc-prov').value),
      user: limpiaNombre($('rc-user').value), bultosPapel: num($('rc-bp').value), bultosRecibidos: num($('rc-br').value) };
    _rec = recalculaProblemas(_rec, buscar, getTienda());
    guarda(); closeSheet(); pinta();
  };
  marca();
}

function hojaLinea(key) {
  const l = key ? _rec.lineas.find((x) => x.key === key) : null;
  const nueva = !l;
  openSheet(`
    <div class="ph-title">${nueva ? 'Añadir artículo a mano' : esc(l.nombre || 'Código sin alta')}</div>
    ${!nueva && l.ean ? `<div class="rc-fila-ean">${esc(l.ean)}${l.ref ? ' · ' + esc(l.ref) : ''}</div>` : ''}
    ${nueva ? `<label class="xd-label" for="rc-lean">Código o EAN (si lo tiene)</label>
      <input id="rc-lean" class="rc-in" type="text" inputmode="numeric" autocomplete="off" maxlength="20">` : ''}
    ${nueva || l.problema === 'sin_alta' || !l.ref ? `<label class="xd-label" for="rc-lnom">Nombre (el que pone la caja o el albarán)</label>
      <input id="rc-lnom" class="rc-in" type="text" autocomplete="off" maxlength="60">` : ''}
    <div class="rc-docfila">
      <label class="rc-num"><span class="xd-label">Ha llegado</span><input id="rc-luds" class="rc-in" type="number" inputmode="numeric" min="0"></label>
      <label class="rc-num"><span class="xd-label">Pone el albarán</span><input id="rc-lesp" class="rc-in" type="number" inputmode="numeric" min="0" placeholder="—"></label>
    </div>
    <label class="xd-label" for="rc-lnota">¿Qué pasa? (roto, aplastado, otro código…)</label>
    <input id="rc-lnota" class="rc-in" type="text" autocomplete="off" maxlength="120">
    ${!nueva && fotosDeLinea(key).length ? `<div class="rc-fotos">${fotosDeLinea(key).map((f) => `<button type="button" class="rc-foto" data-lfoto="${_fotos.indexOf(f)}" style="background-image:url(${f.url})" aria-label="${esc(f.file.name)}"></button>`).join('')}</div>` : ''}
    <button type="button" class="ph-secondary rc-ancho" id="rc-lfoto">📸 ${nueva ? 'Guardar y hacer foto (código o artículo)' : 'Hacer otra foto'}</button>
    <button type="button" class="add-btn" id="rc-lok">${nueva ? 'Añadir' : 'Guardar'}</button>
    ${nueva ? '' : '<button type="button" class="ph-danger rc-ancho" id="rc-lquita">Quitar esta línea</button>'}
  `);
  const $ = (id) => document.getElementById(id);
  $('rc-luds').value = nueva ? 0 : l.uds;
  $('rc-lesp').value = nueva ? '' : l.esperado;
  $('rc-lnota').value = nueva ? '' : l.nota;
  if ($('rc-lnom')) $('rc-lnom').value = nueva ? '' : l.nombre;
  // conFoto: se puede guardar sin código ni nombre; la foto lo explica (y queda como incidencia para mirarla en la oficina)
  const guardar = (conFoto) => {
    const datos = { uds: $('rc-luds').value, esperado: $('rc-lesp').value, nota: $('rc-lnota').value };
    if ($('rc-lnom')) datos.nombre = $('rc-lnom').value;
    let k = key;
    if (nueva) {
      datos.ean = $('rc-lean').value.trim();
      if (!datos.ean && !limpiaNombre(datos.nombre)) {
        if (!conFoto) { toast('Escribe el código o el nombre, o haz una foto', 'amber'); return; }
        datos.nota = [String(datos.nota || '').trim(), 'Sin código legible: ver foto'].filter(Boolean).join('; ');
      }
      _rec = lineaManual(_rec, datos, datos.ean ? buscar(datos.ean) : undefined, tiendaPrecio(_rec, getTienda()));
      k = datos.ean ? (lineaDe(_rec, datos.ean) || {}).key : _rec.lineas[_rec.lineas.length - 1].key;
    } else _rec = fijaLinea(_rec, key, datos);
    guarda(); closeSheet(); pinta();
    if (conFoto && k) pideFoto({ linea: k });
  };
  $('rc-lok').onclick = () => guardar(false);
  $('rc-lfoto').onclick = () => guardar(true);
  document.querySelectorAll('[data-lfoto]').forEach((b) => { b.onclick = () => { closeSheet(); quitaFoto(+b.dataset.lfoto); }; });
  const q = $('rc-lquita');
  if (q) q.onclick = () => {
    fotosDeLinea(key).forEach((f) => { URL.revokeObjectURL(f.url); _fotos.splice(_fotos.indexOf(f), 1); });
    _rec = quitaLinea(_rec, key); guarda(); closeSheet(); pinta();
  };
}

function hojaNotas() {
  openSheet(`
    <div class="ph-title">Observaciones</div>
    <textarea id="rc-obs-t" class="rc-in rc-area" maxlength="1500" placeholder="Lo que haya que saber: cajas golpeadas, regalos sin cargo, quién se lo llevó…"></textarea>
    <button type="button" class="add-btn" id="rc-obs-ok">Guardar</button>`);
  const t = document.getElementById('rc-obs-t');
  t.value = _rec.observaciones || '';
  document.getElementById('rc-obs-ok').onclick = () => { _rec = { ..._rec, observaciones: t.value.trim() }; guarda(); closeSheet(); pinta(); };
}

// ── Fotos (solo en memoria: se mandan en el correo, no se guardan en la PDA) ──
// albaran: foto del papel → se abre el ajuste de esquinas (estilo CamScanner) ya detectadas; Cancelar deja la foto tal cual.
// linea: foto del artículo nuevo de esa línea (más pequeña, para que quepan muchas en un correo). despues(): al acabar o cancelar.
const MAX_FOTO = { albaran: 2400, linea: 1024, otra: 1600 };
function pideFoto({ albaran = false, linea = null } = {}, despues = null) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'image/*'; inp.capture = 'environment';
  let fin = false;
  const acaba = () => { if (!fin) { fin = true; if (despues) despues(); } };
  inp.addEventListener('cancel', acaba);
  inp.onchange = async () => {
    const f = inp.files && inp.files[0]; if (!f) { acaba(); return; }
    try {
      let nombre;
      if (linea) {
        const l = _rec.lineas.find((x) => x.key === linea) || { key: linea };
        nombre = nombreFotoLinea(l, new Set(_fotos.map((x) => x.file.name)));
      } else nombre = `${albaran ? 'albaran' : 'foto'}_${++_fotoN}.jpg`;
      const file = await reduce(f, nombre, MAX_FOTO[albaran ? 'albaran' : linea ? 'linea' : 'otra']);
      const foto = { file, url: URL.createObjectURL(file), albaran, linea };
      _fotos.push(foto);
      pinta();
      if (albaran) ajusta(foto); else toast(linea ? `📸 Foto guardada: ${nombre}` : '📸 Foto añadida', 'green', 1400);
    } catch (e) { toast('No se pudo leer la foto', 'red'); pinta(); }
    acaba();
  };
  inp.click();
}

function ajusta(foto) {
  openCropEditor(foto.url, async (dataUrl) => {
    try {
      const blob = await (await fetch(dataUrl)).blob();
      const file = new File([blob], foto.file.name, { type: 'image/jpeg' });
      URL.revokeObjectURL(foto.url);
      Object.assign(foto, { file, url: URL.createObjectURL(file), ajustada: true });
      toast('📄 Albarán ajustado', 'green', 1400);
    } catch (e) { toast('No se pudo ajustar: queda la foto original', 'amber'); }
    pinta();
  }, { auto: foto.albaran && !foto.ajustada, onCancel: () => { if (foto.albaran && !foto.ajustada) toast('Foto guardada sin ajustar', 'amber', 1400); } });
}

function reduce(file, nombre, max = 1600) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => (b ? res(new File([b], nombre, { type: 'image/jpeg' })) : rej(new Error('foto'))), 'image/jpeg', 0.8);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('foto')); };
    img.src = url;
  });
}

function quitaFoto(i) {
  const foto = _fotos[i];
  openSheet(`<div class="ph-title">Foto ${i + 1}${foto.albaran ? ' · albarán' : ''}</div>
    <img src="${foto.url}" alt="" class="rc-foto-grande">
    <button type="button" class="add-btn" id="rc-fa">✂️ Ajustar esquinas (estilo escáner)</button>
    <button type="button" class="ph-danger rc-ancho" id="rc-fq">Quitar</button>
    <button type="button" class="ph-secondary rc-ancho" id="rc-fn">Dejarla</button>`);
  document.getElementById('rc-fa').onclick = () => { closeSheet(); ajusta(foto); };
  document.getElementById('rc-fq').onclick = () => { URL.revokeObjectURL(foto.url); _fotos.splice(_fotos.indexOf(foto), 1); closeSheet(); pinta(); };
  document.getElementById('rc-fn').onclick = () => closeSheet();
}

// ── Enviar ───────────────────────────────────────────────────────
function archivos() {
  const csv = new File(['﻿' + csvRecepcion(_rec, { fotosLinea: fotosLinea() })], nombreCsv(_rec), { type: 'text/csv' });
  const orden = [..._fotos.filter((f) => f.albaran), ..._fotos.filter((f) => f.linea), ..._fotos.filter((f) => !f.albaran && !f.linea)];   // el albarán, el primero
  return [...orden.map((f) => f.file), ...(_rec.lineas.length ? [csv] : [])];
}

function puedeCompartir(files) {
  try { return !!(navigator.canShare && files.length && navigator.canShare({ files })); } catch (e) { return false; }
}

function hojaEnviar() {
  const falta = faltaDatoRec(_rec);
  if (falta) { toast(falta, 'amber'); return; }
  const files = archivos(), share = puedeCompartir(files), inc = hayIncidencia(_rec);
  openSheet(`
    <div class="ph-title">Enviar a logística</div>
    <div class="rc-env-para">Para: <b>${esc(LOGISTICA_EMAIL)}</b></div>
    <div class="rc-env-asunto ${inc ? 'mal' : 'bien'}">${esc(asunto(_rec))}</div>
    <div class="rc-env-info">${_fotos.length} foto(s) · ${_rec.lineas.length} artículo(s)${_rec.lineas.length ? ' · lista en archivo adjunto' : ''}</div>
    ${share ? `<button type="button" class="add-btn" id="rc-share">📤 Enviar con fotos y lista</button>
      <div class="rc-env-ayuda">Elige <b>Gmail</b>. El asunto y el texto ya van puestos; en «Para» escribe <b>logistica</b> y toca la dirección (ya está copiada).</div>` : ''}
    <button type="button" class="ph-secondary rc-ancho" id="rc-copia">📋 Copiar el asunto (por si Gmail no lo pone)</button>
    <button type="button" class="${share ? 'ph-secondary rc-ancho' : 'add-btn'}" id="rc-mail">✉️ Abrir el correo${share ? ' sin adjuntos' : ''}</button>
    ${!share && _fotos.length ? '<div class="rc-env-ayuda">Este móvil no deja adjuntar desde la app: añade las fotos en Gmail con el clip 📎.</div>' : ''}
  `);
  document.getElementById('rc-copia').onclick = async () => {
    try { await navigator.clipboard.writeText(asunto(_rec)); toast('Asunto copiado: pégalo en Gmail', 'green'); } catch (e) { toast('No se pudo copiar', 'red'); }
  };
  const s = document.getElementById('rc-share');
  if (s) s.onclick = async () => {
    try { await navigator.clipboard?.writeText(LOGISTICA_EMAIL); } catch (e) {}
    try {
      await navigator.share({ title: asunto(_rec), text: cuerpo(_rec, new Date(), { fotos: _fotos.length, fotosLinea: fotosLinea() }), files });
      closeSheet(); hojaConfirmar();
    } catch (e) { if (!e || e.name !== 'AbortError') toast('No se pudo compartir: usa «Abrir el correo»', 'red'); }
  };
  document.getElementById('rc-mail').onclick = () => {
    window.location.href = mailtoUrl(_rec, new Date(), { fotos: 0 });
    closeSheet(); setTimeout(hojaConfirmar, 600);
  };
}

function hojaConfirmar() {
  openSheet(`
    <div class="ph-title">¿Se ha enviado el correo?</div>
    <p class="rc-env-ayuda">Si lo has enviado, esta recepción se borra de la PDA (queda en el correo de logística).</p>
    <button type="button" class="add-btn" id="rc-si">Sí, enviado</button>
    <button type="button" class="ph-secondary rc-ancho" id="rc-no">No, todavía no</button>`);
  document.getElementById('rc-si').onclick = () => {
    const hist = [{ asunto: asunto(_rec), ts: Date.now(), user: _rec.user }, ...carga(KEY_HIST, [])].slice(0, 30);
    localStorage.setItem(KEY_HIST, JSON.stringify(hist));
    localStorage.setItem(USERS_KEY, JSON.stringify(recuerdaUsuario(carga(USERS_KEY, []), _rec.user)));
    localStorage.removeItem(KEY);
    olvidaFotos();
    toast('✅ ' + hist[0].asunto, 'green', 3000);
    closeSheet(); salir();
  };
  document.getElementById('rc-no').onclick = () => closeSheet();
}

function confirmaBorrar() {
  openSheet(`
    <div class="ph-title">¿Borrar esta recepción sin enviarla?</div>
    <p class="rc-env-ayuda">Se pierden los ${_rec.lineas.length} artículos leídos y las fotos.</p>
    <button type="button" class="ph-danger rc-ancho" id="rc-bsi">Sí, borrar y empezar otra</button>
    <button type="button" class="ph-secondary rc-ancho" id="rc-bno">No</button>`);
  document.getElementById('rc-bsi').onclick = () => {
    localStorage.removeItem(KEY);
    olvidaFotos();
    _rec = nuevaRecepcion();
    closeSheet(); pinta(); hojaDatos();
  };
  document.getElementById('rc-bno').onclick = () => closeSheet();
}

export function ultimasEnviadas(n = 5) { return carga(KEY_HIST, []).slice(0, n); }
