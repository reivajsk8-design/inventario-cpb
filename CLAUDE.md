# CLAUDE.md — Inventario CPB

Guía de contexto para Claude Code. Léela completa antes de tocar cualquier archivo.

---

## Qué es esta app

PWA mobile-first de gestión de inventario para la empresa CPB. Sin framework, vanilla JS ES modules, dark theme estilo iOS. Pensada para usarse desde el móvil con una pistola lectora de códigos de barras HID o con la cámara del dispositivo.

**URL producción:** https://reivajsk8-design.github.io/inventario-cpb/

---

## Repositorio y deploy

- **Rama de producción:** `main` — SIEMPRE hacer push aquí
- **⚠️ Existe `master` pero NO despliega.** Nunca hagas push a master creyendo que va a producción.
- **Deploy:** automático vía GitHub Pages al push a `main`
- **Remote:** `https://github.com/reivajsk8-design/inventario-cpb.git`
- **SW:** auto-incrementa `CACHE_NAME` en cada commit vía git pre-commit hook. Última versión: `cpb-v117`

```bash
# Flujo correcto
git add <archivos>
git commit -m "tipo: descripción"
git push origin main
```

---

## Estructura de archivos

```
C:\Inventario CPB\          ← GIT ROOT (producción)
├── index.html              ← HTML único, tabs + sheet overlay + toast + cam overlay
├── manifest.json           ← PWA manifest
├── sw.js                   ← Service worker (auto-bump CACHE_NAME en cada commit)
├── db.json.gz              ← BD de productos comprimida (11.485 artículos)
├── db-version.json         ← { "version": "2026-06-01b" }
├── eans-extra.json         ← EANs extra por ref (fuera de la BD)
├── css/
│   ├── base.css            ← Reset, variables CSS, fuentes
│   └── components.css      ← Todos los componentes UI
└── js/
    ├── app.js              ← Init, router de tabs, ensureUserName(), loadEansExtra()
    ├── db.js               ← IndexedDB: productos, albaranes, fotos, meta
    ├── filters.js          ← filterProducts(), mountFilterBar() — icono #fb-scan: viewfinder SVG
    ├── scanner.js          ← Escáner HID (keydown listener, buffer EAN)
    ├── camera-scanner.js   ← BarcodeDetector API: openCamera/closeCamera/resumeCamera/beepOk/beepMatch/beepError
    ├── stock.js            ← getStock/saveStock/clearStock, parseStockXLSX
    ├── ui.js               ← toast(), openSheet(), closeSheet(), openQtySheet(), openCountSheet()
    ├── eans.js             ← matchesEan(), openAssignEanSheet()
    ├── lista.js            ← Tab Lista: catálogo + edición local + conteo con zona + pistola (abre la ficha Conteo/Pedido)
    ├── conteos.js          ← Tab Conteos: conteo por zonas + cámara + comparación stock
    ├── pedidos.js          ← Tab Pedidos: gestión de pedidos + cámara (nav-right)
    ├── pedidos-core.js     ← Lógica PURA de pedidos: reparto por proveedor, filas Excel, historial, repetir (tests/)
    ├── pedidos-export.js   ← Hojas «⬇ Exportar pedido» (un Excel por proveedor) y «📜 Historial» (repetir/descargar/borrar)
    ├── albaranes.js        ← Tab Albaranes: CRUD + foto + PDF
    ├── resumen.js          ← Tab Resumen: stats + exports Excel + nombre usuario
    ├── tabaco.js           ← Tab Tabaco: setup, inicio, hoja de PIN, salida/entrada/recepción, buscador
    ├── tabaco-core.js      ← Lógica PURA del tabaco: cadena de hashes, stock, descuadres, filas Excel (tests/)
    ├── tabaco-store.js     ← Estado `itab` + eslabón duplicado en IndexedDB (`meta` → `tabaco-cadena`)
    ├── tabaco-inventario.js ← Inventario del almacén + «Cargar desde Excel» (PIN admin)
    ├── tabaco-historico.js ← Stock, descuadres/regularización, histórico/anulación, ajustes y exports
    ├── tienda-core.js      ← Lógica PURA de la tienda de la PDA (Barcelona/Tenerife): `precioMostrado()` (tests/)
    ├── tienda.js           ← Pregunta «¿De qué tienda es esta PDA?» al arrancar + hoja «Cambiar» en Resumen (`ic_tienda`)
    └── tutorial.js         ← Tutorial de primera vez
└── tests/pedidos-core.test.mjs ← node --test (lógica de pedidos, 7 pruebas)
└── tests/tabaco-core.test.mjs  ← node --test (núcleo del tabaco, 15 pruebas)
└── tests/tabaco-terminales.test.mjs ← node --test (Tenerife en el tabaco, aviso al cambiar de terminal y proveedor del pedido, 13 pruebas)
└── tests/tienda-core.test.mjs  ← node --test (precio por tienda Barcelona/Tenerife)
```

**Carpeta de utilidades** (NO en git):
```
C:\Inventario CPB\Inventario CPB\
├── update-db.cjs           ← Script para actualizar la BD (node update-db.cjs)
└── Mejoras App/            ← Archivos de datos para actualizaciones de BD
```

---

## CSS — variables disponibles

```css
--bg, --surface, --surface2, --separator
--accent (#0A84FF), --green (#30D158), --red (#FF453A), --amber (#FF9F0A)
--text, --text2, --text3
--radius-sm/md/lg/xl, --blur, --font
```

---

## Datos — localStorage keys

| Key | Formato | Descripción |
|-----|---------|-------------|
| `ic` | `{ ref: { almacen, tienda, notes, ts } }` | Conteos por zona + timestamp |
| `ic_zona` | `'almacen'` \| `'tienda'` | Zona activa en Conteos |
| `ic_user` | string | Nombre usuario (obligatorio al inicio) |
| `ic_tienda` | `'bcn'` \| `'tf'` | Tienda de esta PDA (Barcelona / Tenerife): decide qué PVP enseña la Lista. Se pregunta al arrancar (tras el nombre) y se cambia en Resumen. **No confundir con `ic_zona`** |
| `io` | `{ ref: qty }` | Pedidos |
| `ie` | `{ ref: { campo: valor } }` | Ediciones locales de productos |
| `ia` | `{ ref: artículo }` | Artículos nuevos creados localmente |
| `ix` | array | EANs pendientes de asignar |
| `is` | `{ ref: qty }` | Stock sistema PROXIUM (cargado desde Excel) |
| `itr` | string | Terminal para conteos/albaranes |
| `itp` | string | Terminal para pedidos |
| `itab` | `{ v:1, terminal, admin:{salt,hash}, personas[], movs[], stock, seq, lastHash, ajustes, …EnCurso }` | Control de tabaco del almacén: personas con PIN (solo salt + hash, nunca en claro), movimientos encadenados por hash (inmutables), stock derivado y borradores de salida/entrada/inventario |

