# PLAN.md — Cotizador v1

Plan de trabajo de la **primera versión**. Marcar `[x]` al completar cada tarea.
Lineamientos en [AGENTS.md](AGENTS.md); decisiones y contexto en [MEMORY.md](MEMORY.md).
Bot de cotizaciones por WhatsApp (fuera del alcance original de la v1; Meta directo o Chatwoot): [PLAN_CHATWOOT.md](PLAN_CHATWOOT.md). Usa la misma configuración, cálculos y plantilla de PDF que la app.

> El código del bot, las 4 empresas y el PDF nuevo ya están en `main` (unidos el 2026-12-11). Desde el 2026-12-11 el cotizador está separado en `web/`, `bot/` y `nucleo/` (ver AGENTS.md §3).

> **Estado (2026-12-11): la app web y el bot de WhatsApp están completos para la v1. Solo falta el despliegue (Fase 7).**
> Quedan sin marcar el historial (Fase 6) y el autocompletar clientes (Fase 2), y los puntos que dependen de una respuesta del negocio (abajo, "Por confirmar con el negocio"); ninguno impide desplegar. La PWA pasó a la v2.

## Objetivo de la v1

Una app web pensada para el celular donde el usuario escoge la empresa emisora, ingresa los datos del cliente, agrega productos con los precios de esa empresa y genera un **PDF de cotización** (mismo diseño que el sistema de cotizaciones del grupo) que puede descargar o compartir. Además, un **bot de WhatsApp** que arma la misma cotización conversando y manda el mismo PDF.

## Flujo del usuario

```
[Inicio] → [1. Escoger empresa] → [2. Datos del cliente] → [3. Productos / cantidades / descripción]
        → [4. Asesor, pago y observación] → [5. Previsualización y totales]
        → [6. Generar PDF: descargar / compartir]
                                         ↓
                                  [Historial en el dispositivo]
```

## Fuera de alcance en v1

- Backend, base de datos en la nube, sincronización entre dispositivos.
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
- [x] (2026-12-10) **Descripción** general y opcional de la cotización (app web: card 3; bot: después del correo), en el PDF debajo de los totales. *(Renombrada a **Observación** el mismo día, ver abajo.)*
- [x] (2026-12-10) PDF y previsualización: **datos de la empresa a la derecha del logo**, a la misma altura (antes iban debajo).
- [x] (2026-12-10) La descripción general pasa a llamarse **Observación**, y cada producto tiene su **descripción opcional** (app: campo debajo de cada producto agregado; bot: después de *LISTO*). En el PDF va debajo del nombre del producto.
- [x] (2026-12-10) Bot: **nombre, RUC/cédula, dirección y correo (opcional) del cliente en un solo mensaje** (uno por línea, o separados por comas; acepta etiquetas como "RUC:" o "Correo:").
- [x] (2026-12-10) Bot: pide nombre y correo del asesor la primera vez y los recuerda por contacto (*MIS DATOS* para cambiarlos).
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

## Fase 6 — Historial

- [ ] Guardar cada cotización generada en IndexedDB (empresa, número, fecha, cliente, ítems, totales).
- [ ] Lista de cotizaciones con búsqueda por cliente / número y filtro por empresa.
- [ ] Volver a generar/compartir el PDF de una cotización anterior.
- [ ] Duplicar una cotización como base para una nueva.

**Aceptación:** las cotizaciones siguen disponibles después de cerrar y abrir la app.

## Fase 7 — Despliegue y entrega (lo único que falta para la v1)

- [x] Unir la rama `docs/plan-chatwoot` a `main` (app web nueva + bot).
- [ ] Definir dónde se publica la app (dominio) y dónde se aloja el bot.
- [ ] **App web:** desplegar en hosting estático con HTTPS (Vercel, Netlify o Cloudflare Pages — por definir). HTTPS hace falta para el menú Compartir del celular.
- [ ] **Bot:** desplegar `bot/` (hay `bot/Dockerfile`) con su `bot/.env` (ver `.env.example`), HTTPS, reinicio automático y copia de seguridad de `bot/datos/`. Pasos de Meta/Chatwoot en [PLAN_CHATWOOT.md](PLAN_CHATWOOT.md).
- [ ] **Bot:** decidir el canal de producción (Chatwoot propio, Chatwoot Cloud con plan o Meta directo) y conectar el número real de WhatsApp. Ojo: el webhook del número de Raume hoy apunta a Chatwoot (ver MEMORY.md).
- [ ] Probar en al menos un Android y un iPhone reales: generar el PDF y compartirlo por WhatsApp y por correo; cotización completa por el bot.
- [ ] README con instrucciones de uso, cómo agregar una empresa y cómo actualizar precios (hoy `README.md` es el de la plantilla de Vite).

**Aceptación:** URL pública con HTTPS donde los usuarios del grupo generan cotizaciones, y el bot responde en el número de WhatsApp de producción.

## Por confirmar con el negocio (no impide desplegar)

- [ ] Datos que faltan (descripción corta, correo general, teléfono de Positronics, prefijos `DC`/`PS`) — ver pendientes en MEMORY.md.
- [ ] Numeración (¿formato del sistema `DUO-0088`?) y texto de condiciones por empresa — ver MEMORY.md.
- [ ] (Si el negocio lo pide) teléfono, pasaporte y observaciones del cliente.
- [ ] (Si el negocio lo pide) productos que no están en la lista, escribiendo nombre y precio a mano.

## Para la v2

- PWA (antes Fase 5): `vite-plugin-pwa` (manifest + service worker, `registerType: 'autoUpdate'`); íconos 192×192, 512×512, maskable, `apple-touch-icon` 180×180 y favicon; metas para iOS; funcionamiento sin conexión (precache de la app, logos y fuentes); aviso "Instalar app" en Android e instrucciones para iPhone. Aceptación: se agrega al inicio, abre a pantalla completa y genera un PDF en modo avión.
- Servidor para la app web: numeración e historial compartidos entre dispositivos.
