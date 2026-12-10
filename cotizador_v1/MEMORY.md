# MEMORY.md — Lo que todo agente debe saber

Memoria compartida del proyecto. Leer siempre al empezar. **Agregar aquí** cada decisión nueva (con fecha) y mover los pendientes a "Decisiones" cuando se resuelvan.

## Contexto esencial

- Proyecto: **Cotizador v1** de **Grupo Cave**. Primera versión.
- Qué hace: app web para generar **cotizaciones en PDF** a partir de datos del cliente y productos con precios.
- **Multi-empresa**: el grupo tiene varias empresas que cotizan. Lo **primero** que hace el usuario es escoger la empresa emisora; esa elección define logo, datos, lista de precios, numeración y condiciones del PDF.
- Se usa principalmente **desde el celular**, instalada como ícono en la pantalla de inicio (**PWA**).
- País: **Ecuador** → identificación con **cédula (10 dígitos) o RUC (13 dígitos)**, moneda **USD**, IVA aplicable.
- Idioma de la app y del PDF: **español**.

## Decisiones tomadas

| Fecha | Decisión |
|---|---|
| 2026-12-07 | Stack: Vite + React 19 + TypeScript, gestor **pnpm**. |
| 2026-12-07 | La app es una **PWA** instalable (`vite-plugin-pwa`), con funcionamiento sin conexión. |
| 2026-12-07 | El PDF se genera **en el navegador** (sin servidor). |
| 2026-12-07 | v1 **sin backend**: clientes, historial y numeración se guardan en el dispositivo (IndexedDB/localStorage). |
| 2026-12-07 | Empresas y listas de precios viven en archivos de configuración (`src/config/`), no en componentes. |
| 2026-12-07 | Montos se manejan en **centavos (enteros)**; el IVA es configurable. |
| 2026-12-07 | Una sola plantilla de PDF parametrizada por empresa. |
| 2026-12-07 | Las empresas emisoras son **dos: DuoPrint (`duoprint`, prefijo `DP`) y TechLed (`techled`, prefijo `TL`)**. |
| 2026-12-07 | Pantalla de selección: tarjetas con borde negro redondeado (boceto del usuario). **El logo va a la izquierda del nombre** (pedido del usuario), con la descripción corta debajo del nombre. *(2026-12-10: los logos reales ya traen el nombre, así que la tarjeta muestra el logo y la descripción debajo, sin repetir el nombre.)* En celular las tarjetas van una debajo de otra; desde 640px, lado a lado. Sin logo, se muestra un recuadro punteado con las iniciales. |
| 2026-12-07 | La última empresa usada se guarda en `localStorage` (`cotizador.ultimaEmpresa`) y se marca en la tarjeta; no se salta la selección. |
| 2026-12-07 | Pantalla de cotización = **3 cards**: (1) cliente: nombre, RUC/cédula, dirección; (2) productos con su precio; (3) previsualización + botón "Generar cotización". La previsualización usa los datos de la empresa escogida. |
| 2026-12-07 | **Clientes especiales: NO se ingresa % de descuento.** Se ingresa el **valor TOTAL a cobrar, sin IVA** (`Cotizacion.precioEspecialCentavos`), en un único input en el resumen del card 2, junto al precio normal. **No hay precio especial por producto** (decisión del usuario: el precio especial es sobre el producto final). Descuento = precio normal − precio especial; no se permite un precio especial mayor al normal. |
| 2026-12-07 | Totales de la cotización: **Subtotal → Descuento → IVA 15 % → Total**. El descuento va antes del IVA (el IVA se calcula sobre el subtotal con descuento). Si hubiera productos sin IVA, el descuento se reparte en proporción entre la base con IVA y la base 0 %. ~~La fila Descuento se muestra siempre ($0,00 si no hay).~~ Desde el 2026-12-10 la fila Descuento solo aparece si hay descuento (como en el sistema del grupo). |
| 2026-12-07 | Card 2: los productos se agregan con un **input buscador** que al enfocarse despliega la lista completa y filtra al escribir (`BuscadorProductos.tsx`, patrón ARIA combobox). Solo se pueden elegir productos de la lista de precios; si no hay coincidencias se muestra "No se encontró…". Los agregados se muestran en el orden en que se eligieron. |
| 2026-12-07 | Cambiar de empresa reinicia el formulario (cada empresa tiene productos distintos). |
| 2026-12-07 | RUC de sociedades: no se exige el dígito verificador módulo 11 (el SRI emite RUC que no lo cumplen); sí se exige para cédula y RUC de persona natural. |
| 2026-12-07 | Pruebas con **Vitest** (`pnpm test`), junto al código (`*.test.ts`). |
| 2026-12-07 | **PDF con `jsPDF` + `jspdf-autotable`**, generado en el navegador y cargado bajo demanda (`import()` en `VistaCotizacionGenerada`). El PDF se prepara apenas se muestra la vista final, para que los botones respondan al instante (los celulares exigen que "Compartir" ocurra justo después del toque). |
| 2026-12-07 | Al pulsar **Generar cotización** solo queda la previsualización (con número) y los botones **Enviar por WhatsApp**, **Descargar PDF**, **Enviar por correo**, más **Editar** y **Nueva cotización**. El número se asigna al generar y se conserva si se edita y se vuelve a generar. |
| 2026-12-07 | WhatsApp y correo **no permiten adjuntar archivos desde una web** (wa.me / mailto). Por eso: en celular (pantalla táctil + Web Share API con archivos) se abre el menú **Compartir** del sistema con el PDF adjunto y la persona elige WhatsApp o su correo; en computadora se **descarga el PDF** y se abre WhatsApp Web / el programa de correo con el mensaje listo para adjuntarlo. Como no pedimos teléfono ni correo del cliente, se elige el contacto en WhatsApp / se escribe el destinatario en el correo. |
| 2026-12-07 | **Estilos separados del código** (pedido del usuario): todos los CSS están en `src/styles/` agrupados (`base/`, `componentes/`, `empresa/`, `cotizacion/`, `items/`) y se cargan solo desde `src/styles/main.css`. Ningún componente importa CSS ni hay `.css` junto a los `.tsx`. |
| 2026-12-08 | **Bot de cotizaciones por WhatsApp vía Chatwoot** (ver [PLAN_CHATWOOT.md](PLAN_CHATWOOT.md)): existe un backend en `servidor/` (Node 24 + `tsx`, `node:http`, SQLite con `node:sqlite`). Excepción aprobada: los datos del cliente que llegan por WhatsApp se procesan en ese servidor. El servidor reutiliza `src/domain`, `src/config` y la plantilla de `src/features/pdf` (no duplicar precios ni plantilla). |
| 2026-12-08 | El bot habla **solo con la API de Chatwoot** (no directo con Meta); las claves de WhatsApp las usa la bandeja de Chatwoot. Variables en `servidor/.env` (ver `servidor/.env.example`). |
| 2026-12-08 | El bot funciona **sin IA** (decisión del usuario): busca productos por palabras/código en la lista de precios y pregunta paso a paso (productos → LISTO → nombre → cédula/RUC → dirección → resumen → SÍ). Nunca inventa productos ni precios. |
| 2026-12-08 | Empresa emisora en el bot: se **deduce de los productos**; si hay duda, pregunta con opciones. Una cotización = una empresa. El bot **no aplica precio especial**. Numeración del servidor: `DP-W-000001` (consecutivo compartido en SQLite, distinto del de la app). |
| 2026-12-08 | Se usa **Chatwoot Cloud** (cuenta 201551), bandeja **Raume WhatsApp** (+593 98 573 6875, configuración manual porque el número ya estaba en la API). Su formulario de bot no da secreto de firma: el webhook del bot se protege con `CLAVE_RUTA_WEBHOOK` en la URL (`/webhooks/chatwoot/<clave>`). En Meta, el "WhatsApp Business Account ID" que pide Chatwoot es el **identificador de la cuenta de mensajes**. |
| 2026-12-08 | `generarPdf.ts` recibe un `cargarLogo` inyectable (navegador: fetch; servidor: lee `public/`) y tiene `generarPdfBytes()`. La cotización final se arma con `armarCotizacion()` (`src/domain/cotizacion.ts`) en app y servidor. |
| 2026-12-08 | **Chatwoot Cloud bloquea la API** en la cuenta 201551 sin plan activo (`403 API access is not enabled for this account`): el Agent Bot recibe los mensajes pero no puede responder. El bot quedó **desconectado** de la bandeja Raume WhatsApp. |
| 2026-12-08 | **Canal directo con la WhatsApp Cloud API de Meta** (decisión del usuario), además de Chatwoot: `servidor/whatsapp.ts`, webhook `GET/POST /webhooks/whatsapp` (firma `X-Hub-Signature-256` con el secreto de la app). La conversación es el número de WhatsApp del cliente; en los registros solo se muestran sus últimos 4 dígitos. Sin Chatwoot no hay bandeja de asesores: `ASESOR` solo queda en el registro del servidor. Cada canal se activa con sus variables (`WHATSAPP_TOKEN` / `CHATWOOT_URL`). |
| 2026-12-08 | Meta: negocio **RAUME**, app **PRUEBA AUTOMATICA**, número real Raume +593 98 573 6875 (su webhook a nivel de app va a Chatwoot: **no cambiarlo**). Las pruebas usan el **número de prueba de Meta** (+1 555 158 4194) con un webhook propio por número (`pnpm bot:conectar-meta <url>`), y solo responde a los teléfonos en su lista de destinatarios permitidos. |

