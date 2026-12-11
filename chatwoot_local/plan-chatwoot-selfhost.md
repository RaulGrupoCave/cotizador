# Plan: probar el bot con Chatwoot instalado en la PC (self-hosted)

Plan de trabajo para probar el bot de cotizaciones (`cotizador/bot/`) con un **Chatwoot propio, gratis**, instalado con Docker en la PC de desarrollo. Marcar `[x]` al completar cada paso.

Contexto: en Chatwoot Cloud el bot recibía mensajes, pero no podía responder porque la cuenta no tiene plan y la API devuelve **403 `API access is not enabled for this account`** (detalle en [MEMORY.md](../cotizador/MEMORY.md)). En un Chatwoot instalado por nosotros la API no tiene esa restricción.

## Objetivo

Que un cliente escriba por WhatsApp (número de prueba de Meta) y la conversación siga este camino:
**Meta → Chatwoot propio → Agent Bot "Cotizador" → bot responde con texto y PDF → `ASESOR` pasa la conversación a una persona en Chatwoot.**

## Reglas para esta prueba

- **No tocar** el número de Raume (+593 98 573 6875), su bandeja en Chatwoot Cloud ni el webhook de la app de Meta "PRUEBA AUTOMATICA". Solo se usa el **número de prueba de Meta** (+1 555 158 4194).
- Nada de esto va al repositorio: claves, `.env`, base de datos de Chatwoot ni datos de clientes. Chatwoot se instala **fuera** del repo.
- Solo datos de prueba. No escribir datos reales de clientes.
- Chatwoot solo escucha en `127.0.0.1`. Hacia internet solo sale lo que pasa por el túnel de Cloudflare.

## Cómo queda armado

```
Celular (WhatsApp) ──► Meta Cloud API ──► túnel Cloudflare ──► Chatwoot (localhost:3000, Docker)
                                                                     │  webhook del Agent Bot
                                                                     ▼
                                                     Bot (localhost:3001, pnpm servidor:dev)
                                                                     │  API de Chatwoot (token del bot)
                                                                     └──► Chatwoot ──► Meta ──► Celular
```

- Chatwoot llama al bot por `http://host.docker.internal:3001` (dentro de la misma PC, **sin túnel**).
- El bot llama a Chatwoot por `http://localhost:3000`.
- El túnel solo hace falta para que **Meta** llegue a Chatwoot y para que WhatsApp **descargue el PDF** (Chatwoot le da a Meta un link a `FRONTEND_URL`).

## Requisitos (revisados el 2026-12-08)

| Recurso | En la PC | Nota |
|---|---|---|
| RAM | 7,3 GB | Chatwoot usa unos 3–4 GB. Cerrar programas pesados durante la prueba. |
| CPU | 12 hilos | Suficiente. |
| Disco libre | 96 GB | Las imágenes de Docker ocupan unos 2–3 GB. |
| Docker Desktop | Instalado (29.7.2), apagado | Usa WSL2. Hay que abrirlo antes de empezar. |
| cloudflared | Instalado | Para el túnel. |
| Código del bot | `main` (`cotizador/bot/`) | Unido a `main` el 2026-12-11. |

---

## Paso 1: Levantar Chatwoot en Docker

- [x] Abrir Docker Desktop y comprobar que `docker info` responde.
- [x] Crear una carpeta **fuera del repo**: `C:\Users\Personal\Documents\Trabajo\GrupoCave\chatwoot-local\`. *(2026-12-11: ahora es `bots_whatsapp\chatwoot_local\`, dentro del repo; el `.env` sigue fuera de git.)*
- [x] Crear el `docker-compose.yml` a partir del oficial de Chatwoot, con estos servicios:
  - `rails` (`chatwoot/chatwoot:latest`), publicado solo en `127.0.0.1:3000`.
  - `sidekiq`: misma imagen, procesa los trabajos en segundo plano (envío a WhatsApp, webhooks).
  - `postgres` (`pgvector/pgvector:pg16`; Chatwoot 4 necesita pgvector).
  - `redis` (`redis:alpine`, con contraseña).
- [x] Crear el `.env` de Chatwoot con:
  - `SECRET_KEY_BASE` aleatorio.
  - `FRONTEND_URL=http://localhost:3000` (se cambia en el paso 5).
  - `RAILS_ENV=production`, `INSTALLATION_ENV=docker`, `ENABLE_ACCOUNT_SIGNUP=false`.
  - Contraseñas de Postgres y Redis.
  - `ACTIVE_STORAGE_SERVICE=local`.
