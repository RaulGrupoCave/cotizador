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
| 2026-12-07 | Pantalla de selección: tarjetas con borde negro redondeado (boceto del usuario). **El logo va a la izquierda del nombre** (pedido del usuario), con la descripción corta debajo del nombre. En celular las tarjetas van una debajo de otra; desde 640px, lado a lado. Sin logo, se muestra un recuadro punteado con las iniciales. |
| 2026-12-07 | La última empresa usada se guarda en `localStorage` (`cotizador.ultimaEmpresa`) y se marca en la tarjeta; no se salta la selección. |
| 2026-12-07 | Pantalla de cotización = **3 cards**: (1) cliente: nombre, RUC/cédula, dirección; (2) productos con su precio; (3) previsualización + botón "Generar cotización". La previsualización usa los datos de la empresa escogida. |
| 2026-12-07 | **Clientes especiales: NO se ingresa % de descuento.** Se ingresa el **valor TOTAL a cobrar, sin IVA** (`Cotizacion.precioEspecialCentavos`), en un único input en el resumen del card 2, junto al precio normal. **No hay precio especial por producto** (decisión del usuario: el precio especial es sobre el producto final). Descuento = precio normal − precio especial; no se permite un precio especial mayor al normal. |
| 2026-12-07 | Totales de la cotización: **Subtotal → Descuento → IVA 15 % → Total**. El descuento va antes del IVA (el IVA se calcula sobre el subtotal con descuento). Si hubiera productos sin IVA, el descuento se reparte en proporción entre la base con IVA y la base 0 %. La fila Descuento se muestra siempre ($0,00 si no hay). |
| 2026-12-07 | Card 2: los productos se agregan con un **input buscador** que al enfocarse despliega la lista completa y filtra al escribir (`BuscadorProductos.tsx`, patrón ARIA combobox). Solo se pueden elegir productos de la lista de precios; si no hay coincidencias se muestra "No se encontró…". Los agregados se muestran en el orden en que se eligieron. |
| 2026-12-07 | Cambiar de empresa reinicia el formulario (cada empresa tiene productos distintos). |
| 2026-12-07 | RUC de sociedades: no se exige el dígito verificador módulo 11 (el SRI emite RUC que no lo cumplen); sí se exige para cédula y RUC de persona natural. |
| 2026-12-07 | Pruebas con **Vitest** (`pnpm test`), junto al código (`*.test.ts`). |
| 2026-12-07 | **PDF con `jsPDF` + `jspdf-autotable`**, generado en el navegador y cargado bajo demanda (`import()` en `VistaCotizacionGenerada`). El PDF se prepara apenas se muestra la vista final, para que los botones respondan al instante (los celulares exigen que "Compartir" ocurra justo después del toque). |
| 2026-12-07 | Al pulsar **Generar cotización** solo queda la previsualización (con número) y los botones **Enviar por WhatsApp**, **Descargar PDF**, **Enviar por correo**, más **Editar** y **Nueva cotización**. El número se asigna al generar y se conserva si se edita y se vuelve a generar. |
| 2026-12-07 | WhatsApp y correo **no permiten adjuntar archivos desde una web** (wa.me / mailto). Por eso: en celular (pantalla táctil + Web Share API con archivos) se abre el menú **Compartir** del sistema con el PDF adjunto y la persona elige WhatsApp o su correo; en computadora se **descarga el PDF** y se abre WhatsApp Web / el programa de correo con el mensaje listo para adjuntarlo. Como no pedimos teléfono ni correo del cliente, se elige el contacto en WhatsApp / se escribe el destinatario en el correo. |
| 2026-12-07 | **Estilos separados del código** (pedido del usuario): todos los CSS están en `src/styles/` agrupados (`base/`, `componentes/`, `empresa/`, `cotizacion/`, `items/`) y se cargan solo desde `src/styles/main.css`. Ningún componente importa CSS ni hay `.css` junto a los `.tsx`. |

## Pendientes por confirmar con el negocio

