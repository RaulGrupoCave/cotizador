# PLAN.md — Cotizador v1

Plan de trabajo de la **primera versión**. Marcar `[x]` al completar cada tarea.
Lineamientos en [AGENTS.md](AGENTS.md); decisiones y contexto en [MEMORY.md](MEMORY.md).
Bot de cotizaciones por WhatsApp (fuera del alcance original de la v1; Meta directo o Chatwoot): [PLAN_CHATWOOT.md](PLAN_CHATWOOT.md). Usa la misma configuración, cálculos y plantilla de PDF que la app.

> El código del bot, las 4 empresas y el PDF nuevo ya están en `main` (unidos el 2026-12-11). Desde el 2026-12-11 el cotizador está separado en `web/`, `bot/` y `nucleo/` (ver AGENTS.md §3).

> **Estado (2026-12-14): en camino a producción (Fase 7), con las cuentas de la empresa.** La app web y el bot funcionan; el historial común (bot y web) ya se ve en la página. La IA que interpreta los mensajes (Fase 8) ya está en el bot: falta la clave y medirla.
> Quedan sin marcar duplicar una cotización del historial (Fase 6) y el autocompletar clientes (Fase 2), y los puntos que dependen de una respuesta del negocio (abajo, "Por confirmar con el negocio"); ninguno impide desplegar. La PWA pasó a la v2.

## Objetivo de la v1

Una app web pensada para el celular donde el usuario escoge la empresa emisora, ingresa los datos del cliente, agrega productos con los precios de esa empresa y genera un **PDF de cotización** (mismo diseño que el sistema de cotizaciones del grupo) que puede descargar o compartir. Además, un **bot de WhatsApp** que arma la misma cotización conversando y manda el mismo PDF.

## Flujo del usuario

```
[Inicio] → [1. Escoger empresa] → [2. Datos del cliente] → [3. Detalle: fechas y forma de pago]
        → [4. Productos / cantidades / descripción] → [5. Observaciones y términos]
        → [6. Previsualización y totales] → [Generar PDF: descargar / compartir]
                                         ↓
                       [Historial común: cotizaciones del bot y de la web]
```

## Fuera de alcance en v1

- Sincronización entre dispositivos de clientes y numeración. (El historial sí es común desde el 2026-12-14: usa el servidor del bot.)
- Login / usuarios / roles.
- Facturación electrónica (SRI).
- Edición de la lista de precios desde la app (se editan en archivos de configuración).
- Envío automático por correo desde un servidor.
- **PWA** (instalar como ícono en el celular y funcionar sin conexión): pasa a la **v2** (decisión del 2026-12-11). Ver "Para la v2" al final.

---

## Fase 0 — Base del proyecto

- [x] Limpiar la plantilla de Vite (quitar contenido de ejemplo de `App.tsx`, `App.css`, assets de demo).
- [x] Cambiar `index.html`: `lang="es"`, título "Cotizador", metas de viewport/theme-color.
- [x] Crear la estructura de carpetas descrita en AGENTS.md §3 (las carpetas se crean a medida que se usan).
- [x] Definir tipos de dominio en `nucleo/src/domain/tipos.ts`: `Empresa`, `Producto`, `Cliente`, `ItemCotizacion`, `Cotizacion`.
- [x] Estilos base mobile-first (variables CSS, tipografía, botones). Inputs: se agregan en Fase 2.

**Aceptación:** `pnpm dev` muestra una pantalla en blanco con el título de la app; `pnpm lint` y `pnpm build` pasan.

## Fase 1 — Empresas y listas de precios

