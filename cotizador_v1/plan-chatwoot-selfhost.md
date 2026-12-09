# Plan: probar el bot con Chatwoot instalado en la PC (self-hosted)

Plan de trabajo para probar el bot de cotizaciones (`servidor/`) con un **Chatwoot propio, gratis**, instalado con Docker en la PC de desarrollo. Marcar `[x]` al completar cada paso.

Contexto: en Chatwoot Cloud el bot recibía mensajes, pero no podía responder porque la cuenta no tiene plan y la API devuelve **403 `API access is not enabled for this account`** (detalle en [MEMORY.md](MEMORY.md)). En un Chatwoot instalado por nosotros la API no tiene esa restricción.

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
| Código del bot | Rama `docs/plan-chatwoot` | Todavía no está en `main`. |

---

## Paso 1: Levantar Chatwoot en Docker

- [x] Abrir Docker Desktop y comprobar que `docker info` responde.
- [x] Crear una carpeta **fuera del repo**: `C:\Users\Personal\Documents\Trabajo\GrupoCave\chatwoot-local\`.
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
- [ ] Abrir `http://localhost:3000` y crear la cuenta de administrador (solo para pruebas).

**Listo cuando:** se puede entrar a Chatwoot en `localhost:3000` y la cuenta está creada.

## Paso 2: Crear el Agent Bot y configurar el bot

- [ ] Abrir el código del bot de la rama `docs/plan-chatwoot`, en un worktree aparte (`git worktree add ..\cotizador_bot docs/plan-chatwoot`) para no mezclarlo con `main`, y correr `pnpm install`.
- [ ] Generar `CLAVE_RUTA_WEBHOOK`: aleatoria, de 32 caracteres o más.
- [ ] En Chatwoot: Ajustes → Bots (o Super Admin → Agent Bots) → crear **"Cotizador"** con el webhook
  `http://host.docker.internal:3001/webhooks/chatwoot/<CLAVE_RUTA_WEBHOOK>`.
- [ ] Copiar el token de acceso del bot.
- [ ] En `servidor/.env` del worktree:
  - `CHATWOOT_URL=http://localhost:3000`
  - `CHATWOOT_ACCOUNT_ID=<id de la URL /app/accounts/<id>>`
  - `CHATWOOT_BOT_TOKEN=<token>`
  - `CLAVE_RUTA_WEBHOOK=<clave>`
  - Dejar los datos de WhatsApp directo como están (los dos canales pueden estar activos a la vez).
- [ ] Arrancar el bot (`pnpm servidor:dev`) y comprobar `GET http://localhost:3001/salud`.

**Riesgo:** algunas versiones de Chatwoot bloquean webhooks hacia direcciones internas (protección SSRF). Si el bot no recibe nada, usar en el webhook una URL pública del bot con su propio túnel: `cloudflared tunnel --url http://localhost:3001`.

## Paso 3: Primera prueba sin Meta (bandeja de sitio web)

- [ ] Crear una bandeja **Sitio web** (Website) en Chatwoot y asignarle el bot "Cotizador" (Ajustes → Bandejas → la bandeja → Bot).
- [ ] Abrir el chat de prueba del widget y escribir como cliente: `2 roll-up`, `LISTO`, nombre de prueba, `CONSUMIDOR FINAL`, dirección, `SÍ`.
- [ ] Comprobar:
  - [ ] El bot responde (ya **no** aparece el 403).
  - [ ] Llega el PDF como archivo adjunto.
  - [ ] `ASESOR` deja la conversación en "Abiertas" con una nota privada del bot.
- [ ] Revisar los logs del bot y de `sidekiq` por si hay errores.

**Listo cuando:** la conversación completa funciona en el widget. Con esto queda probado que el código del bot y la API de Chatwoot funcionan juntos.

## Paso 4: Exponer Chatwoot con un túnel