**IndexedDB** (`inventario-cpb`): `products` (keyPath `ref`), `albaranes`, `albaran_photos`, `meta`
En `meta`, la clave **`tabaco-cadena`** guarda `{seq, lastHash, ts}` del último movimiento del tabaco: es la segunda copia del eslabón, la que delata que alguien ha recortado `itab` desde el navegador.

---

## Estructura de un producto

```json
{
  "ref": "ABA-001",
  "name": "ABANICO BARCELONA PUNTILLA BIS",
  "ean": "8435069400010",
  "family": "ABANICOS APARISI",
  "pvp": 3.5,
  "pvp_tf": 95.5,
  "cost": 0.65,
  "iva": 21,
  "proxium": "BARCELONA/P BIS"
}
```

`pvp_tf` = PVP Tenerife (lo emite el sync desde el Matcher; `null` = no está en la tarifa de Tenerife).

---

## Módulos JS — responsabilidades

### `camera-scanner.js`
Escáner de cámara vía BarcodeDetector API. Solo disponible en Chrome/Edge Android+Desktop (NO iOS — todos los navegadores iOS usan WebKit que no soporta BarcodeDetector).
- `cameraSupported()` — comprueba si el navegador soporta BarcodeDetector + getUserMedia
- `openCamera(onEan, toast)` — abre cámara trasera, crea AudioContext `_ctx` durante el gesto del usuario
- `resumeCamera()` — reanuda el bucle de detección tras confirmar un artículo
- `closeCamera()` — para el stream y cierra el AudioContext
- `beepMatch()` — jingle 1-up Mario cuando conteo cuadra con stock del sistema
- `beepOk()` — pip corto de «lectura registrada» (mismo tono que la cámara, funciona sin cámara). En **Tabaco** la pistola suena así en cada lectura válida; el 1-up queda solo para cuando la cantidad contada **cuadra con el pedido** (petición de Jose 29-10-2026: antes cada lectura sonaba con el 1-up y no se distinguía)
- `beepError()` — dos notas descendentes cuando EAN no encontrado en BD
- Internamente usa `_soundCtx` persistente (con `resume()`) para sonidos fuera de la cámara

### `ui.js`
Funciones compartidas de UI. **No importa de ningún otro módulo** excepto `scanner.js`.
- `openCountSheet(product, counts, zona, quickQtys, onResult, onZonaChange, onClose, notes = '')` — usado por **Conteos** y **Lista**. `onClose(notes)` se invoca al cerrar sin confirmar; `notes` se muestra como textarea pre-rellenado si no está vacío, o como botón toggle "📝 Añadir nota…" si está vacío.

### `filters.js`
Exporta `filterProducts()` y `mountFilterBar()`. El botón `#fb-scan` usa icono SVG viewfinder-circle (Heroicons v2).

### `scanner.js`
Escucha `keydown` globalmente. Detecta secuencias rápidas = EAN de pistola HID. Se pausa cuando hay un sheet abierto.

### `db.js`
IndexedDB de la app. Además de productos/albaranes/fotos: `getMeta(key)` / `setMeta(key, value)` genéricos sobre el store `meta` (los usa el tabaco para el eslabón `tabaco-cadena` y para el rastro `tabaco-cadena-anterior`).

### `tabaco-core.js`
**Lógica pura, sin DOM** (por eso se prueba con `node --test`): `esTabaco()`, `crearMovimiento()`/`hashDe()`/`verificarCadena()` (cadena SHA-256), `calcularStock()`/`aplicarMovimiento()`, `diferenciasInventario()`, `descuadres()`, `valesPendientes()`/`siguienteVale()`, `estadoMov()` (ANULADA · en camino · recibido · recibido · misma persona), `parseFilasStock()` (Excel de Conteos o de Proxium; las filas **sin cantidad** se saltan y se cuentan en `saltadas`: solo el 0 escrito a propósito es un cero), `filasExcelHistorico()` (**14 columnas**, con `Estado`) / `filasExcelRegularizacion()`, `resumenDia()`, `hashPin()` (**PBKDF2-SHA-256, 60.000 vueltas**) / `pinValido()`.

### `tienda-core.js` / `tienda.js`
Tienda de la PDA (Barcelona `bcn` / Tenerife `tf`), guardada en `ic_tienda`. `tienda-core.js` es **puro** (`TIENDAS`, `normTienda()`, `precioMostrado(p, tienda) → {valor, texto, falta}`: Barcelona enseña `pvp`, Tenerife `pvp_tf`; si falta, «—» en Barcelona y «sin precio Tenerife» en Tenerife, nunca inventa). `tienda.js`: `getTienda()`, `setTienda()`, `tiendaNombre()`, `ensureTienda()` (overlay `#welcome-tienda` al arrancar, después del nombre) y `openCambiarTienda(onDone)` (hoja desde la fila «Tienda» de Resumen). La Lista pinta el precio con `precioMostrado`; **solo en modo Tenerife** y solo si `pvp_tf` difiere de `pvp` la tarjeta enseña los dos («🏙 Barcelona … · 🏝 Tenerife …»; en Barcelona la tarjeta no cambia); el campo de editar/alta se llama «PVP Barcelona (€)» (en Tenerife con la nota «El precio de Tenerife se cambia en el Matcher (Tarifas), no aquí»); y en Tenerife avisa (toast ámbar, una vez por sesión) si la base no trae ningún `pvp_tf` («…pulsa Actualizar (o cierra y abre la app)»).

### `tabaco-store.js`
Persistencia del módulo: `cargar()`/`guardar()` sobre `itab`, `crear()`, `registrar()` (crea el movimiento encadenado, recalcula el stock, guarda y **duplica el eslabón en IndexedDB**), `verificarIntegridad()`, personas (`altaPersona` —nombre único entre activas, «Administrador» reservado—, `cambiarPinPersona`, `bajaPersona`, `buscarPersonaPorPin`, `esAdminPin`), `exportarCopia()`, `borrarModulo()`, `registroAnterior()`.
- **Dos ventanas a la vez** (la app instalada + una pestaña del navegador): `guardar()` mira lo que hay en el disco antes de escribir y, si va por delante (más `seq`, o el mismo `seq` con otro `lastHash`), **no pisa nada**: lanza «El control de tabaco se ha usado en otra ventana. Recarga la app para seguir.». `registrar()` guarda una copia con el movimiento dentro y solo toca el estado de la pantalla si el guardado salió bien.
- `verificarIntegridad()` devuelve `{ ok, problemas, avisos, n }`: `problemas` = el registro no cuadra (banda **roja**); `avisos` = no se pudo **leer o guardar** la segunda copia del eslabón, o sea que la detección de borrados está apagada en ese móvil (aviso **ámbar**; el registro sigue dándose por bueno).
- Borrar el módulo o rehacer el setup apunta antes en IndexedDB (`tabaco-cadena-anterior`) cuántos movimientos había y cuándo fue el último; ese rastro sale en el inicio, en el setup y en Ajustes.

