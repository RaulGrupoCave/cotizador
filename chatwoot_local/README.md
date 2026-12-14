# Chatwoot local (pruebas)

Chatwoot instalado con Docker en la PC de desarrollo, para probar los dos bots por WhatsApp antes de tener un servidor:

- **Cotizador** (`../cotizador/bot/`): bot "Cotizador".
- **Soporte técnico** (`../soporte_tecnico/bot/`): bot "Soporte".

Cómo se instaló, qué se ajustó y qué falta: [plan-chatwoot-selfhost.md](plan-chatwoot-selfhost.md).

## Archivos

| Archivo | Para qué |
|---|---|
| `docker-compose.yml` | Chatwoot (rails + sidekiq), Postgres y Redis. Solo publica `127.0.0.1:3000`. |
| `.env` | Claves y configuración. **No se sube a git.** Plantilla: `.env.example`. |
| `reconectar-meta.rb` | Vuelve a apuntar el webhook del número de prueba de Meta a este Chatwoot. No cambia el bot de la bandeja: muestra cuál tiene. |

## Uso (PowerShell, dentro de esta carpeta)

Abrir Docker Desktop antes. Chatwoot usa unos 3–4 GB de RAM: apagarlo cuando no se use.

```powershell
docker compose up -d
```

```powershell
docker compose stop
```

Abrir `http://localhost:3000`. Para que Meta y los bots lleguen desde internet hace falta el túnel de Cloudflare y poner su URL en `FRONTEND_URL` del `.env` (ver el plan).

Correr `reconectar-meta.rb` (después de cambiar la URL del túnel):

```powershell
docker compose cp reconectar-meta.rb rails:/tmp/reconectar-meta.rb
```

```powershell
docker compose exec rails bundle exec rails runner /tmp/reconectar-meta.rb
```

## Importante

- El proyecto de Docker se llama `chatwoot-local` (con guion) aunque la carpeta sea `chatwoot_local`: los volúmenes con los datos dependen de ese nombre. No cambiarlo.
- `SAFE_FETCH_ALLOW_PRIVATE_NETWORK=true` y la IP fija de `host.docker.internal` solo sirven para pruebas en esta PC (ver el plan).