| 2026-12-10 | **Diseño del PDF = el de las cotizaciones del sistema del grupo** (capturas del usuario), el mismo en la app web y en el bot (una sola plantilla, `generarPdf.ts`; textos compartidos en `src/domain/hoja.ts`). Colores de marca: Duocell `#e20606`, DuoPrint `#d40000`, Positronics `#23221e`, TechLed `#0122d3`. Logos **sin fondo** en `public/logos/<id>.png` (los envió el usuario). Validez **30 días** (en el sistema: emisión 10/12/2026 → válida hasta 09/01/2027). |
| 2026-12-10 | **Asesor/ejecutivo en el PDF**: su correo va en el encabezado (debajo del teléfono de la empresa) y su nombre, correo y teléfono en el pie, con la dirección y la web de la empresa. Sin teléfono del asesor se usa el de la empresa. App web: card 3 "Asesor y forma de pago" (nombre y correo obligatorios), guardado en `localStorage` (`cotizador.asesor`). Bot: lo agrega solo, desde `EJECUTIVO_NOMBRE/CORREO/TELEFONO` de `servidor/.env` (no se escribe en el código). |
| 2026-12-10 | **Forma de pago**: por defecto "Contado" (`src/config/condiciones.ts`). La app permite cambiarla; el bot siempre usa la de por defecto. |
| 2026-12-10 | **Correo del cliente**: opcional en la app (se valida si se escribe). El bot lo pregunta después de la dirección; *NO* lo salta. |
| 2026-12-10 | Tabla del PDF con columna **Desc.** como en el sistema; en v1 siempre va "-" porque el descuento es sobre el total (fila Descuento). En celulares de menos de 420 px la previsualización oculta esa columna para que quepa. |
| 2026-12-10 | Fechas y hora del PDF siempre en hora de Ecuador (`America/Guayaquil`), formato `dd/mm/aaaa`, aunque el bot corra en un servidor con otra zona. |

