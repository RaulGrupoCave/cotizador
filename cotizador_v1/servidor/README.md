# Servidor del bot de cotizaciones por WhatsApp

Recibe los mensajes de WhatsApp a través del **Agent Bot** de Chatwoot, conversa paso a paso con el cliente y responde con el **PDF de la cotización** (misma lógica, precios y plantilla que la app web). Plan completo en [PLAN_CHATWOOT.md](../PLAN_CHATWOOT.md).

## Cómo conversa (sin IA)

1. El cliente escribe productos y cantidades: `2 roll-up, 3,5 m2 de lona` (también sirve el código, `DP-005 x 2`).
2. Si un producto es ambiguo, el bot ofrece opciones numeradas. La empresa emisora se deduce de los productos.
3. `LISTO` → pide nombre, cédula/RUC (o `CONSUMIDOR FINAL`) y dirección, uno por vez.
4. Muestra el resumen con totales y espera `SÍ` → envía el PDF con el texto como pie, en un solo mensaje.

Palabras clave en cualquier momento: `PRODUCTOS` (lista de precios), `ASESOR` (pasa a una persona), `CANCELAR`, `NUEVA`.

## Probar sin Chatwoot (simulador)

```powershell
pnpm bot:probar
```

Escribes como si fueras el cliente; los PDF quedan en `servidor/datos/pdfs/`.

## Canal WhatsApp directo (Meta, sin Chatwoot)

1. En Meta for Developers → app → WhatsApp → Configuración de la API: copia el token y el *Phone number ID* del número, y agrega tu celular a los destinatarios permitidos si es el número de prueba.
2. Llena `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET` (Configuración de la app → Básica) y `WHATSAPP_VERIFY_TOKEN` en `servidor/.env`.
3. Con el servidor y el túnel corriendo, apunta el webhook **solo de ese número** al servidor (no toca el webhook de la app que usa Chatwoot):

```powershell
pnpm bot:conectar-meta https://<url-del-tunel>
```

## Correr en local

```powershell
Copy-Item servidor/.env.example servidor/.env   # y llenar los valores
pnpm servidor:dev
```

Chatwoot tiene que poder llegar al webhook: exponer el puerto con un túnel y usar esa URL en el bot.

```powershell
cloudflared tunnel --url http://localhost:3001
```

Webhook del bot en Chatwoot: `https://<url-del-tunel>/webhooks/chatwoot/<CLAVE_RUTA_WEBHOOK>` (Chatwoot Cloud no da secreto de firma para bots, así que la clave en la URL protege el webhook). Si tu Chatwoot sí firma, usa `CHATWOOT_WEBHOOK_SECRET` y la URL sin clave. Monitoreo: `GET /salud`.

## Desplegar (Docker)

```powershell
docker build -f servidor/Dockerfile -t cotizador-bot .
```

```powershell
docker run -d --restart unless-stopped --env-file servidor/.env -v cotizador-datos:/app/datos -p 3001:3001 cotizador-bot
```

- Poner detrás del proxy HTTPS (`cotizador-api.<dominio>`).
- Respaldar a diario el volumen `cotizador-datos` (numeración e historial).
- Al cambiar precios o empresas en `src/config/`, volver a desplegar **la app web y este servidor**.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.ts` | Servidor HTTP, verifica la firma y encola por conversación |
| `firma.ts` | Verificación de `X-Chatwoot-Signature` |
| `bot.ts` | Filtra eventos, idempotencia, ejecuta las acciones |
| `conversacion.ts` | Máquina de pasos (función pura) |
| `interpretar.ts` | Encuentra productos y cantidades en el texto |
| `cotizar.ts` | Numeración `DP-W-000001`, arma la cotización y genera el PDF |
| `chatwoot.ts` | Cliente de la API de Chatwoot |
| `whatsapp.ts` | Canal directo con la API de WhatsApp de Meta (webhook, firma, envío de texto y PDF) |
| `mensajero.ts` | Interfaz común de los canales |
| `conectar-webhook-meta.ts` | Apunta el webhook de un número de Meta a este servidor |
| `almacen.ts` | SQLite: borradores, mensajes procesados, numeración, historial |