- [ ] Datos de DuoPrint y TechLed: razón social, RUC, dirección, teléfono, correo, logo (PNG/SVG, va en `public/logos/`) y color de marca. Las descripciones actuales ("Impresión y artes gráficas", "Iluminación y pantallas LED") y los colores son supuestos.
- [ ] Lista de precios real de cada empresa (hoy hay 5 productos de ejemplo por empresa en `src/config/precios/`). ¿Precios incluyen o no IVA? (hoy se asume que NO).
- [ ] Porcentaje de IVA (hoy 15 % en `src/config/impuestos.ts`) y si hay productos con tarifa 0%.
- [ ] Confirmar que el precio especial se escribe **sin IVA** (hoy así). Si los vendedores piensan en el valor final con IVA, habría que cambiarlo.
- [ ] Días de validez de la cotización y texto de condiciones (forma de pago, tiempo de entrega, etc.) por empresa.
- [ ] ¿Se necesita cotizar productos que no están en la lista de precios (escritos a mano)?
- [ ] ¿Hay un precio especial mínimo (tope de descuento)?
- [ ] Formato de numeración (prefijo por empresa, ¿consecutivo por dispositivo es aceptable en v1?).
- [ ] Campos obligatorios del cliente además de nombre, identificación y dirección.
- [ ] ¿El nombre del vendedor/asesor debe aparecer en el PDF?
- [ ] ¿Pedir teléfono y correo del cliente para abrir WhatsApp/correo directo a su contacto?
- [ ] Dónde se va a publicar (dominio / hosting).
- [ ] Bot de WhatsApp: ¿se paga un plan de Chatwoot Cloud (para tener bandeja de asesores) o se queda con Meta directo? Con Meta directo, ¿quién atiende cuando el cliente escribe `ASESOR`?

## Bot de WhatsApp: por qué no se pudo probar con Chatwoot Cloud (2026-12-08)

El código del bot (`servidor/`) está en la rama `docs/plan-chatwoot` (commit "bot whatsapp directo"), todavía sin unir a `main`.

- **Qué se hizo:** se creó el Agent Bot **Cotizador** en Chatwoot Cloud (cuenta 201551, Ajustes → Bots), se expuso el servidor local con un túnel de Cloudflare y se asignó el bot a la bandeja **Raume WhatsApp** (+593 98 573 6875).
- **Qué funcionó:** los mensajes de WhatsApp sí llegaban: Meta → Chatwoot → webhook del bot → el bot los procesaba.
- **Qué falló:** al responder, la API de Chatwoot devolvía **403 `API access is not enabled for this account`**. El token del bot era válido; lo que estaba bloqueado era la cuenta. Tampoco se pudo pasar la conversación a un asesor, porque eso también usa la API.
- **Causa:** **Chatwoot Cloud no habilita la API en cuentas sin plan activo.** La cuenta estaba sin plan: Ajustes → Facturación decía "Tu cuenta de facturación está siendo configurada". No es un error del código.
- **Riesgo que se evitó:** con el bot asignado, las conversaciones nuevas de clientes reales quedaban en "Pendientes" sin respuesta. Por eso el bot se **desconectó** de la bandeja Raume WhatsApp; el bot "Cotizador" sigue creado en Chatwoot pero sin bandeja.
- **Decisión del usuario:** conectar el bot **directo a la WhatsApp Cloud API de Meta**, sin Chatwoot. Así se probó con éxito el mismo día usando el número de prueba de Meta (+1 555 158 4194), con un webhook solo para ese número. El webhook de la app de Meta "PRUEBA AUTOMATICA" sigue apuntando a Chatwoot para el número de Raume: **no cambiarlo** sin decidirlo.
- **Para volver a Chatwoot:** activar un plan de pago en Chatwoot Cloud o pedir a su soporte que habilite la API, o instalar Chatwoot en un servidor propio. No hay que cambiar código: el canal Chatwoot sigue en `servidor/` y se activa con `CHATWOOT_URL`.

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