### `tabaco.js`
La pestaña: `mount/unmount`, setup de primera vez, inicio con la banda de integridad, hoja de PIN (numpad; 5 fallos = 30 s de espera, **guardada en `ajustes.pinBloqueoHasta`** para que aguante la recarga), salida a tienda con vale y tope de stock (revalidado **al confirmar**), entrada, recepción en tienda y buscador de artículos de tabaco. Expone `ctx` (estado, `pedirPin`, `refrescar`, `setOnEan`, `guardar`…) a los otros dos módulos.
- Escucha el evento **`storage`**: si otra ventana cambia `itab`, recarga el estado, avisa y repinta. Todo guardado de la interfaz pasa por `guardaAviso`/`ctx.guardar`, que avisa con un toast en vez de dejar la pantalla a medias.
- `mount()` es asíncrono: lleva número de montaje (`_gen`) y se abandona tras cada `await` si ya se cambió de pestaña (si no, pintaba encima de Lista y volvía a coger la pistola).
- El `stock` guardado es solo una **caché**: si no cuadra con los movimientos, la pantalla usa el recalculado (así no se «crea» stock editando `itab` a mano).

### `tabaco-inventario.js`
Inventario del almacén (cada lectura SUMA, tocar una línea fija el número, completo/parcial, borrador con PIN) y **«Cargar desde Excel»** (PIN admin; solo entra el tabaco, avisa de lo que ignora y de las filas sin cantidad).

### `tabaco-historico.js`
Stock, descuadres + regularización (PIN admin, barco y Excel para Proxium), histórico con filtros + detalle + anulación (contramovimiento; **no** se anula lo que dejaría el almacén en negativo: «ese tabaco ya ha salido del almacén»), resumen del día para WhatsApp, ajustes (personas, terminal, avisos, PIN admin, copia JSON, borrar el módulo) y los helpers compartidos `ensureXLSX`/`descargaExcel`/`compartirTexto`. El histórico pinta **300 movimientos** como máximo, con botón «Mostrar más».

### Cada tab
Exporta `mount()` y `unmount()`. `mount()` renderiza en `#main` y configura botones del nav. `unmount()` limpia.

---

## Iconos SVG (Heroicons v2, MIT, inline)

Todos inline en el HTML/JS, sin CDN. Usan `stroke="currentColor"` para heredar color activo.

| Ubicación | Icono Heroicons |
|-----------|----------------|
| Tab Lista | `queue-list` |
| Tab Conteos | `clipboard-document-list` |
| Tab Pedidos | `shopping-cart` |
| Tab Albaranes | `truck` |
| Tab Resumen | `chart-bar` |
| Buscador `#fb-scan` | `viewfinder-circle` (pistola/teclado) |
| Cámara zona bar / nav Pedidos | `camera` (móvil) |
| Albaranes "Tomar foto" | `camera` |

---

## Actualizar la base de datos
> **Ojo (2026-10-01):** el EAN principal solo se corrige en el Matcher + sync; la PDA solo añade EANs adicionales locales y estos
> pueden «ganar» al escanear (ver docs/handoff.md 2026-10-01).


```bash
# 1. Colocar archivos nuevos en C:\Inventario CPB\Inventario CPB\Mejoras App\
# 2. Editar update-db.cjs si hay nuevos archivos fuente
cd "C:\Inventario CPB\Inventario CPB"
node update-db.cjs
# 3. Hacer push (el script ya genera db.json.gz en el git root)
cd "C:\Inventario CPB"
git add db.json.gz db-version.json
git commit -m "chore: actualizar BD YYYY-MM-DD — descripción"
git push origin main
```

**Reglas BD:**
- Usar siempre `zlib.gunzipSync` / `zlib.gzipSync` de Node (NO `require('node_modules/pako')` — falla)
- NUNCA reemplazar con el CSV de PROXIUM directamente — el CSV puede tener menos productos
- Siempre bumpar `db-version.json` para que la app muestre el banner de actualización
- Formato de versión: `YYYY-MM-DD` o `YYYY-MM-DDx` si hay varias en el mismo día

---

## Convenciones de código

- **Sin frameworks.** Vanilla JS puro, ES modules.
- **Sin comentarios** excepto cuando el porqué no es obvio.
- **innerHTML para renderizar listas.** No cambiar a otro enfoque.
- **CSS inline para estados dinámicos.** CSS en components.css para clases reutilizables.
- **No añadir dependencias npm** a producción. Libs externas (xlsx, jsPDF, pako) lazy desde CDN.
- **Commits frecuentes** con mensajes descriptivos, formato `tipo: descripción`.

---

## Mejoras implementadas (histórico)

| Fecha | Mejora |
|-------|--------|
| 2026-05-08 | Soporte multi-EAN, corrección duplicados BD |
| 2026-05-15 | PrecioScan — consulta precios por EAN |
| 2026-05-27 | Actualización BD: +10 artículos, 27 EANs |
| 2026-06-01 | Conteos por zonas Almacén/Tienda |
| 2026-06-01 | Forzar nombre de usuario al inicio |
| 2026-06-01 | Fix bug RTL en panel EAN no encontrado |
| 2026-06-01 | Conteos ordenados por timestamp |
| 2026-06-01 | Artículos nuevos visibles en Conteos |
| 2026-06-01 | Escáner de cámara en Conteos y Pedidos |
| 2026-06-01 | Sonidos: beep scan, jingle 1-up match, error EAN |
| 2026-06-01 | BD: familias saneadas, LUXOTTICA GROUP, VARIOS eliminado |
| 2026-06-02 | Iconos SVG Heroicons v2 en tab bar y controles |
| 2026-06-02 | Fix: cámara se reanuda automáticamente al cerrar sheet (EAN no encontrado o sin confirmar) |
| 2026-06-02 | Notas por artículo en Conteos: toggle → textarea, indicador en lista, columna en Excel |
| 2026-06-02 | Notas se guardan al cerrar panel sin confirmar (si el artículo ya tiene conteo) |
| 2026-06-02 | EAN extra FORR20 — 4030600347584 |
| 2026-06-02 | BD: 6 refs conflictivas resueltas (PPRA264/265/266, PHER54/55/57) + familia PERFUMES |
| 2026-06-02 | Back guard — doble atrás para salir de la PWA (toast de aviso en primera pulsación) |
| 2026-06-02 | Gestionar datos locales — 4 resets independientes con confirmación inline + detección inteligente ia |
| 2026-07-03 | EAN con ceros a la izquierda: `normEan()` en `js/eans.js` — `matchesEan` compara sin ceros iniciales (mismo GTIN, p.ej. Victoria Secret) |
| 2026-07-03 | IVA solo real: limpieza de `db.json.gz` (1.695 con `2100`/`0` → `21`); el fallo venía propagado desde el matcher vía sync |
| 2026-07-14 | Chequeo de seguridad: `esc()` (en `ui.js`, exportada) anti-XSS en innerHTML de todas las vistas (nombres/proveedor/notas) |
| 2026-07-14 | SRI (`integrity`) en pako (CDN); `.gitignore` endurecido (no publicar `*.cjs`/`*.bat`/backups/ruta interna); permisos de carpeta restringidos |
| 2026-07-14 | PENDIENTE (decisión del usuario): la app + `db.json.gz` (costes/márgenes) son PÚBLICAS en GitHub Pages → falta control de acceso (Cloudflare Access u otro) |
| 2026-10-20 | **Pistola en Lista**: al leer un código de barras en la pestaña Lista se abre la ficha del artículo (Conteo / Pedido), igual que en Pedidos y Conteos; EAN desconocido → pita y ofrece asignarlo. Lista ahora coge la pistola al montar (`_gen` como Tabaco) y la suelta al salir (`startScanner(null)`): antes se quedaba con la de la pestaña anterior (p. ej. pistolear en Lista tras Pedidos sumaba al pedido). Humo CDP `humo_lista_pistola.mjs` (scratchpad, 6/6) |

