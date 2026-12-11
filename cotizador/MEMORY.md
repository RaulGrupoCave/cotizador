# MEMORY.md — Lo que todo agente debe saber

Memoria compartida del proyecto. Leer siempre al empezar. **Agregar aquí** cada decisión nueva (con fecha) y mover los pendientes a "Decisiones" cuando se resuelvan.

> **Dónde está el código (2026-12-11):** todo está en `main`, en la carpeta `cotizador/`, que es un workspace de pnpm con tres partes: `web/` (página de cotización), `bot/` (bot de WhatsApp) y `nucleo/` (lo que comparten: empresas, listas de precios, cálculos, validaciones, plantilla del PDF y logos). Los comandos (`pnpm dev`, `pnpm test`, `pnpm servidor`…) se corren desde `cotizador/`.

## Contexto esencial

- Proyecto: **Cotizador v1** de **Grupo Cave**. Primera versión.
- Qué hace: app web para generar **cotizaciones en PDF** a partir de datos del cliente y productos con precios. Además hay un **bot de WhatsApp** que arma la misma cotización y manda el mismo PDF.
- **Multi-empresa**: el grupo tiene **4 empresas** que cotizan (Duocell, DuoPrint, Positronics, TechLed). Lo **primero** que hace el usuario es escoger la empresa emisora; esa elección define logo, datos, colores, lista de precios, numeración y condiciones del PDF.
- Se usa principalmente **desde el celular**, instalada como ícono en la pantalla de inicio (**PWA**).
- País: **Ecuador** → identificación con **cédula (10 dígitos) o RUC (13 dígitos)**, moneda **USD**, IVA 15 %.
- Idioma de la app, del bot y del PDF: **español**.
- El grupo ya tiene un sistema de cotizaciones en producción (automatix.com.ec, PHP, lo mantiene otra persona). **El PDF de este proyecto copia el diseño de ese sistema** (ver 2026-12-10).

## Decisiones tomadas

