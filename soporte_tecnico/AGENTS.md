# AGENTS.md — Soporte técnico v2 (Grupo Cave)

Lineamientos para cualquier agente (Claude, Codex, Copilot, etc.) o persona que trabaje en esta carpeta.
Leer siempre [MEMORY.md](MEMORY.md) (decisiones, supuestos y pendientes). [PLAN.md](PLAN.md) (qué se hace y en qué orden, y el diseño de las tablas) se lee cuando la tarea toca una fase del plan, la base de datos o hay que marcar una casilla.

## 1. Qué es este proyecto

Un **bot de primera respuesta para soporte técnico**. Atiende dos temas:

1. **Pantallas publicitarias** (el equipo: no enciende, imagen cortada, sin señal, etc.).
2. **La plataforma** donde se administran esas pantallas (ingreso, subir contenido, programación, etc.).

Cómo funciona:

1. El cliente escribe por un canal conectado a **Chatwoot**.
2. Chatwoot avisa al **bot** (Agent Bot, por webhook).
3. El bot busca la solución en la **base de conocimiento**, guardada en **Supabase**, y responde.
4. Si el bot no sabe, no funcionó o el cliente lo pide, la conversación pasa a un **asesor**, que la atiende desde Chatwoot con un resumen del caso.

El bot contesta primero; el asesor siempre puede ver y tomar la conversación.

## 2. Piezas y dónde vive cada una

| Pieza | Dónde | Estado |
|---|---|---|
| Chatwoot (bandeja de conversaciones y asesores) | Docker. Pruebas: PC local, carpeta `bots_whatsapp\chatwoot_local` (en el repo; su `.env` fuera de git). Producción: VPS propio | Local ya instalado (lo usó la v1) |
| Bot (servidor del webhook) | `bot/` | Por crear |
| Base de datos | Supabase (proyecto **ya creado**). Tablas del bot en el esquema `soporte` | Por crear las tablas |
| Cambios de base de datos | `supabase/migrations/` | Por crear |
| Panel para cargar y revisar contenido | `soporte_tecnico/` (Vite + React, hoy es la plantilla sin tocar) | Por definir, ver PLAN Fase 6 |

Estructura objetivo:

```
soporte_tecnico/
  AGENTS.md  PLAN.md  MEMORY.md  CLAUDE.md
  bot/
    src/
      index.ts            # servidor HTTP: recibe el webhook, responde 200 rápido, encola por conversación
      chatwoot/           # cliente de la API y verificación del webhook
      conversacion/       # estado del caso y decisiones (funciones puras)
      conocimiento/       # consultas a Supabase: buscar artículos, pasos, avisos
      contenido/          # carga de artículos: de los archivos de contenido/articulos/ a Supabase
      motor/              # cómo se elige la respuesta (interfaz única, ver §5)
      config.ts           # lectura y validación de variables de entorno
    .env.example
    Dockerfile
  supabase/
    migrations/           # SQL con fecha, uno por cambio
    seed/                 # datos de ejemplo inventados
  contenido/              # plantilla-articulo.md y un archivo por artículo en articulos/ (sin datos de clientes)
  soporte_tecnico/        # panel web
```

## 3. Stack

| Área | Elección |
|---|---|
| Lenguaje | TypeScript en todo |
| Gestor de paquetes | **pnpm** (no usar npm ni yarn) |
| Bot | Node.js 22.18 o mayor, que ejecuta los `.ts` directo (sin `tsx`): imports locales con extensión `.ts`, sin `enum`. Reutilizar lo ya probado en la v1: `chatwoot.ts`, `firma.ts`, `index.ts` de `cotizador/bot/` |
| Base de datos | Supabase (Postgres). Acceso desde el bot con `@supabase/supabase-js` |
| Migraciones | Supabase CLI, archivos SQL en `supabase/migrations/` |
| Pruebas | Vitest, junto al código (`*.test.ts`) |
| Panel | Vite + React 19 (ya creado en `soporte_tecnico/`) |

## 4. Reglas de trabajo

### Generales
- **Idioma**: mensajes del bot, contenido, comentarios y nombres de dominio en **español** (`articulos`, `caso.estado`). Código genérico de infraestructura puede ir en inglés.
- Mantener el alcance. Si algo no está en [PLAN.md](PLAN.md), proponerlo antes de hacerlo.
- Cambios pequeños. No reescribir archivos ajenos a la tarea.
- Antes de dar algo por terminado: `pnpm lint`, `pnpm test` y `pnpm build` sin errores en la carpeta que se tocó.
- Al terminar: marcar la casilla en PLAN.md y anotar en MEMORY.md toda decisión nueva, con fecha.

