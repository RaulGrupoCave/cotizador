# PLAN_CHATWOOT.md — Cotizaciones por WhatsApp con Chatwoot

Plan para que un cliente escriba a un número de WhatsApp ("dame la cotización de 2 roll-ups para Ferretería López") y reciba como respuesta el **PDF de la cotización** generado con la misma lógica, precios y plantilla del Cotizador v1.
Marcar `[x]` al completar cada tarea. Lineamientos generales en [AGENTS.md](AGENTS.md); plan de la app web en [PLAN.md](PLAN.md); decisiones en [MEMORY.md](MEMORY.md).

> **Ojo:** esto sale del alcance de la v1 (PLAN.md dice "sin backend" y AGENTS.md dice que los datos del cliente no salen del dispositivo). Antes de empezar hay que aprobar las decisiones de la **Fase 0** y anotarlas en MEMORY.md.

> **Cambio 2026-12-08:** Chatwoot Cloud no permite la API sin plan activo. El servidor ahora también habla **directo con la WhatsApp Cloud API de Meta** (`bot/whatsapp.ts`, webhook `/webhooks/whatsapp`), sin Chatwoot. El canal Chatwoot sigue en el código y se activa con `CHATWOOT_URL`. Ver MEMORY.md.

## Arquitectura

```
Cliente (WhatsApp)
   │  "dame la cotización de ..."
   ▼
WhatsApp Cloud API (Meta) ──► Chatwoot (bandeja WhatsApp, Agent Bot asignado)
                                   │  webhook POST (message_created)
                                   ▼
                          bot/ (este repo, Node + TypeScript)
                            1. Verifica firma X-Chatwoot-Signature
                            2. IA extrae: empresa emisora, cliente, productos, cantidades
                            3. Busca precios en nucleo/src/config/precios (nunca la IA)
                            4. Valida cédula/RUC con nucleo/src/domain/validaciones
                            5. Pide lo que falte / confirma el resumen
                            6. Calcula con nucleo/src/domain/calculos
                            7. Genera PDF con nucleo/src/pdf/generarPdf
                            8. POST /messages con attachments[] = PDF
                                   │
                                   ▼
Chatwoot ──► WhatsApp ──► el cliente recibe el PDF
          (si algo falla o pide "asesor" → conversación pasa a un agente humano)
```

**Principios**

- Una sola fuente de verdad: el servidor **reutiliza** `nucleo/src/domain/`, `nucleo/src/config/` y la plantilla de `nucleo/src/pdf/`. No se duplican precios ni plantilla.
- La IA **solo interpreta el texto**; los precios, totales e IVA salen siempre de la configuración y de `calculos.ts`.
- Siempre se muestra un **resumen y se pide confirmación** antes de generar el PDF.
- Costos de WhatsApp: solo respondemos (el cliente inicia), 1.000 respuestas gratis al mes por número; luego ≈ US$0,0113 por mensaje en Ecuador. Enviar el PDF con el texto como pie, en un solo mensaje.

---

## Parte A — Crear y configurar Chatwoot y WhatsApp

### Fase A1 — Cuenta de Meta y número de WhatsApp

- [ ] Crear (o usar) el **portafolio comercial** en business.facebook.com con datos reales del grupo (nombre, dirección, sitio web).
- [ ] **Verificar el negocio** en Meta (documentos de la empresa). Sin verificación el límite de mensajes es bajo.
- [ ] Conseguir un **número dedicado** que reciba SMS o llamada (sin menú IVR). Si ese número ya está en la app de WhatsApp, eliminar la cuenta de la app primero (la configuración manual **no** admite Coexistence).
- [ ] Crear una **app de Meta** (developers.facebook.com) con el caso de uso **WhatsApp** y asociarla al portafolio.
- [ ] En WhatsApp → API Setup: agregar el número, verificarlo y anotar **Phone Number ID** y **WhatsApp Business Account ID (WABA ID)**.
- [ ] Definir el **nombre visible** (display name) y esperar su aprobación.
- [ ] Crear un **usuario del sistema** (Business Settings → Users → System users), asignarle la app y la WABA con control total y generar un **token permanente** (sin vencimiento) con los permisos `whatsapp_business_management` y `whatsapp_business_messaging`. Guardarlo en un gestor de contraseñas, nunca en el repo.
- [ ] Agregar un **método de pago** en la WABA (se cobra después de las 1.000 respuestas gratis del mes).

**Aceptación:** el número aparece como "Conectado" en WhatsApp Manager y tenemos Phone Number ID, WABA ID y token permanente.

### Fase A2 — Instalar Chatwoot (auto-alojado)

Recomendado: **Chatwoot Community Edition en un VPS propio** (sin costo de licencia). Alternativa: Chatwoot Cloud plan Startups (US$19 por agente al mes) — en ese caso saltar a A3.