| Fecha | Decisión |
|---|---|
| 2026-12-07 | Stack: Vite + React 19 + TypeScript, gestor **pnpm**. |
| 2026-12-07 | ~~La app es una **PWA** instalable (`vite-plugin-pwa`), con funcionamiento sin conexión.~~ Pasa a la **v2** (ver 2026-12-11). |
| 2026-12-07 | El PDF de la app se genera **en el navegador** (sin servidor). |
| 2026-12-07 | La app web va **sin backend**: clientes, historial y numeración se guardan en el dispositivo (IndexedDB/localStorage). (El bot sí tiene servidor, ver 2026-12-08.) |
| 2026-12-07 | Empresas y listas de precios viven en archivos de configuración (`nucleo/src/config/`), no en componentes. |
| 2026-12-07 | Montos se manejan en **centavos (enteros)**; el IVA es configurable. |
| 2026-12-07 | Una sola plantilla de PDF parametrizada por empresa. |
| 2026-12-07 | ~~Las empresas emisoras son dos: DuoPrint y TechLed.~~ Reemplazado el 2026-12-10: son **cuatro** (ver abajo). |
| 2026-12-07 | Pantalla de selección: tarjetas con borde negro redondeado (boceto del usuario). **El logo va a la izquierda del nombre** (pedido del usuario), con la descripción corta debajo del nombre. *(2026-12-10: los logos reales ya traen el nombre, así que la tarjeta muestra el logo y la descripción debajo, sin repetir el nombre.)* En celular las tarjetas van una debajo de otra; desde 640px, lado a lado. Sin logo, se muestra un recuadro punteado con las iniciales. |
| 2026-12-07 | La última empresa usada se guarda en `localStorage` (`cotizador.ultimaEmpresa`) y se marca en la tarjeta; no se salta la selección. |
| 2026-12-07 | ~~Pantalla de cotización = 3 cards.~~ Desde el 2026-12-10 son **4 cards**: (1) cliente: nombre, RUC/cédula, dirección, correo (opcional); (2) productos con su precio; (3) asesor, forma de pago y descripción (opcional); (4) previsualización + botón "Generar cotización". La previsualización usa los datos de la empresa escogida. |
| 2026-12-07 | **Clientes especiales: NO se ingresa % de descuento.** Se ingresa el **valor TOTAL a cobrar, sin IVA** (`Cotizacion.precioEspecialCentavos`), en un único input en el resumen del card 2, junto al precio normal. **No hay precio especial por producto** (decisión del usuario: el precio especial es sobre el producto final). Descuento = precio normal − precio especial; no se permite un precio especial mayor al normal. |
| 2026-12-07 | Totales de la cotización: **Subtotal → Descuento → IVA 15 % → Total**. El descuento va antes del IVA (el IVA se calcula sobre el subtotal con descuento). Si hubiera productos sin IVA, el descuento se reparte en proporción entre la base con IVA y la base 0 %. ~~La fila Descuento se muestra siempre.~~ Desde el 2026-12-10 la fila Descuento **solo aparece si hay descuento** (como en el sistema del grupo). |
| 2026-12-07 | Card 2: los productos se agregan con un **input buscador** que al enfocarse despliega la lista completa y filtra al escribir (`BuscadorProductos.tsx`, patrón ARIA combobox). Solo se pueden elegir productos de la lista de precios; si no hay coincidencias se muestra "No se encontró…". Los agregados se muestran en el orden en que se eligieron. |
| 2026-12-07 | Cambiar de empresa reinicia el formulario (cada empresa tiene productos distintos). |
| 2026-12-07 | RUC de sociedades: no se exige el dígito verificador módulo 11 (el SRI emite RUC que no lo cumplen); sí se exige para cédula y RUC de persona natural. |
| 2026-12-07 | Pruebas con **Vitest** (`pnpm test`), junto al código (`*.test.ts`). |
| 2026-12-07 | **PDF con `jsPDF` + `jspdf-autotable`**, generado en el navegador y cargado bajo demanda (`import()` en `VistaCotizacionGenerada`). El PDF se prepara apenas se muestra la vista final, para que los botones respondan al instante (los celulares exigen que "Compartir" ocurra justo después del toque). |
| 2026-12-07 | Al pulsar **Generar cotización** solo queda la previsualización (con número) y los botones **Enviar por WhatsApp**, **Descargar PDF**, **Enviar por correo**, más **Editar** y **Nueva cotización**. El número se asigna al generar y se conserva si se edita y se vuelve a generar. |
| 2026-12-07 | WhatsApp y correo **no permiten adjuntar archivos desde una web** (wa.me / mailto). Por eso: en celular (pantalla táctil + Web Share API con archivos) se abre el menú **Compartir** del sistema con el PDF adjunto y la persona elige WhatsApp o su correo; en computadora se **descarga el PDF** y se abre WhatsApp Web / el programa de correo con el mensaje listo para adjuntarlo. No se pide el teléfono del cliente, así que se elige el contacto en WhatsApp / se escribe el destinatario en el correo. |
| 2026-12-07 | **Estilos separados del código** (pedido del usuario): todos los CSS están en `web/src/styles/` agrupados (`base/`, `componentes/`, `empresa/`, `cotizacion/`, `items/`) y se cargan solo desde `web/src/styles/main.css`. Ningún componente importa CSS ni hay `.css` junto a los `.tsx`. |
| 2026-12-08 | **Bot de cotizaciones por WhatsApp** (ver [PLAN_CHATWOOT.md](PLAN_CHATWOOT.md)): backend en `bot/` (Node 24 + `tsx`, `node:http`, SQLite con `node:sqlite`). Excepción aprobada: los datos del cliente que llegan por WhatsApp se procesan en ese servidor. El servidor reutiliza `nucleo/src/domain`, `nucleo/src/config` y la plantilla de `nucleo/src/pdf` (no duplicar precios ni plantilla). Variables en `bot/.env` (ver `bot/.env.example`). |
| 2026-12-08 | El bot funciona **sin IA** (decisión del usuario): busca productos por palabras/código en la lista de precios y pregunta paso a paso. Nunca inventa productos ni precios. Flujo actual (2026-12-10): **empresa → productos → DESCRIBIR (o LISTO) → descripción por producto (opcional) → observación → nombre + cédula/RUC + dirección + correo opcional (un solo mensaje) → (asesor: nombre y correo, solo la primera vez) → resumen → SÍ**. |
| 2026-12-08 | El bot **no aplica precio especial**. Numeración del servidor: `DP-W-000001` (consecutivo en SQLite, distinto del de la app). |
| 2026-12-08 | Dos canales, cada uno se activa con sus variables: **WhatsApp Cloud API de Meta directo** (`WHATSAPP_TOKEN`, `bot/whatsapp.ts`, webhook `GET/POST /webhooks/whatsapp` con firma `X-Hub-Signature-256`) y **Chatwoot** (`CHATWOOT_URL`, Agent Bot). La conversación por Meta es el número del cliente; en los registros solo se muestran sus últimos 4 dígitos. Sin Chatwoot no hay bandeja de asesores: `ASESOR` solo queda en el registro del servidor. |
| 2026-12-08 | Chatwoot Cloud (cuenta 201551, bandeja **Raume WhatsApp** +593 98 573 6875): su formulario de bot no da secreto de firma, así que el webhook se protege con `CLAVE_RUTA_WEBHOOK` (`/webhooks/chatwoot/<clave>`). **Bloquea la API sin plan activo** (403): el bot quedó **desconectado** de esa bandeja (detalle abajo). |
| 2026-12-08 | Meta: negocio **RAUME**, app **PRUEBA AUTOMATICA**. El webhook a nivel de app del número real de Raume va a Chatwoot: **no cambiarlo**. Las pruebas usan el **número de prueba de Meta** (+1 555 158 4194) con un webhook propio por número (`pnpm bot:conectar-meta <url>`), y solo responde a los teléfonos de su lista de destinatarios permitidos. |
| 2026-12-08 | `generarPdf.ts` recibe un `cargarLogo` inyectable (navegador: fetch; servidor: lee `nucleo/public/`) y tiene `generarPdfBytes()`. La cotización final se arma con `armarCotizacion()` (`nucleo/src/domain/cotizacion.ts`) en app y servidor. |
| 2026-12-10 | Las empresas emisoras son **cuatro**, en este orden: **Duocell (`duocell`, `DC`), DuoPrint (`duoprint`, `DP`), Positronics (`positronics`, `PS`) y TechLed (`techled`, `TL`)**, en la app web y en el bot. Prefijos `DC` y `PS` supuestos. En el bot, **la persona elige la empresa al empezar** (ya no se deduce de los productos). |
| 2026-12-10 | **Listas de productos en CSV**, una por empresa: `nucleo/src/config/precios/listas/lista_producto_<id>.csv`. **La app web y el bot leen los mismos archivos** (lector común `nucleo/src/config/precios/leerLista.ts`; el bot usa `bot/catalogo.ts`). Se acabaron las listas de ejemplo en `.ts`. |
| 2026-12-10 | **Diseño del PDF = el de las cotizaciones del sistema del grupo** (capturas del usuario), el mismo en la app web y en el bot: una sola plantilla (`nucleo/src/pdf/generarPdf.ts`), la previsualización `HojaCotizacion.tsx` con el mismo diseño, y los textos compartidos en `nucleo/src/domain/hoja.ts`. Orden: logo + razón social, RUC, dirección, teléfono, **correo del asesor** y web → franja **COTIZACIÓN** con el número en una píldora → **cliente** (nombre, RUC/cédula, dirección, correo) junto a **fecha de emisión, válida hasta, forma de pago, ejecutivo** → tabla `# / Descripción / Cant. / P. unit. / Desc. / Subtotal` → Subtotal, (Descuento), IVA, franja **TOTAL USD** → pie con nombre, correo, teléfono y dirección del **asesor** + web, y el nombre del cliente → franja gris "Cotización N° … - Generada el … a las …" + razón social y RUC. |
| 2026-12-10 | Datos de las empresas tomados de las capturas del sistema: RUC, dirección, teléfono, web. Colores de marca: Duocell `#e20606`, DuoPrint `#d40000`, Positronics `#23221e`, TechLed `#0122d3`. Logos **sin fondo** (PNG enviados por el usuario, recortados) en `nucleo/public/logos/<id>.png`. Validez **30 días** (en el sistema: emisión 10/12/2026 → válida hasta 09/01/2027). |
| 2026-12-10 | **Asesor/ejecutivo** (`Ejecutivo` en `tipos.ts`): su correo va en el encabezado y su nombre, correo y teléfono en el pie, con la dirección y la web de la empresa. Sin teléfono del asesor se usa el de la empresa. **App web:** card 3 "Asesor y forma de pago" (nombre y correo obligatorios), guardado en `localStorage` (`cotizador.asesor`). **Bot:** ~~lo agrega solo desde `EJECUTIVO_*`~~ → ver la decisión "Bot pide el asesor" (2026-12-10, abajo). |
| 2026-12-10 | **Forma de pago** por defecto "Contado" (`nucleo/src/config/condiciones.ts`). La app permite cambiarla; el bot siempre usa la de por defecto. |
| 2026-12-10 | **Correo del cliente**: opcional en la app (se valida si se escribe). En el bot va en el mismo mensaje que el nombre, la cédula/RUC y la dirección (si no tiene, no se escribe). |
| 2026-12-10 | Columna **Desc.** de la tabla como en el sistema; en v1 siempre va "-" porque el descuento es sobre el total (fila Descuento). En celulares de menos de 420 px la previsualización oculta esa columna para que quepa; el PDF siempre la tiene. |
| 2026-12-10 | Fechas y hora de la cotización siempre en hora de Ecuador (`America/Guayaquil`), formato `dd/mm/aaaa`, aunque el bot corra en un servidor con otra zona. |
| 2026-12-10 | **Descripción de la cotización** (pedido del usuario): un solo texto general y opcional (tiempo de entrega, detalles del trabajo…), **no por producto**. `CotizacionLista.descripcion`, máximo 600 caracteres, respeta saltos de línea. En el PDF y la previsualización va debajo de los totales con la etiqueta "Descripción" (vacía = no sale). App web: campo de texto en el card 3. Bot: la pregunta después del correo del cliente; *NO* la salta. |
| 2026-12-10 | **Bot pide el asesor** (pedido del usuario, reemplaza a `EJECUTIVO_*`): la primera vez que un contacto arma una cotización, el bot pide su **nombre y correo de asesor** y los **guarda por contacto** (tabla `asesores` de SQLite; en Chatwoot por id de contacto `cw:<id>`, en Meta directo por número). Las siguientes cotizaciones ya no los piden; *MIS DATOS* los cambia en cualquier paso (no se usa la palabra "asesor", que pasa a una persona). En los pasos de texto libre (descripción, datos del asesor) palabras como "persona" o "agente" no piden un humano. `EJECUTIVO_TELEFONO` de `bot/.env` sigue siendo el teléfono del asesor en el PDF (vacío = el de la empresa); `EJECUTIVO_NOMBRE/CORREO` solo quedan de respaldo. |
| 2026-12-10 | **Encabezado del PDF** (pedido del usuario): el logo a la izquierda y los datos de la empresa (razón social, RUC, dirección, teléfono, correo del asesor, web) **a la derecha, a la misma altura del logo**, alineados a la derecha; el logo se centra verticalmente con ese bloque. La previsualización igual (en celular el logo ocupa hasta el 40 % del ancho). |
| 2026-12-10 | **Observación y descripción por producto** (pedido del usuario): la "Descripción" general de la cotización se renombra **Observación** (`CotizacionLista.observacion`, máx. 600 caracteres, etiqueta "Observación" en el PDF). Además cada producto tiene una **descripción opcional** (`ItemCotizacion.descripcion`, máx. 250 caracteres) que sale debajo del nombre en la tabla del PDF y de la previsualización. App web: campo "Descripción (opcional)" debajo de cada producto agregado en el card 2. Bot: después de *LISTO* pregunta si quiere describir algún producto (*número + texto*, ej. "1 de 2 x 1 metros"; con un solo producto no hace falta el número; *LISTO*/*NO* lo salta). |
| 2026-12-10 | **Bot: orden nuevo** (cambio del usuario): después de las descripciones por producto va la **observación** y al final los **datos del cliente**; de ahí al asesor (si falta) o al resumen. Los borradores viejos que quedaron en el paso `correo` van directo al resumen. |
| 2026-12-10 | **Bot: negritas con `**`** (pedido del usuario): Chatwoot (v4.20) trata el texto del bot como Markdown y lo convierte para WhatsApp: `*X*` salía en *cursiva* (`_X_`) y `**X**` sale en negrita (`*X*`). Por eso todos los textos del bot marcan la negrita con `**` (palabras clave, empresa, productos, títulos del resumen). En **Meta directo** el texto se manda tal cual, así que `aFormatoWhatsApp()` en `bot/whatsapp.ts` pasa `**X**` → `*X*` antes de enviar. Textos nuevos del bot: siempre `**`, nunca `*` solo. |
| 2026-12-10 | **Bot: palabra *DESCRIBIR*** (pedido del usuario): después de agregar productos el bot dice "¿Algo más? Escribe otro producto, o *DESCRIBIR* para seguir con la descripción de cada producto", para que se entienda que lo que sigue son las descripciones. *LISTO* (y las demás de `PALABRAS_LISTO`) se sigue aceptando; también "descripción", "descripciones". En el paso de descripciones, *LISTO* sigue siendo la palabra para terminar. |
| 2026-12-10 | **Bot: varias descripciones de producto en un solo mensaje** (error visto en Chatwoot: "1 …⏎2 …" se guardaba entero en el producto 1). Con varios productos, cada línea que empieza con el número de un producto (`1 `, `1.`, `1)`, `1-`) abre su descripción; las líneas sin número siguen la anterior, y un número repetido o que no es de un producto se toma como texto ("2 caras impresas"). Se valida todo antes de guardar (si una es muy larga, no se guarda ninguna). Solo por líneas: "1 xxx, 2 yyy" en una sola línea sigue yendo al producto 1 (`separarDescripciones()` en `bot/conversacion.ts`). |
| 2026-12-10 | **Bot: datos del cliente en un solo mensaje** (pedido del usuario): nombre o razón social, RUC/cédula, dirección y **correo (opcional)** juntos, uno por línea (o separados por comas). Lo que va antes de la identificación es el nombre y lo que va después la dirección; el correo se reconoce por la "@" en cualquier línea (sin correo: no se escribe, o "no tiene correo"). Acepta etiquetas ("RUC:", "Dirección:", "Nombre:", "Correo:") en cualquier orden y *CONSUMIDOR FINAL*. Si falta algo, la cédula/RUC no es válido o el correo está mal escrito, pide todos los datos otra vez (`interpretarCliente()` en `bot/conversacion.ts`). Los borradores guardados con los pasos viejos (`nombre`, `identificacion`, `direccion`, `descripcion`) se pasan solos a los nuevos (el paso `correo` aparte solo queda para esos borradores). |
| 2026-12-10 | La numeración **no** se cambió al formato del sistema (`DCL-0001`, `DUO-0088`…) para no repetir números que ya existen allá. Pendiente de confirmar abajo. |
| 2026-12-11 | **La v1 queda completa para desplegar** (decisión del usuario): app web y bot listos; en PLAN.md solo falta la Fase 7 (despliegue). La **PWA pasa a la v2**: la v1 se publica como página web normal (las reglas de PWA de AGENTS.md aplican cuando se haga). El **historial** (Fase 6) y el **autocompletar clientes** siguen pendientes, sin marcar, y no impiden desplegar. Los puntos que dependen del negocio quedan en "Por confirmar con el negocio" de PLAN.md. |
| 2026-12-11 | La rama `docs/plan-chatwoot` se unió a `main` y se borró su worktree `cotizador-bot-whatsapp`. Regla del usuario: ante dos versiones, **quedarse siempre con la más reciente** salvo que diga lo contrario. |
| 2026-12-11 | **El cotizador se separa en tres carpetas** (pedido del usuario): `cotizador_v1/` pasa a `cotizador/`, un workspace de pnpm con `web/` (página, `@cotizador/web`), `bot/` (antes `servidor/`, `@cotizador/bot`) y `nucleo/` (`@cotizador/nucleo`: `src/config`, `src/domain` —incluye `buscar.ts`—, `src/pdf/generarPdf.ts`, `public/logos` y `src/disco.ts`, que da las carpetas del núcleo al bot). La web y el bot importan `@cotizador/nucleo/...`; nunca rutas relativas entre carpetas. La web sirve `nucleo/public/` con un plugin en `web/vite.config.ts`. El Dockerfile del bot se construye desde `cotizador/` (`docker build -f bot/Dockerfile .`). |

## Pendientes por confirmar con el negocio

- [ ] Datos de las empresas: ya están razón social, RUC, dirección, teléfono, web, logo y color (2026-12-10). Faltan la descripción corta de Duocell y Positronics, el teléfono de Positronics y si hay un correo general por empresa (hoy en el PDF va el del asesor). Las descripciones de DuoPrint y TechLed son supuestas.
- [ ] ¿Cada empresa tiene su propia lista de productos? Hoy las 4 listas son el mismo catálogo de 92 productos. ¿Los precios del sistema son sin IVA? (se asume que sí).
- [ ] Porcentaje de IVA (hoy 15 % en `nucleo/src/config/impuestos.ts`) y si hay productos con tarifa 0%.
- [ ] Confirmar que el precio especial se escribe **sin IVA** (hoy así). Si los vendedores piensan en el valor final con IVA, habría que cambiarlo.
- [ ] Texto de condiciones (tiempo de entrega, etc.) por empresa. Validez: 30 días (igual al sistema); forma de pago: "Contado" por defecto.
- [ ] ¿Se necesita cotizar productos que no están en la lista de precios (escritos a mano)?
- [ ] ¿Hay un precio especial mínimo (tope de descuento)?
- [ ] Numeración: el sistema del grupo usa `DCL-0001`, `DUO-0088`, `POSI-0001`, `TEC-0100`. La app y el bot siguen con `DC/DP/PS/TL-000001` (y `-W-` en el bot) para no repetir números del sistema. ¿Se unifica? ¿Consecutivo por dispositivo es aceptable en v1?
- [x] ~~Bot: ¿un solo asesor o uno por número?~~ Resuelto 2026-12-10: el bot pide nombre y correo a cada contacto y los recuerda.
- [ ] Campos obligatorios del cliente además de nombre, identificación y dirección.
- [ ] ¿Pedir el teléfono del cliente para abrir WhatsApp directo a su contacto?
- [ ] Dónde se va a publicar la app (dominio / hosting) y dónde se aloja el bot.
- [ ] App de producción automatix.com.ec (**plan en espera**): el código PHP, la base de datos y el hosting los mantiene **otra persona** (no el usuario; confirmado el 2026-12-09). La API del bot (`plan-api-automatix.md`) depende de que esa persona la haga o dé acceso. Falta saber si hay copia de prueba (staging).
- [ ] Bot de WhatsApp: ¿se paga un plan de Chatwoot Cloud (para tener bandeja de asesores) o se queda con Meta directo? Con Meta directo, ¿quién atiende cuando el cliente escribe `ASESOR`?

## Bot de WhatsApp: por qué no se pudo probar con Chatwoot Cloud (2026-12-08)

- **Qué se hizo:** se creó el Agent Bot **Cotizador** en Chatwoot Cloud (cuenta 201551, Ajustes → Bots), se expuso el servidor local con un túnel de Cloudflare y se asignó el bot a la bandeja **Raume WhatsApp** (+593 98 573 6875).
- **Qué funcionó:** los mensajes de WhatsApp sí llegaban: Meta → Chatwoot → webhook del bot → el bot los procesaba.
- **Qué falló:** al responder, la API de Chatwoot devolvía **403 `API access is not enabled for this account`**. El token del bot era válido; lo que estaba bloqueado era la cuenta. Tampoco se pudo pasar la conversación a un asesor, porque eso también usa la API.
- **Causa:** **Chatwoot Cloud no habilita la API en cuentas sin plan activo.** La cuenta estaba sin plan: Ajustes → Facturación decía "Tu cuenta de facturación está siendo configurada". No es un error del código.
- **Riesgo que se evitó:** con el bot asignado, las conversaciones nuevas de clientes reales quedaban en "Pendientes" sin respuesta. Por eso el bot se **desconectó** de la bandeja Raume WhatsApp; el bot "Cotizador" sigue creado en Chatwoot pero sin bandeja.
- **Decisión del usuario:** conectar el bot **directo a la WhatsApp Cloud API de Meta**, sin Chatwoot. Así se probó con éxito el mismo día usando el número de prueba de Meta (+1 555 158 4194), con un webhook solo para ese número. El webhook de la app de Meta "PRUEBA AUTOMATICA" sigue apuntando a Chatwoot para el número de Raume: **no cambiarlo** sin decidirlo.
- **Para volver a Chatwoot:** activar un plan de pago en Chatwoot Cloud o pedir a su soporte que habilite la API, o instalar Chatwoot en un servidor propio. No hay que cambiar código: el canal Chatwoot sigue en `bot/` y se activa con `CHATWOOT_URL`.

## Bot de WhatsApp con Chatwoot propio (2026-12-09)

- Prueba completa aprobada: Meta → Chatwoot en Docker (hoy `cotizador_ia\chatwoot_local`) → bot → texto y PDF → `ASESOR`. Detalle y ajustes (SSRF, IPv6) en [plan-chatwoot-selfhost.md](../chatwoot_local/plan-chatwoot-selfhost.md).
- **Decisión del usuario:** el bot **no** edita cantidades. Si el cliente se equivoca, escribe *CANCELAR* y empieza una cotización *NUEVA*.
- **Error esperable (aceptado, no corregir):** si el cliente escribe "cambia el roll-up a 3", el bot **suma** 3 a lo que ya había. En la prueba, 3,5 + 3 dio 6,5 roll-ups y el total salió mal. El cliente lo ve en el resumen antes del *SÍ* y ahí puede cancelar. También se aceptan decimales en cualquier producto (ej. 3,5 roll-ups).
- **Corregido el 2026-12-09** (con pruebas en `servidor.test.ts`):
  - Cantidad cuando el nombre del producto tiene números: "5 tira led de 5 metros" → 5. Regla: el número escrito antes del producto es la cantidad.
  - *NUEVA* seguida de productos empieza otra cotización con esos productos.
  - *PRODUCTO* en singular (y "ver productos", "lista de productos") muestra la lista.

## App de cotizaciones en producción (automatix.com.ec/cotizaciones), revisada el 2026-12-09

Sistema PHP aparte (no es este repo) que ya usa el grupo, con productos reales. Se revisó con la sesión del usuario, solo leyendo:
- **4 empresas** (Duocell, Duoprint, Positronics, Tech Led).
- **API de productos:** `api/buscar.php?tipo=productos&q=` devuelve JSON `id, codigo, nombre, descripcion, precio`. Solo funciona con la sesión del navegador (401 sin ella), devuelve máximo 15 resultados y no dice empresa, unidad ni IVA. No hay búsqueda de clientes (`tipo=clientes` devuelve una lista vacía).
- **Cotización nueva:** formulario POST multipart a `cotizacion_nueva.php`. El cliente se escribe a mano (nombre, ruc, dirección, teléfono, email). Cada ítem lleva descripción, detalle, cantidad, precio, descuento % y precio especial. También forma de pago, fechas de emisión y validez, IVA, observaciones, términos, fotos y documentos.
- **Conclusión:** no hay una API que el bot pueda usar sin la contraseña de una persona. Para conectarlos hace falta una API con clave en el sistema PHP. Plan en `plan-api-automatix.md`.
- **Descartado:** que el bot entre con el usuario y contraseña de una persona y llene el formulario web. Se rompe con cualquier cambio en la página y obliga a guardar una contraseña real.
- **Diferencias con este proyecto:**
  - El sistema tiene descuento % y precio especial **por producto**. Aquí el precio especial es sobre el total (app) y el bot no da descuentos.
  - La numeración la lleva el sistema (`DUO-0088`…); aquí es propia (`DP-000001`, `DP-W-000001`).
- **Problemas de seguridad vistos de paso** (avisar a quien mantiene el sistema):
  - La búsqueda de productos mete `p.nombre` en la página con `innerHTML` sin escaparlo (posible XSS).
  - `q=%%` se pasa al `LIKE` sin escapar.
  - No se vio un token CSRF en el formulario de cotización.
- **Credenciales:** el usuario escribió su contraseña de producción en el chat del 2026-12-09. Se le recomendó cambiarla. **Nunca** guardar credenciales en este repo ni en la memoria.
- **Lista de productos extraída el 2026-12-10**: **92 productos**, todos con código `GD-xxx`, sacados con el buscador del propio formulario. El buscador no dice a qué empresa pertenece cada producto (parece un solo catálogo para las 4 empresas). Faltan los IDs 17, 38, 62–64, 82, 92, 97 y 99–102 (probablemente borrados o inactivos). Las descripciones muy largas de mantenimiento quedaron resumidas.
- **Al revisar el sistema:** no probar rutas adivinadas (el sistema de permisos lo bloquea como acceso no autorizado). Solo usar lo que la app muestra o lo que diga quien la mantiene.

## Listas de productos por empresa (2026-12-10)

- **Decisión del usuario:** el plan de la API de automatix queda **en espera**. La app y el bot toman los productos del catálogo sacado del sistema.
- En el bot, al empezar, **la persona que cotiza elige la empresa**: 1 Duocell, 2 DuoPrint, 3 Positronics, 4 TechLed (número o nombre). *NUEVA* vuelve a preguntar. Si se escriben productos antes de elegir la empresa, el bot los guarda y los agrega apenas se elige.
- Las listas están en `nucleo/src/config/precios/listas/lista_producto_<empresa>.csv`. Las 4 son copias del mismo catálogo; cuando una empresa tenga su lista propia, se reemplaza solo su archivo. Se editan con Excel; columnas `codigo`, `nombre`, `precio` (sin IVA) y opcionales `unidad` y `grava_iva`. Si una lista está mal, el bot no arranca y dice el archivo y la fila.
- El archivo de origen del usuario es `datos/lista_productos.csv`.
- La app incluye las listas al compilar: **al cambiar precios hay que volver a publicar la app y reiniciar el bot**.
- La lista *PRODUCTOS* se manda en varios mensajes (WhatsApp corta en 4096 caracteres).
- Si varios productos empatan, gana el que tiene los números escritos: "pantalla lg 55 uh7n" elige la de 55", no la de 65".

## Limitaciones conocidas de la v1

- La app no tiene backend: la **numeración y el historial son por dispositivo**: dos vendedores pueden generar el mismo número. Aceptable en v1; resolver en v2 con un servidor.
- Si el usuario borra los datos del navegador, pierde su historial y los datos del asesor guardados.
- Cambiar precios o datos de una empresa requiere una nueva publicación de la app (y reiniciar el bot).

## Notas para agentes

- `App.tsx` maneja el flujo con estado simple (sin router); al elegir empresa muestra `PantallaCotizacion` (4 cards). Al generar, `PantallaCotizacion` muestra `VistaCotizacionGenerada` (previsualización + botones).
- **La hoja de la cotización** es un solo componente, `HojaCotizacion` (recibe una `CotizacionLista`; `numero` vacío mientras se edita), usado en la previsualización y en la vista final. El PDF replica ese diseño en `nucleo/src/pdf/generarPdf.ts`. Los textos que comparten (líneas de empresa, cliente, asesor, fechas, pie) salen de `nucleo/src/domain/hoja.ts`: **si cambias uno, cambia el otro**.
- `LogoEmpresa` recibe `tamano` = alto en px (los logos son horizontales) y `anchoMaximo`.
- Para revisar el PDF del bot sin WhatsApp: `pnpm bot:probar` (simulador en consola; guarda los PDFs en `bot/datos/pdfs`).
- En `pnpm dev`, la primera vez que se genera un PDF Vite puede recargar la página para optimizar `jspdf` (solo en desarrollo).
- Servidor de desarrollo de la app: `http://localhost:5173` (`cotizador-dev` en `.claude/launch.json`).
- No usar datos reales de clientes en pruebas, fixtures ni commits.
- Las carpetas están en `GrupoCave\cotizador_ia\` (`cotizador` = web + bot + núcleo, `soporte_tecnico` = bot de soporte, proyecto aparte, `chatwoot_local` = Chatwoot en Docker para pruebas, con su plan `plan-chatwoot-selfhost.md`).
- Al terminar una tarea: marcarla en [PLAN.md](PLAN.md) y anotar aquí cualquier decisión nueva.