- [x] `nucleo/src/config/empresas.ts` con el catálogo de empresas: id, nombre comercial, descripción corta, razón social, RUC, dirección, teléfono, correo, web, logo, color principal, prefijo de numeración, notas/condiciones por defecto, días de validez.
- [x] ~~`nucleo/src/config/precios/<empresa>.ts` con 5 productos de ejemplo~~ → reemplazado por las listas CSV (abajo).
- [x] (2026-12-10) 4 empresas (Duocell, DuoPrint, Positronics, TechLed) y listas reales en CSV (`nucleo/src/config/precios/listas/`), las mismas para la app web y el bot. Hoy las 4 listas son el mismo catálogo de 92 productos sacado del sistema del grupo.
- [x] (2026-12-10) Logos sin fondo de las 4 empresas (`nucleo/public/logos/<id>.png`), RUC, dirección, teléfono, web y color tomados de las cotizaciones del sistema del grupo.
- [x] Pantalla **"Escoger empresa"**: una tarjeta por empresa con borde redondeado (según boceto), logo y descripción corta (sin logo: iniciales + nombre). Se marca la "Última usada".

**Aceptación:** al escoger una empresa, el resto del flujo usa solo sus datos y precios. Agregar una empresa nueva no requiere tocar componentes.

## Fase 2 — Datos del cliente

- [x] Card 1 "Datos del cliente": nombre o razón social, RUC o cédula, dirección.
- [x] (2026-12-10) Correo del cliente, opcional (se valida si se escribe). El bot lo pide en el mismo mensaje de los datos del cliente (opcional).
- [x] `nucleo/src/domain/validaciones.ts`: cédula (módulo 10), RUC (natural, sociedad privada, pública) y consumidor final `9999999999999`.
- [x] Mensajes de error claros en español, junto al campo; al pulsar "Generar" se salta al primer error.
- [ ] Autocompletar clientes ya usados antes en el dispositivo (buscar por cédula/RUC o nombre).

**Aceptación:** no se puede avanzar con una cédula/RUC inválido; un cliente usado antes se puede recuperar.

## Fase 3 — Productos y cálculos

- [x] Card 2 "Productos": **buscador tipo combobox**. Al tocar el input se despliega la lista con todos los productos de la empresa (nombre + precio); al escribir se filtra (sin importar mayúsculas ni tildes, también por código). Se elige tocando o con flechas + Enter. Debajo quedan los productos agregados.
- [x] Cantidad con botones −/+ o escrita (acepta decimales, ej. 2,5 m²); bajar a 0 o "Quitar" elimina el producto. Elegir otra vez un producto ya agregado suma 1.
- [x] **Precio especial** (clientes especiales): un solo input sobre el **total** (no por producto), junto al precio normal. Se escribe el valor total sin IVA que se va a cobrar, no un %. El card muestra el precio normal tachado y el descuento al cliente ($ y %). No puede ser mayor al precio normal.
- [x] Previsualización: fila **Descuento** entre Subtotal e IVA; el IVA se calcula sobre el subtotal ya con descuento.
- [x] Buscador de productos.
- [x] `nucleo/src/domain/calculos.ts` (funciones puras, en centavos): subtotal por ítem, subtotal normal vs. cobrado, base gravada / base 0%, IVA, total.
- [x] Pruebas unitarias de cálculos y validaciones (Vitest, `pnpm test`).

**Aceptación:** los totales coinciden con un cálculo manual en casos con descuento, IVA y productos sin IVA; las pruebas pasan.

## Fase 4 — Generación del PDF