- [ ] `cloudflared tunnel --url http://localhost:3000` y anotar la URL `https://….trycloudflare.com`.
- [ ] Cambiar `FRONTEND_URL` en el `.env` de Chatwoot por esa URL y reiniciar: `docker compose up -d`.
- [ ] Comprobar que Chatwoot abre bien desde la URL del túnel.

**Ojo:** la URL del túnel rápido **cambia cada vez que se reinicia**. Entonces hay que repetir este paso y el paso 5. Si hay un dominio en Cloudflare, conviene un túnel con nombre y dirección fija.

## Paso 5: Bandeja de WhatsApp con el número de prueba de Meta

> **Pedir confirmación al usuario antes de este paso**: cambia a dónde Meta envía los mensajes del número de prueba (hoy van directo al bot).

- [ ] En Chatwoot: Ajustes → Bandejas → **WhatsApp → WhatsApp Cloud**, con:
  - El número (+1 555 158 4194).
  - El Phone number ID.
  - El ID de la cuenta de WhatsApp Business (WABA).
  - El token de Meta (los mismos datos que ya usa `servidor/.env`).
- [ ] Anotar la URL del webhook y el token de verificación que muestra Chatwoot. La URL tiene la forma `<FRONTEND_URL>/webhooks/whatsapp/+15551584194`.
- [ ] Apuntar el webhook **solo de ese número** (override por número) a Chatwoot:
  - Hoy `pnpm bot:conectar-meta` siempre usa `/webhooks/whatsapp` y el token de verificación del bot.
  - Opción A: agregarle al script la URL completa y el token de verificación como argumentos (cambio pequeño en `conectar-webhook-meta.ts`).
  - Opción B: hacerlo a mano en Meta for Developers.
- [ ] Asignar el bot "Cotizador" a la bandeja de WhatsApp.
- [ ] Mientras tanto, el canal directo del bot (`/webhooks/whatsapp`) se queda sin mensajes de ese número. Es normal.

## Paso 6: Prueba completa por WhatsApp

- [ ] Desde un celular que esté en la lista de destinatarios permitidos del número de prueba, repetir la conversación del paso 3.
- [ ] Comprobar:
  - [ ] Las respuestas llegan a WhatsApp.
  - [ ] **El PDF llega como documento en WhatsApp.** Esto depende de que `FRONTEND_URL` sea la URL pública del túnel.
  - [ ] `ASESOR` deja la conversación visible para una persona en Chatwoot, y esa persona puede responder desde Chatwoot.
- [ ] Revisar los logs de Chatwoot (`rails`, `sidekiq`) y del bot.

**Listo cuando:** el flujo completo funciona por WhatsApp a través de Chatwoot propio.

## Paso 7: Cerrar la prueba

- [ ] Decidir con el usuario qué queda:
  - **a)** Volver al canal directo: el webhook del número de prueba apunta otra vez al bot (`pnpm bot:conectar-meta <url>`).
  - **b)** Dejar el número de prueba en Chatwoot propio.
- [ ] Apagar Chatwoot cuando no se use (`docker compose stop`) para liberar RAM.
- [ ] Anotar en [MEMORY.md](MEMORY.md) el resultado y las decisiones (con fecha). Si cambió algo del bot, actualizar `servidor/README.md`.

## Después (fuera de esta prueba)

- **Servidor siempre encendido:** pasar el mismo `docker-compose` a **Oracle Cloud Always Free** (ARM, hasta 24 GB de RAM), con un dominio propio y HTTPS (Caddy o túnel con nombre). También desplegar ahí el bot (`servidor/Dockerfile`).
- **Número real de Raume:** pasarlo a Chatwoot propio solo cuando la prueba esté aprobada y el negocio lo decida (pendiente en MEMORY.md). Implica mover su bandeja desde Chatwoot Cloud.
- **Respaldos:** volumen de Postgres de Chatwoot y volumen `cotizador-datos` del bot.