- [ ] Contratar un VPS (mín. 2 vCPU, **4 GB RAM**, 40 GB disco, Ubuntu LTS).
- [ ] Apuntar un subdominio, ej. `chat.<dominio>`, al VPS (registro DNS A).
- [ ] Instalar Docker y Docker Compose.
- [ ] Descargar el `docker-compose.yaml` y el `.env` de ejemplo oficiales de Chatwoot.
- [ ] Configurar `.env`: `FRONTEND_URL=https://chat.<dominio>`, `SECRET_KEY_BASE` (aleatorio), contraseñas de Postgres y Redis, `DEFAULT_LOCALE=es`, SMTP para correos de invitación, `ENABLE_ACCOUNT_SIGNUP=false`.
- [ ] Preparar la base: `docker compose run --rm rails bundle exec rails db:chatwoot_prepare`.
- [ ] Levantar: `docker compose up -d`.
- [ ] Poner **HTTPS** con un proxy inverso (Caddy o Nginx + Let's Encrypt). Meta exige HTTPS para el webhook.
- [ ] Crear la cuenta de administrador y la cuenta (organización) "Grupo Cave".
- [ ] Configurar **copias de seguridad** diarias de Postgres y del almacenamiento de adjuntos.

**Aceptación:** `https://chat.<dominio>` abre Chatwoot con candado HTTPS y se puede iniciar sesión.

### Fase A3 — Bandeja de WhatsApp en Chatwoot

- [ ] Settings → Inboxes → Add Inbox → WhatsApp → **WhatsApp Cloud** → enlace "manual setup flow".
- [ ] Ingresar Phone Number ID, WABA ID y el token permanente → "Verify details" → "Create inbox".
- [ ] Revisar que Chatwoot marque en verde: acceso al número, acceso a plantillas, callback del webhook y suscripción.
- [ ] Si el webhook no quedó configurado: copiar **Webhook URL** y **Verification Token** de la pestaña Configuration de la bandeja → Meta → WhatsApp → Configuration → "Verify and save" → suscribirse al campo **messages**.
- [ ] Agregar a los agentes (vendedores) que atenderán cuando el bot pase la conversación.
- [ ] Configurar horario de atención y mensaje fuera de horario (opcional).

**Aceptación:** un mensaje enviado desde un celular al número aparece en Chatwoot, y una respuesta escrita desde Chatwoot llega al celular.

### Fase A4 — Agent Bot

- [ ] Settings → Bots → **Add Bot**: nombre "Cotizador", avatar con el logo, **Webhook URL** = `https://cotizador-api.<dominio>/webhooks/chatwoot` (Parte B).
- [ ] Copiar el **token de acceso** del bot y el **secreto** de verificación de webhook. Guardarlos en el `.env` del servidor.
- [ ] En la bandeja de WhatsApp → **Bot Configuration** → elegir "Cotizador" → Save.
- [ ] Confirmar que las conversaciones nuevas quedan en estado **pending** (las atiende el bot) y que al pasar a **open** las ve un agente.

**Aceptación:** al escribir al número, el servidor recibe el evento `message_created` (visible en sus registros).

---

## Parte B — Cambios en la aplicación (`cotizador`)

### Fase 0 — Decisiones previas (anotar en MEMORY.md)

- [x] Aprobar que existe un **backend** (`bot/`) y que los datos del cliente que llegan por WhatsApp se procesan en el servidor (excepción a la regla "los datos no salen del dispositivo"). → Aprobado (2026-12-08).
- [x] Definir qué significa "para tal empresa": ¿la **empresa cliente** (a quién se cotiza)? Entonces, ¿cómo se elige la **emisora** (DuoPrint o TechLed)? Opciones: deducirla de los productos pedidos, preguntarla, o un número de WhatsApp por empresa. → Se **deduce de los productos** pedidos; si un producto existe en las dos empresas, el bot pregunta con opciones. Una cotización = una sola empresa.
- [x] Datos mínimos del cliente para cotizar por WhatsApp: nombre/razón social + cédula/RUC + dirección (como la app) o permitir "Consumidor final". → Igual que la app (nombre, cédula/RUC, dirección) y se acepta "CONSUMIDOR FINAL".
- [x] ¿El bot puede aplicar **precio especial**? Recomendado: **no**; el precio especial solo lo pone un vendedor. → No (por defecto, según la recomendación).
- [x] Numeración: el servidor tendrá su **propio consecutivo compartido**. ¿Prefijo distinto (ej. `DP-W-000001`) para no chocar con la numeración por dispositivo de la app? → Sí: `DP-B-000001` / `TL-B-000001` (hasta el 2026-12-14 era `-W-`) (por defecto, confirmar con el negocio).
- [x] Proveedor de IA para interpretar mensajes (recomendado: Claude Haiku, `claude-haiku-5-5`) y aviso de privacidad para el cliente. → **Sin IA por ahora** (decisión del usuario): interpretación por palabras clave sobre la lista de precios + preguntas paso a paso.
- [ ] Dónde se aloja el servidor (mismo VPS de Chatwoot recomendado) y su subdominio.

### Fase B1 — Preparar el código compartido

- [x] Separar en `generarPdf.ts` la **carga del logo** para que funcione en Node: recibir el logo como parámetro (o un "cargador" inyectado) en vez de usar `fetch` + `FileReader`. En navegador se sigue usando `fetch`; en servidor se lee de `nucleo/public/logos/` con `fs`.
- [x] Hacer que `generarPdfCotizacion` pueda devolver `ArrayBuffer`/`Uint8Array` además de `Blob` (`doc.output('arraybuffer')`). → `generarPdfBytes()`.
- [x] Mover la creación de `CotizacionLista` (hoy en la UI) a una función pura en `nucleo/src/domain/` (ej. `armarCotizacion(empresa, cliente, items, iva, precioEspecial?)`) para usarla en app y servidor. → `nucleo/src/domain/cotizacion.ts`.
- [x] Verificar que `nucleo/src/domain/`, `nucleo/src/config/` y `nucleo/src/domain/buscar.ts` no usan `window`, `document` ni `localStorage` (hoy no lo hacen).
- [x] Pruebas: generar un PDF en Node (Vitest) y comprobar que no falla y que el nombre de archivo cumple AGENTS.md.

**Aceptación:** `pnpm test`, `pnpm lint` y `pnpm build` pasan; la app web genera el mismo PDF que antes.

### Fase B2 — Servidor base (`bot/`)

- [x] Crear `bot/` en el repo (Node 22 + TypeScript, framework liviano como **Hono**), importando `nucleo/src/domain`, `nucleo/src/config` y `nucleo/src/pdf`. → Sin framework: `node:http` (2 rutas). Se ejecuta con `tsx`, Node 24.
- [x] Variables en `bot/.env` (y `.env.example` sin valores): `CHATWOOT_URL`, `CHATWOOT_ACCOUNT_ID`, `CHATWOOT_BOT_TOKEN`, `CHATWOOT_WEBHOOK_SECRET`, `ANTHROPIC_API_KEY`, `PUERTO`. Confirmar que `.env` está en `.gitignore`. (`ANTHROPIC_API_KEY` no se usa: sin IA).
- [x] Endpoint `POST /webhooks/chatwoot`:
  - [x] Leer el **cuerpo crudo** y verificar `X-Chatwoot-Signature` = `sha256=` + HMAC-SHA256(secreto, `"{X-Chatwoot-Timestamp}.{cuerpo}"`), comparación en tiempo constante; rechazar si el timestamp tiene más de 5 minutos.
  - [x] Procesar solo `event = message_created` con `message_type = incoming`; ignorar mensajes propios del bot y notas privadas. Además, solo conversaciones en estado `pending`.
  - [x] **Idempotencia**: guardar el `id` del mensaje y no procesarlo dos veces (Chatwoot puede reintentar).
  - [x] Responder `200` de inmediato y procesar en segundo plano (cola en memoria en v1).
- [x] Cliente de la API de Chatwoot (`bot/chatwoot.ts`):
  - [x] `enviarTexto(conversacionId, texto)`.
  - [x] `enviarPdf(conversacionId, texto, pdf, nombreArchivo)` → `POST /api/v1/accounts/{account}/conversations/{id}/messages` multipart con `content`, `message_type=outgoing`, `private=false`, `attachments[]`. Cabecera `Authorization: Bearer <token del bot>` (o `api_access_token` en versiones antiguas). Se usa la cabecera `api_access_token`.
  - [x] `pasarAHumano(conversacionId)` → cambiar estado a `open` + nota privada con el motivo.
- [x] Endpoint `GET /salud` para monitoreo.
- [x] Registros sin datos personales (AGENTS.md: no loguear datos del cliente).

**Aceptación:** al escribir "hola" al número, el bot responde un saludo fijo desde el servidor.

### Fase B3 — Entender el mensaje

- [ ] ~~`bot/interpretar.ts`: llamar a la IA~~ (no aplica por ahora: se decidió **sin IA**) con **salida estructurada** (tool use / JSON schema) que devuelva:
  `{ empresaEmisora?, cliente: { nombre?, identificacion?, direccion? }, items: [{ textoProducto, cantidad }], quiereAsesor: boolean }`.
- [ ] ~~Pasarle a la IA la **lista de productos**~~ (no aplica: sin IA) de cada empresa (código + nombre) para que elija **códigos existentes**; nunca precios.
- [x] Validar el resultado en el servidor: el código existe en `obtenerProductos()`, cantidad > 0, cédula/RUC con `esCedulaValida` / `esRucValido`.
- [x] Respaldo sin IA: si la IA falla, usar `filtrarProductos()` con el texto y, si no alcanza, pasar a humano. → Es el mecanismo principal (`bot/interpretar.ts`).
- [ ] Pruebas con frases reales de ejemplo (sin datos reales de clientes): "cotízame 3 m2 de lona para Ferretería López RUC …", "quiero 100 tarjetas", mensajes con errores de ortografía.

**Aceptación:** con 20 frases de prueba, el bot identifica bien productos y cantidades o pregunta lo que falta; nunca inventa un producto o precio.

### Fase B4 — Conversación paso a paso

- [x] Guardar un **borrador por conversación** (SQLite en `bot/datos/`, o atributos personalizados de la conversación en Chatwoot): empresa, cliente, ítems, estado. → SQLite (`node:sqlite`).
- [x] Si faltan datos, **preguntar uno por vez** ("¿Cuál es el RUC o cédula de Ferretería López?").
- [x] Si un producto es ambiguo, ofrecer opciones numeradas ("1) Lona impresa 2) Vinil adhesivo").
- [x] Mostrar **resumen con totales** (subtotal, IVA, total, de `calcularCotizacion`) y pedir confirmación: "Responde SÍ para generar el PDF".
- [x] Palabras clave: "asesor"/"humano" → pasar a humano; "cancelar" → borrar borrador; "nueva" → empezar otra cotización. Además "PRODUCTOS" muestra la lista de precios.
- [x] El borrador vence a las 24 h (coincide con la ventana de WhatsApp).

**Aceptación:** una cotización con datos incompletos se completa en ≤ 4 mensajes y nunca se genera sin confirmación.

### Fase B5 — Generar y enviar el PDF

- [x] Numeración consecutiva **en el servidor** por empresa (SQLite, transacción atómica) con el formato acordado en la Fase 0.
- [x] Armar la `CotizacionLista` con `armarCotizacion()` y generar el PDF con `generarPdfCotizacion()` (misma plantilla que la app).
- [x] Enviar el PDF con el mensaje como pie, en **un solo mensaje**: "Aquí está tu cotización DP-000123. Válida por 15 días."
- [x] Guardar el registro de la cotización (número, fecha, empresa, vendedor, cliente, productos, totales, id de conversación) para el historial.
- [x] Si el envío falla: reintentar una vez y, si sigue fallando, pasar a humano.

**Aceptación:** desde un celular, pedir una cotización y recibir el PDF correcto en WhatsApp en menos de 30 s.

### Fase B6 — Despliegue

- [x] `bot/Dockerfile` y servicio en el mismo `docker-compose` del VPS (o separado), detrás del mismo proxy HTTPS en `cotizador-api.<dominio>`. → `bot/Dockerfile` listo; falta agregarlo al `docker-compose` del VPS.
- [ ] Reinicio automático y registros rotativos.
- [ ] Copia de seguridad diaria de `bot/datos/` (numeración e historial).
- [ ] Al cambiar precios o empresas en `nucleo/src/config/`: volver a desplegar **la app web y el servidor**.
- [ ] Documentar en README cómo correr el servidor en local (con un túnel tipo `cloudflared` o `ngrok` para recibir el webhook) y cómo desplegarlo.

### Fase B7 — Pruebas y puesta en marcha

- [x] Pruebas unitarias: firma del webhook, idempotencia, interpretación (con IA simulada), flujo de conversación, numeración. → `bot/servidor.test.ts`.
- [ ] Prueba de punta a punta con un número de prueba de Meta.
- [ ] Prueba con 2–3 vendedores tomando conversaciones que el bot pasó a humano.
- [ ] Revisar en WhatsApp Manager el consumo de mensajes del primer mes.
- [ ] Actualizar PLAN.md (enlace a este plan) y MEMORY.md (decisiones de la Fase 0).

**Aceptación:** 10 cotizaciones reales seguidas sin intervención humana y con PDFs correctos.

---

## Riesgos y límites

- **Ventana de 24 h:** si el cliente deja de responder más de 24 h, el bot ya no puede escribirle sin plantilla; se le pide que escriba de nuevo.
- **Números normales de WhatsApp:** no se usan. Librerías no oficiales (Baileys, Evolution API) pueden hacer que Meta bloquee el número.
- **Calidad del número:** si muchos usuarios bloquean o reportan el número, Meta baja su límite; responder rápido y no enviar mensajes no pedidos.
- **Teléfono del cliente:** el webhook de Chatwoot no documenta el número de quien escribe; si se necesita, consultarlo en la API de contactos.
- **Precios desactualizados:** el bot usa los precios desplegados; cambiar precios requiere desplegar de nuevo.