## Pendientes por confirmar con el negocio

- [ ] Datos de las empresas: ya están razón social, RUC, dirección, teléfono, web, logo y color (2026-12-10). Faltan la descripción corta de Duocell y Positronics, el teléfono de Positronics y si hay un correo general por empresa (hoy en el PDF va el del asesor). Las descripciones de DuoPrint y TechLed son supuestas.
- [ ] Lista de precios real de cada empresa (hoy hay 5 productos de ejemplo por empresa en `src/config/precios/`). ¿Precios incluyen o no IVA? (hoy se asume que NO).
- [ ] Porcentaje de IVA (hoy 15 % en `src/config/impuestos.ts`) y si hay productos con tarifa 0%.
- [ ] Confirmar que el precio especial se escribe **sin IVA** (hoy así). Si los vendedores piensan en el valor final con IVA, habría que cambiarlo.
- [ ] Texto de condiciones (tiempo de entrega, etc.) por empresa. Validez: 30 días (igual al sistema); forma de pago: "Contado" por defecto.
- [ ] ¿Se necesita cotizar productos que no están en la lista de precios (escritos a mano)?
- [ ] ¿Hay un precio especial mínimo (tope de descuento)?
- [ ] Formato de numeración (prefijo por empresa, ¿consecutivo por dispositivo es aceptable en v1?).
- [ ] Campos obligatorios del cliente además de nombre, identificación y dirección.
- [ ] Numeración: el sistema del grupo usa `DCL-0001`, `DUO-0088`, `POSI-0001`, `TEC-0100`. La app y el bot siguen con `DC/DP/PS/TL-000001` (y `-W-` en el bot) para no repetir números del sistema. ¿Se unifica?
- [ ] Bot: ¿un solo asesor para todas las cotizaciones (`EJECUTIVO_*`) o uno distinto por empresa / por número de WhatsApp?
- [ ] ¿Pedir teléfono y correo del cliente para abrir WhatsApp/correo directo a su contacto?
- [ ] Dónde se va a publicar (dominio / hosting).
- [ ] Bot WhatsApp: ¿quién atiende cuando el cliente pide `ASESOR` sin Chatwoot? ¿Se activa un plan de Chatwoot o se queda con Meta directo?
- [ ] Bot WhatsApp: confirmar numeración `DP-W-…`, que el bot no aplique precio especial, y dónde se aloja (VPS de Chatwoot + subdominio).

## Limitaciones conocidas de la v1

- Al no haber backend, la **numeración y el historial son por dispositivo**: dos vendedores pueden generar el mismo número. Aceptable en v1; resolver en v2 con un servidor.
- Si el usuario borra los datos del navegador, pierde su historial.
- Cambiar precios requiere una nueva publicación de la app.

## Notas para agentes

- La plantilla de Vite ya se limpió (Fase 0). Por ahora `App.tsx` maneja el flujo con estado simple (sin router); al elegir empresa muestra `PantallaCotizacion` (3 cards). Al generar, `PantallaCotizacion` muestra `VistaCotizacionGenerada` (previsualización + botones). La hoja de la cotización es un solo componente, `HojaCotizacion`, usado en la previsualización y en la vista final; el PDF replica ese diseño en `features/pdf/generarPdf.ts`.
- En `pnpm dev`, la primera vez que se genera un PDF Vite puede recargar la página para optimizar `jspdf` (solo en desarrollo).
- Hay un servidor de desarrollo que el usuario suele tener abierto en `http://localhost:5173`; `.claude/launch.json` se conecta a él.
- No usar datos reales de clientes en pruebas, fixtures ni commits.
- Al terminar una tarea: marcarla en [PLAN.md](PLAN.md) y anotar aquí cualquier decisión nueva.
