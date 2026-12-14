# Servidor del bot de cotizaciones por WhatsApp

Recibe los mensajes de WhatsApp a través del **Agent Bot** de Chatwoot, conversa paso a paso con el cliente y responde con el **PDF de la cotización** (misma lógica, precios y plantilla que la app web). Plan completo en [PLAN_CHATWOOT.md](../PLAN_CHATWOOT.md).

## Con IA (Haiku 5.5)

Con `ANTHROPIC_API_KEY` en `.env`, el vendedor escribe como le salga, incluso todo junto: `duocell 2 instalaciones y 1 visita para Ferretería El Sol, consumidor final, Quito, crédito 30 días`. El bot anota todo y pregunta solo lo que falta. Antes del `SÍ` se puede corregir: `cambia la visita a 3`, `quita la instalación`, `válida 15 días`.

- La IA solo lee. Productos, precios, totales y numeración salen del código, y cada dato se valida antes de guardarlo.
- La cédula/RUC, los teléfonos y los correos no se le envían.
- Sin clave, o si la IA falla o tarda, el bot sigue con el paso a paso de abajo.
- `GET /salud` dice qué modelo está activo. Lo que entendió de cada mensaje queda en la tabla `consultas_ia`.

Medirla con mensajes inventados (gasta saldo de la API):

```powershell
pnpm bot:probar-ia
```

## Cómo conversa paso a paso

1. El bot pregunta para qué empresa es la cotización: 1) Duocell, 2) DuoPrint, 3) Positronics, 4) TechLed (número o nombre).
2. Se escriben productos y cantidades: `2 servicio de instalación, 3 visitas técnicas` (también sirve el código, `GD-005 x 2`). Si un producto es ambiguo, el bot ofrece opciones numeradas. Si se escriben productos antes de elegir la empresa, se agregan apenas se elige.
3. `DESCRIBIR` (o `LISTO`) → ofrece una **descripción opcional por producto**: número + texto, una por línea para varios (`1 de 2 x 1 metros`⏎`2 con luces neón`); `LISTO` la salta.
4. Pide una **observación** y los **términos y condiciones** (opcionales, `NO` los salta), la **forma de pago** (lista numerada; `8` = otra, se escribe) y después nombre, cédula/RUC (o `CONSUMIDOR FINAL`), dirección, teléfono y correo del cliente (estos dos opcionales) **en un solo mensaje**, uno por línea. Si llegan dos números de 10 dígitos sin etiqueta, la identificación es el que pasa la validación y el otro es el teléfono.
5. Solo la primera vez de cada contacto: pide **nombre y correo del asesor** (salen en el PDF) y los guarda. `MIS DATOS` los cambia en cualquier momento.
6. Muestra el resumen con totales, fecha de emisión y validez (hoy y los días de la empresa; `FECHAS` las cambia, `dd/mm/aaaa`) y espera `SÍ` → envía el PDF con el texto como pie, en un solo mensaje.

Palabras clave en cualquier momento: `MIS DATOS` (cambiar los datos del asesor), `PRODUCTOS` (lista de precios de la empresa, en varios mensajes si es larga), `ASESOR` (pasa a una persona), `CANCELAR`, `NUEVA` (empieza otra y vuelve a preguntar la empresa).

## Listas de productos

Cada empresa tiene su archivo en `nucleo/src/config/precios/listas/lista_producto_<empresa>.csv` (`duocell`, `duoprint`, `positronics`, `techled`). **Son los mismos archivos que usa la app web.**

- Se pueden editar con Excel. Separador `;`, codificación UTF-8.
- Columnas obligatorias: `codigo`, `nombre`, `precio` (en dólares **sin IVA**, `250.00` o `250,00`). Opcionales: `unidad` (por defecto "unidad") y `grava_iva` (`no` = IVA 0 %). Las demás columnas (`id`, `descripcion`) se ignoran.
- Hoy los 4 archivos son el mismo catálogo (92 productos `GD-xxx`, sacados del sistema automatix.com.ec el 2026-12-10). Si una empresa tiene su propia lista, se reemplaza solo su archivo.
- **Después de cambiar un archivo hay que reiniciar el bot y volver a publicar la app web.** Si un archivo está mal, el bot no arranca y dice qué archivo y qué fila corregir.

