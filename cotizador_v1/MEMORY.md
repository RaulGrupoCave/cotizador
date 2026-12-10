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
| 2026-12-07 | ~~Las empresas emisoras son dos: DuoPrint y TechLed.~~ Reemplazado el 2026-12-10: son **cuatro** (ver abajo). |
| 2026-12-10 | Las empresas emisoras son **cuatro**, en este orden: **Duocell (`duocell`, `DC`), DuoPrint (`duoprint`, `DP`), Positronics (`positronics`, `PS`) y TechLed (`techled`, `TL`)**, en la app web y en el bot. Prefijos `DC` y `PS` supuestos. |
| 2026-12-10 | **Listas de productos en CSV**, una por empresa: `src/config/precios/listas/lista_producto_<id>.csv`. **La app web y el bot leen los mismos archivos** (lector común `src/config/precios/leerLista.ts`). Se acabaron las listas de ejemplo en `.ts`. |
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
- [ ] Bot: datos de **Duocell** y **Positronics** (RUC, dirección, teléfono, correo, logo, color) y sus prefijos de numeración (hoy `DC` y `PS`, supuestos). Razón social tomada del sistema: Duocell S.A. y Positronics S.A.
- [ ] Bot: ¿cada empresa tiene su propia lista de productos? Hoy las 4 listas son el mismo catálogo. ¿Los precios del sistema son sin IVA? (se asume que sí).
- [ ] Bot: formato de la cotización (el usuario lo va a enviar).
- [ ] App de producción automatix.com.ec (**plan en espera**): el código PHP, la base de datos y el hosting los mantiene **otra persona** (no el usuario; confirmado el 2026-12-09). La API del bot ([plan-api-automatix.md](plan-api-automatix.md)) depende de que esa persona la haga o dé acceso. Falta saber si hay copia de prueba (staging).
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

## Bot de WhatsApp con Chatwoot propio (2026-12-09)

- Prueba completa aprobada: Meta → Chatwoot en Docker (`GrupoCave\chatwoot-local`, fuera del repo) → bot → texto y PDF → `ASESOR`. Detalle y ajustes (SSRF, IPv6) en `plan-chatwoot-selfhost.md`.
- **Decisión del usuario:** el bot **no** edita cantidades. Si el cliente se equivoca, escribe *CANCELAR* y empieza una cotización *NUEVA*.
- **Error esperable (aceptado, no corregir):** si el cliente escribe "cambia el roll-up a 3", el bot **suma** 3 a lo que ya había. En la prueba, 3,5 + 3 dio 6,5 roll-ups y el total salió mal. El cliente lo ve en el resumen antes del *SÍ* y ahí puede cancelar. También se aceptan decimales en cualquier producto (ej. 3,5 roll-ups).
- **Corregido el 2026-12-09** (rama `docs/plan-chatwoot`, con pruebas en `servidor.test.ts`, todavía sin commit):
  - Cantidad cuando el nombre del producto tiene números: "5 tira led de 5 metros" → 5. Regla: el número escrito antes del producto es la cantidad.
  - *NUEVA* seguida de productos empieza otra cotización con esos productos.
  - *PRODUCTO* en singular (y "ver productos", "lista de productos") muestra la lista.

## App de cotizaciones en producción (automatix.com.ec/cotizaciones), revisada el 2026-12-09

Sistema PHP aparte (no es este repo) que ya usa el grupo, con productos reales. Se revisó con la sesión del usuario, solo leyendo:
- **4 empresas** (Duocell, Duoprint, Positronics, Tech Led), no 2 como el bot.
- **API de productos:** `api/buscar.php?tipo=productos&q=` devuelve JSON `id, codigo, nombre, descripcion, precio`. Solo funciona con la sesión del navegador (401 sin ella), devuelve máximo 15 resultados y no dice empresa, unidad ni IVA. No hay búsqueda de clientes (`tipo=clientes` devuelve una lista vacía).
- **Cotización nueva:** formulario POST multipart a `cotizacion_nueva.php`. El cliente se escribe a mano (nombre, ruc, dirección, teléfono, email). Cada ítem lleva descripción, detalle, cantidad, precio, descuento % y precio especial. También forma de pago, fechas de emisión y validez, IVA, observaciones, términos, fotos y documentos.
- **Conclusión:** no hay una API que el bot pueda usar sin la contraseña de una persona. Para conectarlos hace falta una API con clave en el sistema PHP. Pendiente: saber quién tiene el código y el servidor. Plan en [plan-api-automatix.md](plan-api-automatix.md).
- **Descartado:** que el bot entre con el usuario y contraseña de una persona y llene el formulario web. Se rompe con cualquier cambio en la página y obliga a guardar una contraseña real.
- **Diferencias con el bot actual:**
  - El sistema tiene descuento % y precio especial **por producto**. El bot solo maneja el precio de lista, sin descuentos.
  - La numeración la lleva el sistema.
  - El sistema guarda además forma de pago, fechas, observaciones y términos.