- [x] Preparar la base de datos: `docker compose run --rm rails bundle exec rails db:chatwoot_prepare`.
- [x] Levantar todo: `docker compose up -d`. Revisar `docker compose ps` y los logs.
- [x] Abrir `http://localhost:3000` y crear la cuenta de administrador (solo para pruebas).

**Listo cuando:** se puede entrar a Chatwoot en `localhost:3000` y la cuenta está creada.

## Paso 2: Crear el Agent Bot y configurar el bot

- [x] Abrir el código del bot de la rama `docs/plan-chatwoot` en un worktree aparte, para no mezclarlo con `main`, y correr `pnpm install`. Se usó el worktree que ya existía: `..\cotizador-bot-whatsapp`.
- [x] Generar `CLAVE_RUTA_WEBHOOK`: aleatoria, de 32 caracteres o más.
- [x] En Chatwoot: Ajustes → Bots (o Super Admin → Agent Bots) → crear **"Cotizador"** con el webhook
  `http://host.docker.internal:3001/webhooks/chatwoot/<CLAVE_RUTA_WEBHOOK>`.
- [x] Copiar el token de acceso del bot. (Bot creado con `rails runner` en el contenedor: cuenta 3, Agent Bot id 1.)
- [x] En `cotizador/bot/.env` del worktree:
  - `CHATWOOT_URL=http://localhost:3000`
  - `CHATWOOT_ACCOUNT_ID=<id de la URL /app/accounts/<id>>`
  - `CHATWOOT_BOT_TOKEN=<token>`
  - `CLAVE_RUTA_WEBHOOK=<clave>`
  - Dejar los datos de WhatsApp directo como están (los dos canales pueden estar activos a la vez).
- [x] Arrancar el bot (`pnpm servidor:dev` desde `cotizador/`) y comprobar `GET http://localhost:3001/salud`.

**Riesgo (pasó, 2026-12-09):** Chatwoot bloquea webhooks hacia direcciones internas (protección SSRF): `Hostname 'host.docker.internal' has no public ip addresses`. Se resolvió así, sin túnel para el bot:
- `SAFE_FETCH_ALLOW_PRIVATE_NETWORK=true` en el `.env` de Chatwoot (decisión del usuario: solo pruebas locales).
- En `docker-compose.yml`, `extra_hosts` con IPv4 fija (`host.docker.internal:192.168.65.254`). Con `host-gateway` también entraba una IPv6 que no responde (`Network unreachable`).

## Paso 3: Primera prueba sin Meta (bandeja de sitio web)

- [x] Crear una bandeja **Sitio web** (Website) en Chatwoot y asignarle el bot "Cotizador" (Ajustes → Bandejas → la bandeja → Bot). Bandeja "Prueba Web" (id 1), creada con `rails runner`.
- [x] Abrir el chat de prueba del widget y escribir como cliente: `2 roll-up`, `LISTO`, nombre de prueba, `CONSUMIDOR FINAL`, dirección, `SÍ`. Widget directo: `http://localhost:3000/widget?website_token=<token de la bandeja>`.
- [x] Comprobar:
  - [x] El bot responde (ya **no** aparece el 403).
  - [x] Llega el PDF como archivo adjunto.
  - [x] `ASESOR` deja la conversación en "Abiertas" con una nota privada del bot.
- [x] Revisar los logs del bot y de `sidekiq` por si hay errores.

**Listo cuando:** la conversación completa funciona en el widget. Con esto queda probado que el código del bot y la API de Chatwoot funcionan juntos.

## Paso 4: Exponer Chatwoot con un túnel

- [x] `cloudflared tunnel --url http://localhost:3000` y anotar la URL `https://….trycloudflare.com`. (2026-12-09: `https://ease-called-physics-fun.trycloudflare.com`.)
- [x] Cambiar `FRONTEND_URL` en el `.env` de Chatwoot por esa URL y reiniciar: `docker compose up -d`.
- [x] Comprobar que Chatwoot abre bien desde la URL del túnel.

**Ojo:** la URL del túnel rápido **cambia cada vez que se reinicia**. Entonces hay que repetir este paso y el paso 5. Si hay un dominio en Cloudflare, conviene un túnel con nombre y dirección fija.

## Paso 5: Bandeja de WhatsApp con el número de prueba de Meta

> **Pedir confirmación al usuario antes de este paso**: cambia a dónde Meta envía los mensajes del número de prueba (hoy van directo al bot).