## Probar sin Chatwoot (simulador)

```powershell
pnpm bot:probar
```

Escribes como si fueras el cliente; los PDF quedan en `datos/pdfs/`.

## Canal WhatsApp directo (Meta, sin Chatwoot)

1. En Meta for Developers → app → WhatsApp → Configuración de la API: copia el token y el *Phone number ID* del número, y agrega tu celular a los destinatarios permitidos si es el número de prueba.
2. Llena `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET` (Configuración de la app → Básica) y `WHATSAPP_VERIFY_TOKEN` en `.env`.
3. Con el servidor y el túnel corriendo, apunta el webhook **solo de ese número** al servidor (no toca el webhook de la app que usa Chatwoot):

```powershell
pnpm bot:conectar-meta https://<url-del-tunel>
```

## Correr en local

```powershell
Copy-Item .env.example .env   # y llenar los valores
pnpm servidor:dev
```

Chatwoot tiene que poder llegar al webhook: exponer el puerto con un túnel y usar esa URL en el bot.

```powershell
cloudflared tunnel --url http://localhost:3001
```

Webhook del bot en Chatwoot: `https://<url-del-tunel>/webhooks/chatwoot/<CLAVE_RUTA_WEBHOOK>` (Chatwoot Cloud no da secreto de firma para bots, así que la clave en la URL protege el webhook). Si tu Chatwoot sí firma, usa `CHATWOOT_WEBHOOK_SECRET` y la URL sin clave. Monitoreo: `GET /salud`.

## Historial para la página web

La sección **Historial** de la página muestra las cotizaciones del bot y las de la propia página. Las guarda y entrega este servidor en `/api/cotizaciones`.

1. En `.env`, llena `CLAVE_HISTORIAL` (16+ caracteres al azar). Quien la tiene ve todas las cotizaciones con los datos de los clientes. Vacía = historial desactivado.
2. Reinicia el servidor y escribe la clave en la página (una vez por dispositivo).
3. En producción, con la página en otro dominio: pon su dirección en `ORIGEN_WEB` y compila la web con `VITE_URL_SERVIDOR=https://<servidor>`. Siempre con HTTPS.

## Desplegar (Docker)

```powershell
docker build -f Dockerfile -t cotizador-bot .
```

```powershell
docker run -d --restart unless-stopped --env-file .env -v cotizador-datos:/app/datos -p 3001:3001 cotizador-bot
```

- Poner detrás del proxy HTTPS (`cotizador-api.<dominio>`).
- Respaldar a diario el volumen `cotizador-datos` (numeración e historial).
- Al cambiar las listas de `nucleo/src/config/precios/listas/` o las empresas en `nucleo/src/config/empresas.ts`, volver a desplegar **la app web y este servidor**.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.ts` | Servidor HTTP, verifica la firma y encola por conversación |
| `historial.ts` | API del historial para la página web (clave, lista, detalle y registro) |
| `firma.ts` | Verificación de `X-Chatwoot-Signature` |
| `bot.ts` | Filtra eventos, idempotencia, ejecuta las acciones |
| `conversacion.ts` | Máquina de pasos (función pura) |
| `ia.ts` | Consulta a Claude: tapa los datos personales y recibe datos fijos |
| `agente.ts` | Decide cuándo usar la IA, valida lo que entendió y lo aplica a la cotización |
| `probar-ia.ts` | Mide la IA real con mensajes inventados |
| `interpretar.ts` | Encuentra productos y cantidades en el texto (reglas, sin IA) |
| `catalogo.ts` | Lee las listas de productos (CSV) de cada empresa |
| `cotizar.ts` | Numeración `DP-B-000001`, arma la cotización y genera el PDF |
| `chatwoot.ts` | Cliente de la API de Chatwoot |
| `whatsapp.ts` | Canal directo con la API de WhatsApp de Meta (webhook, firma, envío de texto y PDF) |
| `mensajero.ts` | Interfaz común de los canales |
| `conectar-webhook-meta.ts` | Apunta el webhook de un número de Meta a este servidor |
| `almacen.ts` | SQLite: borradores, mensajes procesados, numeración, historial de cotizaciones (vendedor, cliente, productos y totales) |