---

## Backlog pendiente

1. Estado "Pendiente" seleccionable en Albaranes
2. Export PDF de lista de albaranes completa


### 2026-08-27 — Marca CPB: splash + logo en barra + tutorial + iconos PWA
- `index.html`: `#splash` (logo `icons/cpb-logo.png` + barra de progreso) antes de `#app`; favicon PNG y apple-touch-icon PNG.
- `js/app.js`: `hideSplash()` (mín. 400 ms) llamado tras `openDB()` (antes de `ensureUserName`, que espera al usuario) y en el `.finally` de `init()`.
- `js/ui.js`: `export function setNavTitle(t)` — en 'Inventario CPB' pinta el logo (`.nav-logo`); **usar siempre este helper**, no `nav-title.textContent`.
- `js/tutorial.js`: primera pantalla con `.tut-logo` en vez del icono.
- `icons/`: `cpb-logo.png`, `icon-192/512/180.png`, `favicon-32.png`, `icon.svg` (paleta azul marino de la suite); `manifest.json` con PNGs; `sw.js` PRECACHE ampliado.
- Pruebas: Chrome headless por CDP (tiempo real); `--virtual-time-budget` no vale (IndexedDB no avanza).

### 2026-09-01 — Limpieza: PrecioScan viejo eliminado del repo
- Quitado el botón "🌐 PrecioScan" de Resumen (su buscador necesitaba un servidor local muerto; la función vive ahora en el Matcher, botón 🌐 Precio de mercado).
- Borrados del repo: precio-scan.html/-server.js, start-servidor.bat, cpb-tarifa-2026-ean.json, netlify.toml, package*.json (el sync no usa npm).
- docs/ fuera del repo público (untracked + .gitignore), se conserva en local. Copias de todo en Downloads\ANTERIOR\inventario-restos-2026-09-01.

### 2026-09-02 — Stock de conteos: acepta también el export de RÉGIMEN GENERAL
- `js/stock.js`: la cabecera puede ser "Artículo + Cantidad" (depósito fiscal) o "Código + Stock/Disponible" (régimen general, "Detalle del stock" de Proxium).
- `js/conteos.js`: cargar un archivo SUMA al stock ya cargado (permite DF + general en dos archivos); "Eliminar stock cargado" vacía todo. Toast muestra nuevos y total.