- [x] Librería de PDF en el cliente: **`jsPDF` + `jspdf-autotable`**, cargada bajo demanda (import dinámico) para no pesar en la carga inicial.
- [x] Plantilla única parametrizada por empresa (`nucleo/src/pdf/generarPdf.ts`): logo (o iniciales), datos de la empresa, número y fecha, validez, datos del cliente, tabla de ítems, subtotal, descuento, IVA, total, notas/condiciones, color de la empresa. La usan la app y el bot.
- [x] Numeración consecutiva por empresa (`<PREFIJO>-000001`), guardada en el dispositivo (`web/src/storage/numeracion.ts`). Si se vuelve a editar y generar, se conserva el mismo número.
- [x] Card 4 "Previsualización" (antes card 3) con el mismo diseño del PDF y botón **Generar cotización**.
- [x] Al generar: se ocultan los cards 1 a 3 y queda **solo la previsualización** con 3 botones: **Enviar por WhatsApp**, **Descargar PDF**, **Enviar por correo**; más "Editar cotización" y "Nueva cotización".
- [x] **Descargar**; **WhatsApp** y **correo**: en celular abren el menú Compartir del sistema con el PDF adjunto; en computadora descargan el PDF y abren WhatsApp Web / el programa de correo con el mensaje listo.
- [x] Nombre de archivo según AGENTS.md.
- [x] (2026-12-10) **Nuevo diseño del PDF**, igual al del sistema del grupo, para la app y el bot: logo + datos de la empresa con el correo del asesor; franja COTIZACIÓN con el número; cliente (nombre, RUC/cédula, dirección, correo) junto a fecha de emisión, válida hasta, forma de pago y ejecutivo; tabla `# / Descripción / Cant. / P. unit. / Desc. / Subtotal`; totales con franja TOTAL USD; pie con los datos del asesor y el nombre del cliente; franja gris con número, fecha y hora.
- [x] (2026-12-10) App web: card 3 "Asesor y forma de pago" (nombre y correo obligatorios, se recuerda en el dispositivo; forma de pago "Contado" por defecto). Bot: usa "Contado"; el asesor lo pide en la conversación (ver abajo).
- [x] (2026-12-14) **Formas de pago para escoger** en la web (lista desplegable) y en el bot (lista numerada), con "Otra" para escribirla.
- [x] (2026-12-10) **Descripción** general y opcional de la cotización (app web: card 3; bot: después del correo), en el PDF debajo de los totales. *(Renombrada a **Observación** el mismo día, ver abajo.)*
- [x] (2026-12-10) PDF y previsualización: **datos de la empresa a la derecha del logo**, a la misma altura (antes iban debajo).
- [x] (2026-12-10) La descripción general pasa a llamarse **Observación**, y cada producto tiene su **descripción opcional** (app: campo debajo de cada producto agregado; bot: después de *LISTO*). En el PDF va debajo del nombre del producto.
- [x] (2026-12-10) Bot: **nombre, RUC/cédula, dirección y correo (opcional) del cliente en un solo mensaje** (uno por línea, o separados por comas; acepta etiquetas como "RUC:" o "Correo:").
- [x] (2026-12-10) Bot: pide nombre y correo del asesor la primera vez y los recuerda por contacto (*MIS DATOS* para cambiarlos).
- [x] (2026-12-14) **Página web reorganizada**: (1) Empresa y asesor, (2) Datos del cliente con teléfono, (3) Detalle con fecha de emisión y validez editables y forma de pago, (4) Productos, (5) Observaciones y términos y condiciones, (6) Previsualización. El PDF y el historial incluyen los campos nuevos. (Los números de card de los puntos anteriores son de la distribución vieja.)
- [x] (2026-12-14) Bot: teléfono del cliente, términos y condiciones, y *FECHAS* para cambiar la emisión o la validez. Detalle en [Plan-bot.md](Plan-bot.md).
- [x] (2026-12-10) Validez 30 días y fechas/hora en zona de Ecuador (`dd/mm/aaaa`).

**Aceptación:** el PDF se ve bien en celular y al imprimir en A4; se puede compartir por WhatsApp desde Android.

## Bot de WhatsApp (completo)

Detalle en [PLAN_CHATWOOT.md](PLAN_CHATWOOT.md) y MEMORY.md.