- **Problemas de seguridad vistos de paso** (avisar a quien mantiene el sistema):
  - La búsqueda de productos mete `p.nombre` en la página con `innerHTML` sin escaparlo (posible XSS).
  - `q=%%` se pasa al `LIKE` sin escapar.
  - No se vio un token CSRF en el formulario de cotización.
- **Credenciales:** el usuario escribió su contraseña de producción en el chat del 2026-12-09. Se le recomendó cambiarla. **Nunca** guardar credenciales en este repo ni en la memoria.
- **Lista de productos extraída el 2026-12-10** en `datos/productos-automatix-2026-12-10.csv`. La página `cotizacion_nueva.php` no trae los productos en su código: se sacaron con el buscador del propio formulario, usando la sesión del usuario y combinaciones de 2 a 4 letras. Resultado: **92 productos**, todos con código `GD-xxx`. El buscador no dice a qué empresa pertenece cada producto (parece un solo catálogo para las 4 empresas). Faltan los IDs 17, 38, 62–64, 82, 92, 97 y 99–102 (probablemente borrados o inactivos). Las descripciones muy largas de mantenimiento quedaron resumidas en el CSV.
- **Al revisar el sistema:** no probar rutas adivinadas (el sistema de permisos lo bloquea como acceso no autorizado). Solo usar lo que la app muestra o lo que diga quien la mantiene.

## Bot: listas de productos por empresa (2026-12-10)

Cambios en la rama `docs/plan-chatwoot` (carpeta `cotizador-bot-whatsapp`), todavía sin commit.

- **Decisión del usuario:** el plan de la API de automatix ([plan-api-automatix.md](plan-api-automatix.md)) queda **en espera**. El bot toma los productos del catálogo sacado del sistema.
- **Decisión del usuario:** el bot cotiza para las **4 empresas** del grupo. Al empezar, **la persona que cotiza elige la empresa**: 1 Duocell, 2 DuoPrint, 3 Positronics, 4 TechLed (número o nombre). *NUEVA* vuelve a preguntar.
- Si se escriben productos antes de elegir la empresa, el bot los guarda y los agrega apenas se elige.
- Las listas están en `src/config/precios/listas/lista_producto_<empresa>.csv` (el bot las lee con `servidor/catalogo.ts`). Las 4 son copias del mismo catálogo de 92 productos `GD-xxx`; cuando una empresa tenga su lista propia, se reemplaza solo su archivo. Se editan con Excel; columnas `codigo`, `nombre`, `precio` (sin IVA) y opcionales `unidad` y `grava_iva`. Al cambiarlas hay que reiniciar el bot. Si una lista está mal, el bot no arranca y dice el archivo y la fila.
- El archivo de origen del usuario es `datos/lista_productos.csv` (antes `datos/productos-automatix-2026-12-10.csv`).
- **La app web también se actualizó** (pedido del usuario): muestra las 4 empresas y usa las mismas listas CSV que el bot. La app las incluye al compilar, así que al cambiar precios hay que volver a publicar la app y reiniciar el bot.
- Razón social de las 4 tomada del sistema: Duocell S.A., Duoprint-G S.A., Positronics S.A. y Tech Led S.A.
- Para ver la rama en el navegador: configuración `cotizador-rama-bot` de `.claude/launch.json` (puerto 5174).
- La lista *PRODUCTOS* se manda en varios mensajes (WhatsApp corta en 4096 caracteres).
- Si varios productos empatan, gana el que tiene los números escritos: "pantalla lg 55 uh7n" elige la de 55", no la de 65".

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