### 2026-09-26 — Control de tabaco del almacén (pestaña Tabaco)
- **Por qué:** en la Terminal E desaparecen unos 6 cartones a la semana y no queda constancia de quién saca qué. Pedido por Jose.
- Pestaña nueva **🚬 Tabaco** (la 6ª de la barra): salida a tienda con **vale numerado** y PIN de quien la hace, recepción en tienda con PIN (las diferencias quedan como descuadre de tránsito), entradas al almacén, inventario (pistola/cámara o **Excel** de conteos), stock, descuadres + regularización por barco con Excel para Proxium, histórico con anulación (contramovimiento: nunca se borra nada) y ajustes (personas, terminal, copia JSON).
- **Registro inalterable:** cada movimiento lleva `prevHash + hash` (SHA-256) y el último eslabón se duplica en IndexedDB (`meta` → `tabaco-cadena`). Al abrir la pestaña se comprueban cadena, stock y eslabón: si alguien ha tocado o recortado los datos sale la banda roja «⚠ Registro alterado: …» y el Excel del histórico lo marca. Los PIN se guardan solo como `salt + hash`.
- Ficheros: `js/tabaco-core.js` (puro), `js/tabaco-store.js`, `js/tabaco.js`, `js/tabaco-inventario.js`, `js/tabaco-historico.js`, `js/tabaco-pedido.js`; `getMeta/setMeta` en `js/db.js`; estilos `.tb-*` en `css/components.css`; pestaña en `index.html` / `js/app.js` / `sw.js`.
- Datos en `localStorage.itab` (solo en ese móvil). Siguiente paso previsto: volcado a la nube (spec §9).
- **Tanda de arreglos tras la revisión final (2026-09-26):** los PIN pasan a **PBKDF2-SHA-256 (60.000 vueltas)**; **dos ventanas abiertas ya no se pisan el registro** (`guardar()` no escribe si el disco va por delante y la pestaña escucha el evento `storage`); el Excel del histórico lleva la columna **«Estado»** (14 columnas, `estadoMov()` en el núcleo); una **celda de cantidad vacía** en el Excel ya no cuenta como 0; la salida **revalida el tope de stock al confirmar** y la pantalla usa el **stock recalculado**, no la caché; no se anula una entrada cuyo tabaco **ya salió**; si IndexedDB no deja leer/guardar la segunda copia del eslabón sale un **aviso ámbar** (`avisos`) en vez de callarse; **borrar o recrear el módulo deja rastro** (`tabaco-cadena-anterior`); el histórico pinta **300** movimientos con «Mostrar más»; no hay **dos personas activas con el mismo nombre** ni «Administrador»; el **bloqueo por 5 fallos** aguanta la recarga; y el montaje asíncrono de la pestaña ya no pinta encima de otra.
- **Al usarlo:** una sola ventana a la vez (si se usan dos, la app avisa y hay que recargar); y el PIN de administrador **no sirve para picar salidas** — Jose tiene que estar también de alta como persona.
- **Recepción en tienda opcional (2026-09-28, pedido de Jose tras la prueba real: hoy almacén y tienda están en la misma terminal):** interruptor en ⚙ Ajustes «Confirmar la recepción en tienda con PIN» (`ajustes.recepcion`; **apagado por defecto**, y un estado antiguo sin la clave cuenta como apagado; núcleo `recepcionActiva(estado)`). **Apagado:** el inicio no muestra «Recibir en tienda» (salvo que queden vales antiguos en camino: «N vales antiguos en camino», para poder confirmarlos), la salida se registra con `extra.sinRecepcion: true`, no cuenta en `valesPendientes`, su estado es **«entregada»** (`estadoMov`: histórico, detalle, resguardo y Excel) y se puede anular como una entrada (sin inventario posterior, sin dejar negativos). **Encendido:** todo como antes (vale «en camino» hasta la recepción con PIN; la sección «Aviso de vale sin recibir» solo se enseña encendido). Las salidas registradas apagado NO pasan a «en camino» si luego se enciende.
- **Hace falta contexto seguro:** los PIN y la cadena de hashes usan `crypto.subtle`, que solo existe en **HTTPS** (o `localhost`). La pestaña Tabaco se usa desde **GitHub Pages**; **nunca** desde `http://192.168.1.20:3001` (ahí no hay `crypto.subtle` y el módulo no arranca).
- **📦 Recibir pedido (2026-10-28, pedido de Jose: que el conteo del palé de CISA sea la entrada):** botón nuevo en el inicio del Tabaco (`textoBotonPedido`). **Jose** carga con su **PIN de administrador** el Excel de compra manual de TransferScan (`COMPRA_<prov>_FT<factura>_ARC-<arc>.xlsx`, hoja `Compra`; el mismo que usa para la compra en Proxium; llega a la PDA por email a comportbcn2@gmail.com o por Bluetooth) → `estado.pedido = { id, archivo, proveedor, factura, arc, cargado, lineas, avisos, recepcion }` (un solo pedido a la vez; los códigos repetidos se suman, las filas sin Código Proxium se avisan **por su nombre** y no se cargan —se apuntan en Incidencias, alta en Proxium y «Entrada al almacén» manual—, lo que no es tabaco se ignora y se cuenta). **El chico** cuenta con **su PIN**: cada fila enseña **lo pedido** (número en gris con la etiqueta «pedido» hasta contarla; después el contado en grande con «de N» debajo —rojo si falta, verde si sobra—; los sobrantes llevan «no pedido». Jose lo pidió el 29-10-2026 al probarlo en real: el conteo ciego original no le servía), **pitido cuando cuadra** como en Conteos, banda cuadrados / con diferencia / sin contar, sobrantes, **tocar una fila también SUMA** (como Conteos: las cajas de un artículo pueden venir repartidas por el palé; desde la misma hoja «✎ Dejar recibido en ×N en vez de X» corrige el total y «No vino ninguno (0)» pone 0; Jose lo pidió el 29-10-2026 al probarlo: antes tocar la fila fijaba un número exacto) y borrador `pedido.recepcion` que se retoma con PIN. Al cerrar: faltas, sobras y sin contar (= **no recibidos**), campo «Incidencias para CISA» (los cartones **golpeados no se cuentan**: falta + incidencia) y «Confirmar entrada (N uds)» → **un movimiento `entrada`** motivo «Llegada CISA» con lo **contado** (nunca lo esperado) y `extra.pedido/esperado/diferencias`; el pedido se quita **en la misma escritura** (si la app muere justo después no puede duplicarse la entrada) y sale el resumen con 📤 Compartir (con las Incidencias también cuando llegó todo). Anular esa entrada quita sus descuadres `pedido`. Las diferencias salen en **Descuadres** con tipo **`pedido`** (vale `FT <factura>`) y el detalle del movimiento enseña «Llegada CISA · pedido FT … · R de E» y la línea «Diferencias:». Lo que CISA reponga otro día es una «Entrada al almacén» normal. Pantalla en `js/tabaco-pedido.js`; núcleo `parseFilasPedido`, `refPedidoDeNombre`, `etiquetaPedido`, `diferenciasPedido`, `resumenRecepcion` en `js/tabaco-core.js`; lectura de Excel compartida `elegirYLeerExcel(parse, tieneDatos)` en `js/tabaco-historico.js` (la usan el inventario y el pedido). Spec `docs/superpowers/specs/2026-10-28-tabaco-recepcion-pedido-design.md`. Canal automático desde el servidor de la oficina: fase posterior.
- Pruebas: `node --test tests/tabaco-core.test.mjs` (23) y las pruebas de pantalla por CDP de `docs/superpowers/tests/`: `humo_tabaco.mjs` (230 comprobaciones, con el Excel real de Jose, las dos ventanas y la manipulación del registro) y `humo_pedido.mjs` (36: carga del COMPRA, conteo ciego con pitido, borrador con PIN, cierre con faltas/sobras/incidencias, entrada y descuadres `pedido`).

## Terminales y candado de tienda (2026-10-07)

- **`js/terminales.js`** (puro, con tests): lista ÚNICA `TERMINALS = ['D','MSC','E','TF']` + `TERM_COLORS` + `defaultTerminal(tienda, guardada)`
  (TF por defecto en una PDA de Tenerife, D en Barcelona). La usan Pedidos (`itp`), el export de pedidos, Albaranes (`itr`), Resumen y, desde el
  24-12-2026, el módulo Tabaco (`chipsTerminales()` y `terminalInicialTabaco()`, en el mismo fichero).
- **Candado de «Cambiar tienda»** (Resumen → Tienda → Cambiar): `openCambiarTienda` pasa antes por `candadoSupervisor()` en `js/tienda.js`. Vale el
  PIN de administrador del módulo Tabaco si la PDA lo tiene; si no, un **PIN de supervisor propio de la PDA** (`localStorage.ic_pinsup` = `{salt, hash}`,
  PBKDF2 de `tabaco-core`) que se crea la primera vez que alguien pulsa Cambiar (se pide dos veces). 5 fallos seguidos → 30 s de espera. Puros en
  `tienda-core.js`: `creaPinSupervisor`, `compruebaPinSupervisor`, `PIN_SUP_KEY`. La pregunta inicial «¿De qué tienda es esta PDA?» NO pide PIN.

### 2026-11-18 — Pedido ÚNICO de Tenerife: un Excel para el proveedor elegido (Jose: «en Tenerife un pedido lo sirve un solo proveedor») — PUBLICADO el 18-11-2026 con el «sí» de Jose (push a main + sync --force con equivs.json y cost_tf)