- [x] (2026-12-08) Servidor `bot/` (Node 24 + `tsx`, SQLite) con los canales **Meta directo** y **Chatwoot**; usa la misma configuración, cálculos y plantilla de PDF que la app.
- [x] (2026-12-09) Prueba de punta a punta aprobada: Meta → Chatwoot en Docker → bot → texto y PDF → `ASESOR`.
- [x] (2026-12-10) Elegir empresa al empezar; productos por nombre o código desde las listas CSV.
- [x] (2026-12-10) Flujo: empresa → productos → **DESCRIBIR** → descripción por producto (varias en un mensaje, una por línea) → observación → datos del cliente en un solo mensaje → asesor (solo la primera vez) → resumen → **SÍ** → PDF.
- [x] (2026-12-10) Palabras clave en negrita con `**` (Chatwoot las convierte; en Meta directo las convierte el bot).
- [x] Pruebas automáticas de la conversación y de los canales (`pnpm test`), y simulador en consola (`pnpm bot:probar`).

## Fase 5 — PWA → pasa a la v2

Decisión del 2026-12-11: la v1 se publica como página web normal (se abre desde el navegador del celular). Las tareas de la PWA están en "Para la v2" al final.

## Fase 6 — Historial en la página web (bot + web)

Pedido del usuario (2026-12-14): la página web muestra **todas** las cotizaciones, las del bot y las de la propia página, y un **panel lateral** permite escoger entre hacer una cotización y revisar el historial. El historial común vive en el servidor del bot (SQLite).

- [x] (2026-12-14) Panel lateral con **Nueva cotización** e **Historial** (en celular se abre con el botón ☰). Cambiar de sección no borra la cotización que se está llenando.
- [x] (2026-12-14) Servidor: API del historial (`/api/cotizaciones`) para listar, ver el detalle y registrar las de la web, protegida con una clave (`CLAVE_HISTORIAL`).
- [x] (2026-12-14) La web registra cada cotización que genera. Si no hay conexión o falta la clave, queda pendiente en el dispositivo y se sube después.
- [x] (2026-12-14) Lista con búsqueda por cliente / número / vendedor y filtros por empresa y por origen (bot o web).
- [x] (2026-12-14) Detalle de una cotización: ver la hoja y volver a descargar o compartir su PDF; en las del bot, enlace a la conversación de Chatwoot.
- [ ] Duplicar una cotización como base para una nueva.

**Aceptación:** una cotización hecha por el bot y otra hecha en la web aparecen en la misma lista desde cualquier dispositivo con la clave, y se puede volver a sacar su PDF.

## Fase 7 — Salida a producción (en curso desde el 2026-12-14)

Con las cuentas de la empresa (Raume era solo para pruebas). Camino: **WhatsApp → Meta → Chatwoot propio → bot**. Lo usan solo los vendedores y una persona revisa o interviene desde Chatwoot. Detalle de Chatwoot en [PLAN_CHATWOOT.md](PLAN_CHATWOOT.md).

**Preparación**
- [x] Unir la rama `docs/plan-chatwoot` a `main` (app web nueva + bot).
- [x] (2026-12-14) Decidir el canal del bot: **Chatwoot propio** (hace falta bandeja para revisar, intervenir y ver el historial).
- [ ] Definir servidor (VPS, mín. 4 GB de RAM) y dominio, a nombre de la empresa.
- [ ] Definir el número de WhatsApp de producción.

**Meta de la empresa**
- [ ] Portafolio de la empresa con al menos 2 administradores; iniciar la verificación del negocio.
- [ ] App nueva con el caso de uso WhatsApp, número verificado y método de pago.
- [ ] Usuario del sistema con token sin vencimiento. Claves en un gestor de contraseñas, nunca en el repo.

**Servidor**
- [ ] Chatwoot con Docker, HTTPS y dominio fijo; usuarios para quienes revisan.
- [ ] Bot con Docker (`bot/Dockerfile`), su `bot/.env` de producción y reinicio automático.
- [ ] Bandeja de WhatsApp en Chatwoot con el número de producción y el bot "Cotizador" asignado.
- [ ] Copia de seguridad diaria de Chatwoot (base y adjuntos) y de los datos del bot, con una restauración probada.