### Base de datos (Supabase)
- **La base ya existe y puede tener tablas de otros usos.** No borrar, renombrar ni cambiar tablas que ya estaban. Todo lo del bot va en el esquema `soporte`.
- **Todo cambio de estructura es una migración** en `supabase/migrations/`. No crear ni cambiar tablas a mano desde el panel de Supabase.
- Nombres en español, `snake_case`, tablas en plural. Claves primarias `uuid`. Fechas `timestamptz`.
- **RLS activado en todas las tablas.** Sin políticas para `anon`.
- La clave `service_role` solo la usa el bot, en el servidor. **Nunca** en `soporte_tecnico/` ni en nada que llegue al navegador.
- El diseño de las tablas está en PLAN.md. Si hay que cambiarlo, actualizar primero PLAN.md.

### Contenido y respuestas del bot
- El bot **solo responde con artículos en estado `publicado`**. Si no hay artículo que aplique, no inventa: pasa a un asesor.
- Los textos de solución viven en la base de datos, **no en el código**. En el código solo van textos de sistema (saludo, error), y esos se leen de `soporte.configuracion`.
- **Seguridad física**: el bot nunca indica abrir equipos, tocar cableado eléctrico ni subir a estructuras. Lo máximo es apagar/encender, revisar que un cable esté conectado y revisar internet. Lo demás es `nivel = 'asesor'` o `'tecnico_en_sitio'` y se escala.
- Mensajes cortos, pensados para chat en celular. Las revisiones de un artículo van **todas juntas en un mensaje numerado** y al final se pregunta si funcionó. Sin tablas ni formato complejo.
- Cada consulta se registra en `soporte.consultas`, también las que no tuvieron respuesta. De ahí salen los artículos nuevos.

### Chatwoot
- El bot solo actúa cuando la conversación está en estado **`pending`**. Si está `open`, la tiene un asesor: el bot **no escribe**.
- Pasar a un asesor = dejar una **nota privada** con el resumen (problema, pantalla, pasos ya probados) y cambiar el estado a `open`.
- El cliente puede pedir una persona en cualquier momento (`ASESOR`, "quiero hablar con alguien"). Siempre se respeta.
- Ignorar mensajes salientes, notas privadas y mensajes del propio bot. Usar `soporte.mensajes_procesados` para no procesar dos veces el mismo mensaje.
- Responder `200` al webhook de inmediato y procesar después. Un error del bot nunca debe dejar al cliente sin respuesta: si algo falla, se escala.
- **No tocar** el número de Raume (+593 98 573 6875), su bandeja en Chatwoot Cloud ni el webhook de la app de Meta "PRUEBA AUTOMATICA". No cambiar el Agent Bot "Cotizador" ni sus bandejas: son de la v1. Soporte usa su propio bot y su propia bandeja.

### Motor de respuesta
- La forma de elegir la respuesta (reglas, IA o ambas) va detrás de **una sola interfaz** en `bot/src/motor/`. El resto del bot no sabe cuál se usa.
- La IA (`motor/ia.ts`) solo **interpreta**: devuelve datos fijos y una frase corta de reconocimiento, que se revisa en código. Qué hacer lo decide `conversacion/flujo.ts`, y las soluciones salen solo de los artículos. Si falta la clave o la IA falla, el bot sigue con la búsqueda.
- Al cambiar las instrucciones de la IA o un artículo, correr `pnpm ia:probar` (gasta saldo de la API).
- Cualquier motor cumple las reglas de "Contenido y respuestas del bot". Ninguno responde fuera de la base de conocimiento.

### Datos personales y secretos
- No subir `.env`, claves, tokens ni la base de datos de Chatwoot. Mantener `.env.example` al día, sin valores reales.
- Nunca guardar credenciales en el repo ni en MEMORY.md.
- No usar datos reales de clientes en pruebas, `seed/`, `contenido/` ni commits.
- No escribir teléfonos ni textos de clientes en `console.log`.

### Git
- Rama principal `main`. El repositorio es la carpeta `bots_whatsapp` (contiene también `cotizador/`).
- Commits en español, pequeños y descriptivos.
- No modificar `cotizador/` desde tareas de este proyecto.

## 5. Documentos del proyecto

- [PLAN.md](PLAN.md): fases, tareas, criterios de aceptación y **diseño de las tablas**. Actualizar las casillas al completar tareas.
- [MEMORY.md](MEMORY.md): decisiones, supuestos y pendientes por confirmar. Agregar ahí toda decisión nueva.
- [../chatwoot_local/plan-chatwoot-selfhost.md](../chatwoot_local/plan-chatwoot-selfhost.md): cómo se instaló y probó Chatwoot en la PC (sirve de guía, no editar desde aquí).