- **Problema:** en la PDA de Tenerife el Excel se repartía por `family` (= proveedor de Barcelona) y la encargada acababa con 5 archivos para un
  pedido que allí sirve UN proveedor (V&B, Alfran, AHEMBO…). Barcelona sigue EXACTAMENTE igual (un Excel por familia).
- **Cómo funciona (solo si `getTienda() === 'tf'`):** en Pedidos, bajo las terminales, barra «Proveedor del pedido» (`<select>` con los proveedores de
  Tenerife + «✏️ Otro proveedor…» que pide el nombre; se recuerda en localStorage **`ipv`**). «⬇ Exportar pedido» abre la hoja **«Excel del pedido»**
  (`openExportSheetTF` en `pedidos-export.js`): terminal, el mismo selector, «N refs · M uds · K de N con código del proveedor» y el botón
  «⬇ Excel del pedido» (apagado sin proveedor). Al exportar: UN Excel `pedido_<PROVEEDOR>_TermTF_<usuario>_<fecha>.xlsx`, entrada en el historial
  con `proveedor` = el elegido y **`modo: 'tf'`** (las líneas llevan `codProv`), y el pedido queda a cero. En el historial, «Volver a descargar» saca el
  mismo Excel de Tenerife y «Repetir» vuelve a poner ese proveedor en el selector.
- **Excel de Tenerife** (`filasExcelTF`): `Usuario · Terminal · Código Proxium · Nombre · EAN · Proveedor del pedido · Código del proveedor · Familia (Barcelona)
  · Cantidad pedida · Coste` (coste = `cost_tf` si lo hay, si no `cost`). **Código del proveedor** (`codigoProveedor`): la equivalencia de ese proveedor
  en `equivs.json`; si no, la ref propia del artículo cuando su familia ES ese proveedor; si no, vacío (Jose lo ve y lo resuelve).
- **Datos nuevos del sync:** `equivs.json` = `{ equivs: {ref: {CLAVE_PROVEEDOR: 'código'}}, alias: {…} }` (de las equivalencias del Matcher; varios códigos
  del mismo proveedor → «1 / 2»; sin lápidas ni huérfanas) y el campo **`cost_tf`** en cada producto (posición 14 del Matcher; `null` = sin coste TF).
  Se cargan en `app.js` con `loadEquivs()` (`js/equivs.js`, igual que `loadEansExtra`); `sw.js` los sirve red-primero como `eans-extra.json`.
- **Módulos nuevos:** `js/proveedores-tf.js` (puro: `normProv`/`claveProv`/`mismaClave` calcados de `normProv`/`eqProv` del Matcher, `ALIAS_DEFECTO`,
  `PROVEEDORES_TF` = los de la lista de Proxium que sirven a Tenerife, habituales delante) y `js/equivs.js`. En `pedidos-core.js`: `codigoProveedor`,
  `pedidoUnico`, `filasExcelTF`. CSS `.ph-provbar` en components.css.
- **Pruebas:** `node --test tests/*.test.mjs` 48 (+4 pedidos-core, +4 proveedores-tf) · navegador: scratchpad de Claude `ahembo/scripts/humo_tf.mjs`
  (sirve el repo en 127.0.0.1:8767, Chrome sin ventana por CDP con la BD real y XLSX falso; 26 checks: selector, hoja, Excel con 4022/4026 y celda
  vacía para Mentos, pedido a cero, historial con modo tf, volver a descargar, repetir con su proveedor, y Barcelona intacta).
- **Trampas:** `pedidos.js`, `pedidos-export.js`, `app.js` y `sw.js` son CRLF. En las pruebas de navegador hay que esperar a que `init()` termine
  (la Lista pintada) antes de cambiar de pestaña: `switchTab('lista')` del final del arranque pisa lo que se haya pulsado antes.

### 2026-12-14 — Cada export pregunta quién, de qué terminal y qué es (Jose: «nadie se acuerda de cambiar el nombre ni de mirar la terminal»)
- **Problema:** `itr` se preguntaba una sola vez y quedaba fijo; `ic_user` igual. Una devolución de la D salió como MSC. La comparativa leía `itc`, clave que nadie escribía, y salía sin terminal.
- **Ahora:** `pedirDatosExport()` (`js/export-datos.js`, hoja) + `js/export-core.js` (puro, `tests/export-core.test.mjs`). Se abre en CADA export y empieza vacía: nombre (o uno de los 6 últimos, clave `ic_users`), terminal y, en «Exportar inventario», tipo inventario/devolución/traspaso (traspaso pide destino). El botón dice lo que falta o lo que va a salir. Un código pistoleado no vale como nombre. Aviso naranja si hay líneas contadas otro día.
- **Excel:** `conteos_…` (inventario, igual que siempre), `devolucion_<term>_…`, `traspaso_<term>_a_<term>_…`. Columnas nuevas SIEMPRE al final: `Tipo` (conteos), `Terminal` (modificaciones), `Usuario` y `Terminal` (comparativa). La hoja sigue llamándose `conteos`.
- **Pedidos** (Barcelona y Tenerife): misma pregunta antes de la hoja de exportar; los chips de terminal de esa hoja pasan a «👤 quién · Terminal · Cambiar».
- Exportar no borra el conteo. `ensureTerminal` de Resumen se ha quitado.
- **Pruebas:** `node --test tests/*.mjs` 55 · navegador: scratchpad de Claude `expt/scripts/humo_export.mjs`, 32 checks.