- [x] En Chatwoot: Ajustes → Bandejas → **WhatsApp → WhatsApp Cloud**, con: (2026-12-09: bandeja "Cotizador bot pruebas", id 2, creada por el usuario con token permanente y clave secreta de la app.)
  - El número (+1 555 158 4194).
  - El Phone number ID.
  - El ID de la cuenta de WhatsApp Business (WABA).
  - El token de Meta (los mismos datos que ya usa `cotizador/bot/.env`).
- [x] Anotar la URL del webhook y el token de verificación que muestra Chatwoot. La URL tiene la forma `<FRONTEND_URL>/webhooks/whatsapp/+15551584194`.
- [x] Antes: conseguir un token de Meta **que no venza** (usuario del sistema). El token temporal de `cotizador/bot/.env` venció el 2026-12-08 a las 14:00 PST.
- [x] Apuntar el webhook **solo de ese número** (override por número) a Chatwoot:
  - **Chatwoot lo hace solo** al crear la bandeja (revisado el 2026-12-09 en `Channel::Whatsapp#setup_webhooks`). Suscribe la app al WABA y pone el override del número en `<FRONTEND_URL>/webhooks/whatsapp/+15551584194`. Ya no hace falta cambiar `conectar-webhook-meta.ts` ni hacerlo a mano.
  - Por eso `FRONTEND_URL` ya tiene que ser la URL del túnel (paso 4) al crear la bandeja: Meta verifica la URL. Si falla, Chatwoot solo lo anota en el log y pide reautorizar.
  - Si se borra la bandeja, Chatwoot solo limpia el override de ese número. No toca el WABA, ni el número de Raume, ni el webhook de la app.
  - Comprobado en Meta: el override del número apunta al túnel, y el webhook de la app sigue en Chatwoot Cloud (Raume). La pantalla de estado de Chatwoot da error 500 porque consultar el WABA tarda unos 16 s y Chatwoot corta a los 15 s. No afecta.
  - **No correr `pnpm bot:conectar-meta` mientras dure la prueba**: le quitaría el número a Chatwoot. Un número solo manda sus mensajes a un lugar.
- [x] Asignar el bot "Cotizador" a la bandeja de WhatsApp.
- [ ] Mientras tanto, el canal directo del bot (`/webhooks/whatsapp`) se queda sin mensajes de ese número. Es normal.

## Paso 6: Prueba completa por WhatsApp

- [x] Desde un celular que esté en la lista de destinatarios permitidos del número de prueba, repetir la conversación del paso 3.
- [x] Comprobar:
  - [x] Las respuestas llegan a WhatsApp. (2026-12-09: 3 cotizaciones, DuoPrint y TechLed; todos los mensajes con estado "leído".)
  - [x] **El PDF llega como documento en WhatsApp.** Esto depende de que `FRONTEND_URL` sea la URL pública del túnel.
  - [x] `ASESOR` deja la conversación visible para una persona en Chatwoot, y esa persona puede responder desde Chatwoot. (2026-12-09: pasó a "Abiertas" con nota privada; la respuesta del agente llegó a WhatsApp como "leído".)
- [x] Revisar los logs de Chatwoot (`rails`, `sidekiq`) y del bot.

**Listo cuando:** el flujo completo funciona por WhatsApp a través de Chatwoot propio.

## Paso 7: Cerrar la prueba

- [ ] Decidir con el usuario qué queda:
  - **a)** Volver al canal directo: el webhook del número de prueba apunta otra vez al bot (`pnpm bot:conectar-meta <url>`).
  - **b)** Dejar el número de prueba en Chatwoot propio.
- [ ] Apagar Chatwoot cuando no se use (`docker compose stop`) para liberar RAM.
- [ ] Anotar en [MEMORY.md](../cotizador/MEMORY.md) el resultado y las decisiones (con fecha). Si cambió algo del bot, actualizar `cotizador/bot/README.md`.

## Después (fuera de esta prueba)

- **Servidor siempre encendido:** pasar el mismo `docker-compose` a **Oracle Cloud Always Free** (ARM, hasta 24 GB de RAM), con un dominio propio y HTTPS (Caddy o túnel con nombre). También desplegar ahí el bot (`cotizador/bot/Dockerfile`).
- **Número real de Raume:** pasarlo a Chatwoot propio solo cuando la prueba esté aprobada y el negocio lo decida (pendiente en MEMORY.md). Implica mover su bandeja desde Chatwoot Cloud.
- **Respaldos:** volumen de Postgres de Chatwoot y volumen `cotizador-datos` del bot.