**Historial (obligatorio antes de salir)**
- [x] (2026-12-14) Ampliar el registro de cotizaciones del bot: además de número, fecha, empresa, totales y conversación, guarda el **vendedor, el cliente, los productos** y la observación.
- [x] (2026-12-14) Consultar ese registro de forma sencilla, sin entrar al servidor: sección **Historial** de la página web (Fase 6), con enlace a la conversación de Chatwoot.
- [ ] Comprobar que las conversaciones completas, con sus PDF, se pueden buscar y leer en Chatwoot desde la computadora y el celular.

**App web**
- [ ] Historial en producción: `CLAVE_HISTORIAL` en el `bot/.env`, `ORIGEN_WEB` con la dirección de la página y, si está en otro dominio, compilar la web con `VITE_URL_SERVIDOR`. Repartir la clave a los vendedores.
- [ ] Desplegar en hosting estático con HTTPS (Vercel, Netlify o Cloudflare Pages, por definir). HTTPS hace falta para el menú Compartir del celular.

**Pruebas y entrega**
- [ ] Cotización completa por el bot desde el celular de un vendedor, con el PDF correcto.
- [ ] Una persona interviene desde Chatwoot: el bot se calla, la respuesta llega a WhatsApp y después el bot vuelve a atender.
- [ ] Probar la app web en al menos un Android y un iPhone reales: generar el PDF y compartirlo por WhatsApp y por correo.
- [ ] README con instrucciones de uso, cómo agregar una empresa y cómo actualizar precios (hoy `README.md` es el de la plantilla de Vite).

**Aceptación:** URL pública con HTTPS donde los usuarios del grupo generan cotizaciones; el bot responde en el número de producción; y quien revisa puede ver, sin ayuda técnica, qué cotizó el bot, para quién y con qué conversación.

## Fase 8 — IA para interpretar los mensajes (adelantada el 2026-12-14)

Objetivo: que haya los menos fallos posibles al armar las cotizaciones. Reglas en AGENTS.md §4 "Producción e historial".

- [ ] Juntar del historial los mensajes reales que el bot entendió mal, para usarlos como casos de prueba (sin datos reales de clientes en el repo).
- [x] Elegir el modelo y proveedor, y aprobar qué datos se le envían (Haiku 5.5; sin cédula/RUC, teléfonos ni correos).
- [ ] Poner la clave en `bot/.env`, medir la IA real (`pnpm bot:probar-ia`) y estimar el costo mensual.
- [x] La IA convierte el mensaje en productos, cantidades y datos; el código los valida contra la lista de precios.
- [x] Si la IA falla, tarda o no está segura: usar la interpretación por reglas o preguntar al vendedor.
- [x] Guardar qué interpretó la IA (tabla `consultas_ia`).
- [ ] Ver esas interpretaciones desde una pantalla.

**Aceptación:** con los mismos casos de prueba, comete menos errores que la interpretación por reglas y nunca cotiza un producto o precio que no está en la lista.

## Por confirmar con el negocio (no impide desplegar)

- [ ] Datos que faltan (descripción corta, correo general, teléfono de Positronics, prefijos `DC`/`PS`) — ver pendientes en MEMORY.md.
- [ ] Numeración (¿formato del sistema `DUO-0088`?) y texto de condiciones por empresa — ver MEMORY.md.
- [ ] (Si el negocio lo pide) pasaporte y observaciones del cliente.
- [ ] (Si el negocio lo pide) productos que no están en la lista, escribiendo nombre y precio a mano.

## Para la v2

- PWA (antes Fase 5): `vite-plugin-pwa` (manifest + service worker, `registerType: 'autoUpdate'`); íconos 192×192, 512×512, maskable, `apple-touch-icon` 180×180 y favicon; metas para iOS; funcionamiento sin conexión (precache de la app, logos y fuentes); aviso "Instalar app" en Android e instrucciones para iPhone. Aceptación: se agrega al inicio, abre a pantalla completa y genera un PDF en modo avión.
- Servidor para la app web: numeración compartida entre dispositivos.