### 2026-12-18 — 📦 Recepción → correo a logística (nivel 1) — PUBLICADO el 18-12-2026 con el «sí» de Jose (merge cc32141 a main, SW cpb-v123)
- **Por qué:** Jose creó logisticacomportbcn@gmail.com para que cada albarán o movimiento quede por escrito con el asunto «TIENDA · TIPO · DOCUMENTO · PROVEEDOR · OK/INCIDENCIA» (escrito a las tiendas en Downloads\Inventarios_Terminales_2026\INSTRUCCIONES_CORREO_LOGISTICA_TIENDAS.txt). La auditoría de faltas de la TE (17-12-2026) mostró que lo que no se apunta acaba como falta, y que los códigos de barras nuevos sin alta acaban cobrados con «1 VARIOS».
- **Dónde:** Albaranes → botón «📦 Recepción → correo a logística» (o «Seguir la recepción a medias»). Hoja de datos (tienda TE/TD/MSC/TF, tipo ENTRADA/DEVOLUCION/TRASPASO/PROBADOR/ROTURA/RECUENTO/OTRO, nº de documento o «Sin papel» = fecha, proveedor o destino, quién, bultos según papel/recibidos) → se cuenta con la pistola o la cámara (cada lectura suma 1) → **código sin alta o sin precio en esa tienda = pitido de error + aviso grande «no lo pongas en la estantería»** (solo la 1ª vez por código) y la línea queda como incidencia → líneas a mano (lo que pone el albarán y no ha llegado), «Pone el albarán» y «Qué pasa» por línea, notas, fotos (reducidas a 1600 px, solo en memoria) → «Enviar»: Web Share con fotos + CSV (asunto como título; la dirección se copia al portapapeles) o `mailto:` con destinatario, asunto y cuerpo (sin adjuntos) → «¿Se ha enviado?» Sí = se borra el borrador y queda el asunto en «últimas enviadas».
- **La pantalla de contar no tiene casillas de texto** (la pistola escribe donde esté el foco): todo lo que se escribe va en hojas, que pausan el lector.
- **Ficheros:** `js/recepcion-core.js` (puro: `nuevaRecepcion`, `problemaDe` con `precioMostrado`, `sumaLectura` (mismo EAN con o sin ceros = misma línea), `fijaLinea`, `quitaLinea`, `lineaManual`, `queLePasa`, `hayIncidencia` (líneas, bultos distintos o marcada a mano), `faltaDatoRec`, `asunto`, `cuerpo` (plantilla del escrito; «LO CONTADO» solo lo que ha llegado), `mailtoUrl` (recorta LO CONTADO por encima de 6.000 caracteres, nunca las incidencias), `csvRecepcion` (`;`, con BOM al adjuntar), `nombreCsv`), `js/recepcion.js` (pantalla), botón en `js/albaranes.js` (y `cerrarRecepcion()` en su `unmount`), estilos `.rc-*`, los dos módulos en el PRECACHE de `sw.js`. localStorage: `irec` (borrador sin fotos), `irec_hist` (últimas 30 enviadas), reutiliza `ic_users`.
- **Tras la revisión (mismo día):** el mismo EAN escrito a mano y leído con la pistola es UNA línea (`claveDe`: EAN sin ceros; un código sin dígitos va tal cual); el precio se mira en la tienda ELEGIDA (`tiendaPrecio`: TF = `pvp_tf`) y `recalculaProblemas` lo rehace al cambiar la tienda; la cámara no cuenta el mismo código dos veces en 1,5 s y se reanuda a los 1,2 s; con el aviso abierto la pistola sigue contando (`resumeScanner`) y la siguiente lectura lo cierra; las fotos solo se borran al enviar o al borrar la recepción (no al cambiar de pestaña); `mount()` de Albaranes llama a `cerrarRecepcion()` («Actualizar base de datos» vuelve a montar sin desmontar); pantalla «Abriendo la recepción…» mientras carga; nombres de foto que no se repiten; botón «📋 Copiar el asunto» por si Gmail no lo coge al compartir.
- **Pruebas:** `node --test tests/*.mjs` 79 (+24 `tests/recepcion-core.test.mjs`) · navegador: scratchpad de Claude `recep/scripts/humo_recepcion.mjs` (BD real, pistola simulada por teclado, Web Share simulado; 30 checks).
- **Ficha de cantidad (18-12-2026, Jose al probarlo: «debería funcionar igual que en los Conteos»):** cada lectura (pistola o cámara) abre la ficha del artículo con «¿Cuántas han llegado?», botones **×1 ×6 ×12 ×24** (perfumes de 1 en 1, licores en cajas de 6/12/24) y teclado numérico; «Ya contadas: N · pone el albarán: M» si ya estaba; cancelar no apunta nada. Si el código no está dado de alta o sale sin precio, la misma ficha lleva el aviso rojo arriba (después se toca la línea para el nombre y se hace la foto). Núcleo: `sumaLectura(…, n)` y `lineaDe(rec, ean)`. Pruebas 81 + navegador 34.
- **Foto del albarán estilo CamScanner (18-12-2026, Jose):** botón «📄 Albarán» en Recepción: hace la foto (reducida a 2400 px) y abre el editor de esquinas YA detectadas; «Aplicar» la endereza a A4, «Cancelar» la deja tal cual. Tocar cualquier miniatura → «✂️ Ajustar esquinas» o «Quitar». En los adjuntos el albarán va el primero (`albaran_N.jpg`). El editor salió de `albaranes.js` a **`js/recorte.js`** (`openCropEditor(src, onDone, { auto, onCancel })`, Albaranes lo usa igual que antes) y la auto-detección mejoró con **`js/recorte-core.js`** (`esquinasPapel`: umbral de Otsu → mayor zona clara conectada → 4 puntos extremos, así sigue la inclinación del folio; si no hay papel claro (<12 % o >97 % de la foto) vuelve al método antiguo de proyecciones). Pruebas 84 (+3 `tests/recorte-core.test.mjs`) + navegador 38. Prueba real de Jose 18-12 12:38: Gmail SÍ coge el asunto al compartir.
- **Foto del artículo nuevo (18-12-2026, PUBLICADA SW v126, pedido de la encargada vía Jose: 6-7 palés y no pueden teclear cada nuevo):** código sin alta → la ficha de cantidad trae «📸 Han llegado N · hacer foto» (confirma y abre la cámara en un toque) y «… sin foto»; la 2.ª caja del mismo ya no pide foto. La foto va ligada a la LÍNEA y se llama `nuevo_<EAN>.jpg` (`_2`…; sin código `articulo_<clave>.jpg`, `nombreFotoLinea` en el núcleo), a 1024 px. «＋ A mano» tiene «📸 Guardar y hacer foto»: se puede guardar sin código ni nombre (nota «Sin código legible: ver foto» = incidencia). La línea muestra 📸; su hoja enseña sus fotos y «Hacer otra foto»; quitar la línea quita sus fotos. Correo: INCIDENCIAS añade «| foto: nuevo_….jpg»; el CSV gana la columna «Foto»; adjuntos = albarán, fotos de artículos, resto, CSV. Diseño en docs/superpowers/specs/2026-12-18-recepcion-foto-articulo-nuevo-design.md (local). Pruebas: 86 node + 44 de navegador.
- **Comparar con el pedido (18-12-2026, PUBLICADA SW v132 con el OK de Jose; souvenirs = lo que más líos da):** botón «🛒 Pedido» → pedidos del historial de esa PDA (`ioh`) o «📂 Abrir el Excel del pedido» (formatos BCN y TF, SheetJS por CDN: la 1.ª vez necesita internet). Núcleo nuevo `js/recepcion-pedido-core.js` (`leePedidoFilas`, `pedidoDeHistorial`, `cargaPedido`, `quitaPedido`, `lineaPorProductos`, `asociaCodigo`, `pendientesElegibles`, `progresoPedido`). Lo pedido va en `esperado` (flag `delPedido`) y está BLOQUEADO (Jose): no se cambia ni se borra por ningún camino (`fijaLinea`/`lineaManual` lo respetan). Lo que no casa = `noPedido` («⛔ NO PEDIDO — apártalo para devolver», pitido de error). Casar: EAN o `codigos`, si no por la ref de cualquier producto con ese código; genéricos (imanes, chanclas, llaveros… agrupados en un artículo de Proxium) → «Es de una línea del pedido…» con buscador: el código va a `codigos`, NUNCA a `ean` (la línea sigue siendo su ref y su aviso manda). Al cargar, lo ya leído del mismo artículo (EANs extra) se junta en una línea (`fusion` → la pantalla mueve sus fotos); `esperadoAlbaran` guarda lo que ponía el albarán y vuelve al quitar el pedido; un pendiente con nota o foto no se borra al quitar. Pantalla: cabecera azul «Llevas X de Y artículos», filas verde/ámbar/rojo, bloque «Pendientes del pedido». Correo: línea «Pedido: …» y bloques FALTA / SOBRA / NO PEDIDO / OTRAS; CSV con cabecera «Pedido» y columna «Estado». Diseño y plan en docs/superpowers (local). Pruebas: 111 node + 60 de navegador (humo con historial simulado); revisión independiente: 3 importantes + 4 menores, todas arregladas.
- **Fotos guardadas en la PDA hasta enviar (18-12-2026, PUBLICADO SW v135, Jose):** las fotos de la Recepción ya no se pierden si se cierra la app o se apaga la PDA: se guardan en IndexedDB con `setMeta('irec-fotos', [{nombre, blob, albaran, linea, ajustada}])` (store `meta`, sin subir `DB_VERSION`) en cada foto nueva, ajuste, quitar foto, quitar línea o fusión al cargar pedido (`guardaFotos`, escrituras en cola). `abrirRecepcion` las recupera si hay recepción a medias (toast «📸 N foto(s) recuperada(s)», `_fotoN` se rehace por los nombres) y las borra si no la hay; `olvidaFotos` (enviar o borrar) las borra. Si IndexedDB falla: aviso ámbar «no cierres la app hasta enviar». Navegador: 66 comprobaciones (check 32: recargar con 2 y con 4 fotos, albarán marcado, borradas al enviar). La guía PDF de las tiendas se rehízo: «Lo contado y las fotos siguen ahí» y captura de Albaranes sin el «+».
- **Adiós al módulo antiguo de Albaranes (18-12-2026, PUBLICADO, Jose: «para no confundir a los chicos»):** la pestaña Albaranes ya solo tiene el botón de Recepción y las últimas enviadas; se quitaron el «+» (`#fab-alb`) y los contadores Conformes/Incidencias/Pendientes. Los albaranes antiguos guardados en la PDA no se borran: quedan plegados en «Albaranes antiguos de esta PDA · N (solo consulta)» y se pueden abrir como antes (`renderForm`). OJO: `automatizacion-cpb/flujos/02-albaran-circuito.js` usaba `#fab-alb` y ya no sirve.
- **Pendiente:** probar en una PDA real que Gmail recoge el asunto al compartir. Nivel 2 (la PDA sabe lo que debería llegar: packing de BSB, albaranes de FacturaScan) necesita el túnel al servidor.

### 2026-12-24 — 🚬 Tenerife (TF) en el control de tabaco — PUBLICADO el 24-12-2026 con el OK de Jose (SW cpb-v136)
- **Por qué:** Tenerife también tiene almacén de tabaco y el módulo solo ofrecía D, MSC y E (tenía su propia lista en `tabaco.js` y otra en `tabaco-historico.js`).
- **Ahora:** las dos pantallas (crear el control y ⚙ Ajustes) usan la lista única de `js/terminales.js` con `chipsTerminales(activa)`: D/MSC/E se pintan como siempre y TF con el verde de Pedidos (`TERM_COLORS.TF`). Al crear el control viene marcada TF si la PDA es de Tenerife (`ic_tienda`); en las demás, la E de siempre.
- **El almacén es del MÓVIL, no de la terminal:** el stock sale de todos los movimientos de `itab`. Cambiar la terminal en Ajustes solo etiqueta los movimientos nuevos. Para Tenerife hay que crear el control en un móvil sin control de tabaco: empieza vacío y su stock sale de un primer inventario.
- **Aviso al cambiar de terminal** (`avisoCambioTerminal(estado, nueva)` en `tabaco-core.js`): si el móvil ya tiene movimientos, pregunta antes (no bloquea) y nombra la terminal de los movimientos guardados, no la del ajuste. No se tocan movimientos, huella, PIN ni numeración de vales.
- **Pruebas:** `node --test tests/*.test.mjs` 119 · navegador, `docs/superpowers/tests/` (solo en local): `humo_tabaco_tf.mjs` (60: recorrido entero con TF en un perfil limpio, el aviso, y la Terminal E comparada pantalla a pantalla con la versión publicada), `humo_tabaco.mjs` 230, `humo_pedido.mjs` 36, `humo_tienda.mjs` 16. Con `CPB_ROOT` se apunta a otra carpeta.

### 2026-12-24 — 🚬 «Llegada Cebelander»: en la entrada de Tenerife y en «Recibir pedido» — EN LA RAMA `tabaco-cebelander`, SIN PUBLICAR (falta el OK de Jose)
- **Por qué:** en Tenerife el tabaco llega de dos proveedores: Casemates Iberia (que es CISA, le vale «Llegada CISA») y Cebelander S.L.
- **Ahora:** los motivos salen de `motivosEntrada(terminal)` (`tabaco-core.js`): en un control TF se añade «Llegada Cebelander»; en D, MSC y E, los tres de siempre. La fila de motivos salta de línea si no cabe.
- **«📦 Recibir pedido»** ya no apunta siempre «Llegada CISA»: `motivoDePedido(pedido)` lo saca del nombre del Excel (CISA o CASEMATES → «Llegada CISA»; CEBELANDER → «Llegada Cebelander»). Si no lo dice, o nombra a los dos, la hoja «Cerrar recepción» pregunta «¿De quién es el pedido?» con `motivosPedido(terminal)`, sin nada marcado, y no registra hasta elegir.
- **Ojo:** TransferScan no conoce a Cebelander y nombra su Excel `COMPRA_ARC_…`: ahí la app preguntará, salvo que se le ponga «Cebelander» en el nombre.
- El rótulo de las incidencias nombra al proveedor del pedido. No cambian el conteo, las diferencias ni el stock.
- **Pruebas:** 124 unitarias, `humo_pedido.mjs` 44 (parte D; el cierre de un pedido de CISA, idéntico), `humo_tabaco_tf.mjs` 62 y `humo_tabaco.mjs` 230.
