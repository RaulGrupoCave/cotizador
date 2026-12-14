# PLAN.md — Soporte técnico v2

Plan de trabajo. Marcar `[x]` al completar cada tarea.
Lineamientos en [AGENTS.md](AGENTS.md); decisiones y pendientes en [MEMORY.md](MEMORY.md).

## Objetivo

Que cuando un cliente escriba por un problema con una **pantalla publicitaria** o con la **plataforma** que las administra, un bot conteste primero con la solución guardada en Supabase, y que la conversación pase a un asesor en Chatwoot cuando haga falta.

## Recorrido de una conversación

```
Cliente ──► Canal (WhatsApp / chat web) ──► Chatwoot ──► webhook ──► Bot
                                                                      │
                                          ┌───────────────────────────┤
                                          ▼                           ▼
                                   Supabase (esquema soporte)   API de Chatwoot
                                   busca artículo, guarda caso  responde / pasa a asesor
```

1. Llega un mensaje. La conversación queda `pending` (la atiende el bot).
2. Si hay un **aviso activo** que aplica (ej. la plataforma está caída), el bot lo informa.
3. El bot busca el artículo que corresponde al problema. Si hay duda entre varios, pregunta.
4. Envía los pasos **uno por uno** y pregunta si funcionó.
5. Termina de una de estas formas:
   - **Resuelto por el bot**: el cliente confirma. Se cierra el caso.
   - **Pasa a asesor**: no hay artículo, los pasos no funcionaron, el artículo exige una persona, o el cliente lo pidió. El bot deja una nota privada con el resumen y pone la conversación en `open`.

## Fuera de alcance por ahora

- Que el bot actúe sobre la plataforma (reiniciar un reproductor, cambiar contenido).
- Agendar visitas técnicas.
- Reportes y tableros. Al inicio bastan consultas SQL sobre `soporte.consultas` y `soporte.casos`.
- Varios idiomas. Solo español.

---

## Diseño de la base de datos

Todas las tablas nuevas van en el esquema **`soporte`** del proyecto de Supabase que ya existe. Así no chocan con lo que ya haya en `public`.

Convenciones: clave primaria `id uuid default gen_random_uuid()`, fechas `timestamptz default now()`, textos de opciones fijas con `check (...)`. Extensiones: `unaccent` y `pg_trgm` (búsqueda sin tildes y con errores de tipeo).

### Vista general

```
categorias ──< articulos ──< articulo_frases
                  │      ──< articulo_pasos ──< articulo_medios
                  │      ──< articulo_modelos >── modelos_pantalla ──< pantallas >── clientes ──< contactos
                  │                                                       │                          │
                  └──────────────< casos >────────────────────────────────┴──────────────────────────┘
                                     │
                                     └──< consultas

avisos    configuracion    mensajes_procesados      (sin relación directa con las demás)
```

Tres grupos, que se crean en fases distintas:

| Grupo | Tablas | Fase |
|---|---|---|
| A. Conocimiento | `categorias`, `articulos`, `articulo_frases`, `articulo_pasos`, `articulo_medios`, `avisos` | 1 |
| B. Operación del bot | `casos`, `consultas`, `mensajes_procesados`, `configuracion` | 1 |
| C. Clientes y equipos | `clientes`, `contactos`, `modelos_pantalla`, `pantallas`, `articulo_modelos` | 5 |

El grupo C puede **ya existir** en la base actual. Si existe, no se duplica: `casos` apunta a las tablas que ya hay (ver Fase 0).

### Grupo A — Conocimiento

**`categorias`** — cómo se agrupan los problemas. También sirve de menú para el cliente.

| Columna | Tipo | Nota |
|---|---|---|
| `id` | uuid PK | |
| `slug` | text, único | `pantalla-no-enciende`, `plataforma-ingreso` |
| `nombre` | text | Nombre interno |
| `texto_menu` | text | Lo que lee el cliente: "La pantalla no enciende" |
| `ambito` | text | `pantalla`, `plataforma` o `general` |
| `padre_id` | uuid FK → categorias, nulo | Para subcategorías |
| `orden` | int | Orden en el menú |
| `activa` | boolean, default true | |

**`articulos`** — un artículo = **un problema y su solución**. Es la tabla central.

| Columna | Tipo | Nota |
|---|---|---|
| `id` | uuid PK | |
| `codigo` | text, único | Referencia corta para personas: `PAN-001`, `PLA-014` |
| `categoria_id` | uuid FK → categorias | |
| `titulo` | text | "La pantalla muestra 'Sin señal'" |
| `problema` | text | El síntoma, descrito como lo diría el cliente |
| `cuando_aplica` | text, nulo | Cuándo usar este artículo y cuándo **no** (para distinguirlo de otros parecidos) |
| `respuesta_corta` | text, nulo | Solución en una o dos frases, si no hacen falta pasos |
| `nivel` | text, default `cliente` | Quién puede resolverlo: `cliente`, `asesor`, `tecnico_en_sitio`. Si no es `cliente`, el bot no da pasos: pide los datos y escala |
| `datos_a_pedir` | text[], default `{}` | Qué pedir antes de escalar: `codigo_pantalla`, `foto`, `ciudad`, `usuario_plataforma` |
| `estado` | text, default `borrador` | `borrador`, `publicado`, `archivado`. El bot solo usa `publicado` |
| `revisado_por` | text, nulo | Quién aprobó el contenido |
| `revisado_en` | timestamptz, nulo | |
| `busqueda` | tsvector | Título + problema + frases, en español y sin tildes. La mantiene un trigger. Índice GIN |
| `creado_en`, `actualizado_en` | timestamptz | |

**`articulo_frases`** — las distintas formas en que la gente describe el mismo problema. Es lo que más mejora la búsqueda.

| Columna | Tipo | Nota |
|---|---|---|
| `id` | uuid PK | |
| `articulo_id` | uuid FK → articulos, on delete cascade | |
| `frase` | text | "se quedó en negro", "no prende", "está apagada" |
| `origen` | text, default `manual` | `manual` o `conversacion` (tomada de una consulta real) |

Índice trigram sobre la frase sin tildes ni mayúsculas (`gin (soporte.normalizar(frase) gin_trgm_ops)`). Una misma frase no se repite dentro de un artículo (índice único por `articulo_id` + frase normalizada). Deben ser frases completas, no palabras sueltas.

**`articulo_pasos`** — la solución, paso por paso. El bot envía uno, pregunta, y sigue.

| Columna | Tipo | Nota |
|---|---|---|
| `id` | uuid PK | |
| `articulo_id` | uuid FK → articulos, on delete cascade | |
| `orden` | int | Único junto con `articulo_id` |
| `instruccion` | text | Un solo paso, corto, en lenguaje simple |
| `verificacion` | text, nulo | Pregunta para saber si **el problema quedó resuelto**: "¿Ya se ve la imagen?". "Sí" cierra el caso; "no" pasa al siguiente paso. No usar preguntas de diagnóstico ("¿hay internet?") |

**`articulo_medios`** — fotos, videos o manuales que acompañan un artículo o un paso.

| Columna | Tipo | Nota |
|---|---|---|
| `id` | uuid PK | |
| `articulo_id` | uuid FK → articulos, on delete cascade | |
| `paso_id` | uuid FK → articulo_pasos, nulo | Si es de un paso concreto |
| `tipo` | text | `imagen`, `video`, `pdf` |
| `ruta` | text | Ruta en Supabase Storage, bucket `soporte-medios` |
| `descripcion` | text | Qué muestra |

**`avisos`** — problemas generales en curso. Si hay uno activo que aplica, el bot lo dice antes de diagnosticar.

| Columna | Tipo | Nota |
|---|---|---|
| `id` | uuid PK | |
| `titulo` | text | Interno |
| `mensaje` | text | Lo que se le dice al cliente |
| `ambito` | text | `pantalla`, `plataforma`, `general` |
| `categoria_id` | uuid FK → categorias, nulo | Si solo afecta a un tipo de problema |
| `desde` | timestamptz | |
| `hasta` | timestamptz, nulo | Nulo = hasta que se desactive |
| `activo` | boolean | |

### Grupo B — Operación del bot

**`casos`** — un caso = un problema atendido. Guarda también en qué punto va el bot.

| Columna | Tipo | Nota |
|---|---|---|
| `id` | uuid PK | |
| `chatwoot_conversation_id` | bigint | Una conversación puede tener varios casos en el tiempo |
| `chatwoot_inbox_id` | bigint | |
| `contacto_id` | uuid FK → contactos, nulo | Se llena desde la Fase 5. La clave foránea se agrega ahí (hoy es un `uuid` suelto) |
| `pantalla_id` | uuid FK → pantallas, nulo | Se llena desde la Fase 5. La clave foránea se agrega ahí |
| `categoria_id` | uuid FK → categorias, nulo | |
| `articulo_id` | uuid FK → articulos, nulo | Artículo que se está siguiendo |
| `paso_actual` | int, nulo | `orden` del último paso enviado |
| `estado` | text, default `bot` | `bot`, `escalado`, `resuelto_bot`, `resuelto_asesor`, `abandonado` |
| `intentos_fallidos` | int, default 0 | Veces que el bot no entendió o no encontró |
| `motivo_escalamiento` | text, nulo | `cliente_lo_pidio`, `sin_articulo`, `no_funciono`, `requiere_persona`, `error_bot` |
| `resumen` | text, nulo | Lo que va en la nota privada para el asesor |
| `datos` | jsonb, default `{}` | Datos recogidos: código de pantalla, ciudad, etc. |
| `abierto_en`, `escalado_en`, `cerrado_en` | timestamptz | |

Índice único parcial: **un solo caso abierto por conversación** (`chatwoot_conversation_id` donde `estado in ('bot','escalado')`).

**`consultas`** — registro de cada pregunta que el bot intentó responder. Sirve para medir y para saber qué artículos faltan.

| Columna | Tipo | Nota |
|---|---|---|
| `id` | uuid PK | |
| `caso_id` | uuid FK → casos | |
| `chatwoot_message_id` | bigint | |
| `texto` | text | Lo que escribió el cliente |
| `candidatos` | jsonb | Artículos encontrados y su puntaje |
| `articulo_id` | uuid FK → articulos, nulo | El que se usó |
| `resultado` | text | `respondida`, `aclaracion`, `sin_respuesta`, `escalada` |
| `util` | boolean, nulo | Respuesta del cliente a "¿Te sirvió?" |
| `motor` | text | Qué motor respondió (ver Fase 4) |
| `ms` | int | Tiempo que tardó |
| `creado_en` | timestamptz | |

**`mensajes_procesados`** — evita responder dos veces si Chatwoot reenvía un webhook.

| Columna | Tipo | Nota |
|---|---|---|
| `chatwoot_message_id` | bigint PK | |
| `recibido_en` | timestamptz | Borrar los de más de 30 días |

**`configuracion`** — ajustes y textos de sistema que se cambian sin volver a publicar el bot.

| Columna | Tipo | Nota |
|---|---|---|
| `clave` | text PK | |
| `valor` | jsonb | |
| `descripcion` | text | |
| `actualizado_en` | timestamptz | |

Claves iniciales: `mensaje_saludo`, `mensaje_no_entendi`, `mensaje_escalamiento`, `mensaje_fuera_de_horario`, `horario_atencion`, `max_intentos_fallidos` (2), `minutos_para_abandono`.

### Grupo C — Clientes y equipos (Fase 5)

Permite que el bot sepa **quién escribe y qué pantalla tiene**, para dar solo los artículos de ese modelo y entregar al asesor el caso completo.

**`clientes`** — empresa o persona dueña de las pantallas.

| Columna | Tipo | Nota |
|---|---|---|
| `id` | uuid PK | |
| `nombre` | text | |
| `ruc` | text, nulo | |
| `ciudad` | text, nulo | |
| `notas` | text, nulo | |
| `activo` | boolean | |

**`contactos`** — las personas que escriben.

| Columna | Tipo | Nota |
|---|---|---|
| `id` | uuid PK | |
| `cliente_id` | uuid FK → clientes | |
| `nombre` | text | |
| `telefono` | text, único | Formato internacional: `+5939...` |
| `chatwoot_contact_id` | bigint, nulo | |
| `activo` | boolean | |

**`modelos_pantalla`** — catálogo de equipos.

| Columna | Tipo | Nota |
|---|---|---|
| `id` | uuid PK | |
| `marca` | text | |
| `modelo` | text | |
| `tipo` | text | Ej. `led_exterior`, `led_interior`, `lcd`, `totem` |
| `reproductor` | text, nulo | Equipo o controlador que la maneja |
| `manual_ruta` | text, nulo | Ruta en Storage |

**`pantallas`** — cada pantalla instalada.

| Columna | Tipo | Nota |
|---|---|---|
| `id` | uuid PK | |
| `codigo` | text, único | El código que el cliente ve y le puede decir al bot |
| `cliente_id` | uuid FK → clientes | |
| `modelo_id` | uuid FK → modelos_pantalla | |
| `ubicacion` | text | Dirección o referencia |
| `ciudad` | text | |
| `instalada_en` | date, nulo | |
| `garantia_hasta` | date, nulo | |
| `id_plataforma` | text, nulo | Identificador de esa pantalla en la plataforma |
| `estado` | text | `activa`, `en_mantenimiento`, `retirada` |
| `notas` | text, nulo | |

**`articulo_modelos`** — a qué modelos aplica un artículo. Si un artículo no tiene filas aquí, aplica a todos.

| Columna | Tipo | Nota |
|---|---|---|
| `articulo_id` | uuid FK → articulos | PK compuesta |
| `modelo_id` | uuid FK → modelos_pantalla | PK compuesta |

### Funciones y vistas

- `soporte.normalizar(texto)`: minúsculas y sin tildes. Es la única forma de comparar textos en el esquema.
- `soporte.buscar_articulos(p_texto, p_ambito default null, p_limite default 5, p_puntaje_minimo default 0.2)`: devuelve artículos `publicado` con un puntaje de 0 a 1. Combina texto completo en español (`busqueda`) y parecido por trigramas con `articulo_frases` y el título; `puntaje` es el mayor de los dos y los parciales (`puntaje_frases`, `puntaje_texto`) también se devuelven. `p_ambito` incluye las categorías de ámbito `general`. El filtro `p_modelo_id` se agrega en la Fase 5, junto con `articulo_modelos`.
- `soporte.v_consultas_sin_respuesta`: consultas con `resultado = 'sin_respuesta'` o `util = false`, las más recientes primero. Es la lista de trabajo para escribir artículos nuevos.

### Seguridad

- RLS activado en todas las tablas. Sin políticas para `anon`.
- El bot entra con la clave `service_role`, solo desde el servidor.
- El esquema `soporte` hay que agregarlo en Supabase → Settings → API → *Exposed schemas* para usarlo con `supabase-js`, y dar permisos (`grant`) a `service_role`.
- El panel (Fase 6) entra con usuarios de Supabase Auth y políticas para usuarios autenticados con rol de soporte.

---

## Fase 0 — Reconocimiento

- [x] Crear `bot/` con pnpm e instalar `@supabase/supabase-js`. Prueba de conexión: `pnpm probar:supabase` (solo lee).
- [x] Llenar `bot/.env` con la dirección y la clave secreta del proyecto (lo hace el usuario).
- [x] Listar lo que ya hay en Supabase con `pnpm probar:supabase` (tablas, columnas, cantidad de filas) y anotarlo en MEMORY.md. **Solo lectura.** Resultado: `public` no tiene tablas.
- [x] Decidir si alguna tabla existente cubre el grupo C (clientes, pantallas). No hay ninguna: el grupo C se crea en la Fase 5.
- [x] Reunir los problemas más frecuentes con quien atiende soporte hoy: 5 a 20, en sus palabras. Son 5 (lista en MEMORY.md): videos que no se actualizan, pantalla en negro, pantalla LG sin contenido, video que no carga con internet y luz, licencia caducada.
- [ ] Resolver los pendientes de MEMORY.md que bloquean (canal, nombre de la plataforma, quién revisa el contenido).

**Listo cuando:** se sabe qué hay en la base y hay una lista de problemas reales para escribir.

## Fase 1 — Base de datos

Las 4 migraciones y el seed real **ya están aplicados en Supabase** (2026-12-09) y el esquema `soporte` ya está expuesto en la API.

- [x] Instalar Supabase CLI (2.114.0) y crear `supabase/` (`supabase init`).
- [x] Migración 1: esquema `soporte`, extensiones, grupo A.
- [x] Migración 2: grupo B.
- [x] Migración 3: trigger de `busqueda`, función `buscar_articulos`, vista `v_consultas_sin_respuesta`.
- [x] Migración 4: RLS y permisos.
- [x] `supabase/seed/01_ejemplo.sql`: 3 categorías y 5 artículos **inventados** (código `EJ-…`), con frases y pasos. Solo para pruebas locales; no se envía a Supabase.
- [x] `supabase/seed/02_contenido_real.sql`: primer artículo real, `PAN-001` "Los videos no se actualizan en la pantalla" (la consulta más común). Es el seed que se envía con `supabase db push --include-seed`.
- [x] Probar `buscar_articulos` con frases con errores de tipeo y sin tildes (en local).
- [x] Enlazar el proyecto (`supabase link`, lo hizo el usuario).
- [x] Aplicar las migraciones y el seed real a Supabase (`supabase db push --include-seed`, lo hizo el usuario). Comprobado con `supabase migration list`: las 4 están en remoto; 10 tablas, 1 artículo, 15 frases, 3 pasos.
- [x] Agregar `soporte` en Supabase → Project Settings → Data API → *Exposed schemas* y **guardar** (lo hizo el usuario, 2026-12-09).
- [x] Comprobar con `pnpm probar:supabase`: lee `soporte.articulos` y devuelve `PAN-001` (0.80) en la búsqueda de prueba.

**Listo cuando:** las migraciones corren en limpio y `buscar_articulos('la pantaya no prende')` devuelve el artículo correcto.

## Fase 2 — Contenido

- [x] Escribir los primeros 5 artículos a partir de la lista de la Fase 0. Están en los seeds: `PAN-001` en `02_contenido_real.sql`; `PAN-002`, `PAN-003`, `PAN-004` y `PLA-001` en `supabase/seed/03_problemas_frecuentes.sql`. Todos `publicado` para empezar las pruebas; ninguno tiene `revisado_por`.
- [x] Probar el seed 03 en local: se puede correr dos veces, y `buscar_articulos` devuelve primero el artículo correcto en 15 frases de prueba.
- [x] Enviar el seed 03 a Supabase (`supabase db push --include-seed`, lo hizo el usuario). Comprobado con `--dry-run`: no queda nada por enviar de ese archivo.
- [x] `contenido/plantilla-articulo.md`: formato para escribir un artículo (título, problema, frases, cuándo aplica, pasos, nivel, datos a pedir) y sus reglas.
- [x] Los 5 artículos como archivos en `contenido/articulos/` (`PAN-001.md` … `PLA-001.md`), iguales a lo que dejaron los seeds. Desde ahora el contenido se escribe ahí.
- [x] Script de carga (`bot/src/contenido/`), comandos desde `bot/`:
  - `pnpm contenido:revisar`: revisa el formato de los archivos, sin tocar la base.
  - `pnpm contenido:cargar`: crea los artículos nuevos como `borrador`. Con `--actualizar` guarda los cambios de los que ya existen (sin cambiar su estado); con `--ensayo` solo muestra qué haría.
  - `pnpm contenido:publicar CÓDIGO --revisado-por "Nombre"`: pasa a `publicado` y anota quién lo aprobó.
  - Probado contra una copia local (Postgres + PostgREST): crear, publicar, actualizar y errores. Corrido contra Supabase real el 2026-12-09: `--ensayo` dijo "sin cambios" en 4 artículos y con `--actualizar` se guardó la respuesta corta nueva de `PAN-003`.
- [ ] Revisión por la persona responsable; pasar a `publicado` solo lo aprobado. Los 5 actuales ya están publicados para pruebas: al aprobarlos, `pnpm contenido:publicar` deja anotado quién los revisó.
- [x] `supabase/seed/04_configuracion.sql`: las 7 claves de `configuracion` con textos de sistema redactados por el agente (falta revisión del negocio). `horario_atencion` queda sin definir.
- [x] Enviar el seed 04 a Supabase (`supabase db push --include-seed`, lo hizo el usuario). Comprobado con `--dry-run`: el remoto está al día.

**Listo cuando:** hay al menos 5 artículos publicados que cubren los problemas más frecuentes.

## Fase 3 — Bot conectado a Chatwoot local

- [x] Crear `bot/` (pnpm, TypeScript, Vitest), tomando de la v1 el cliente de Chatwoot, la verificación del webhook y el servidor HTTP. Servidor: `pnpm bot:dev` (puerto 3002, `GET /salud`, `POST /webhooks/chatwoot`).
- [x] Levantar Chatwoot local (`bots_whatsapp\chatwoot_local`, `docker compose up -d`).
- [x] Crear el Agent Bot **"Soporte"** y una bandeja de prueba tipo sitio web, **nuevos**; no tocar el bot "Cotizador". Puerto del bot: `3002`. Bot 2 y bandeja "Soporte Web pruebas" (3); el webhook va firmado con el secreto del bot.
- [x] Recibir mensajes: filtrar eventos, idempotencia con `mensajes_procesados`, cola por conversación.
- [x] Abrir o recuperar el `caso` de la conversación.
- [x] Flujo completo: aviso activo → buscar artículo → pasos uno por uno → "¿funcionó?" → cerrar o escalar.
- [x] Pasar a asesor: nota privada con el resumen + estado `open`. El bot deja de escribir.
- [x] Palabras que siempre funcionan: `ASESOR`, `MENÚ`.
- [x] Registrar cada consulta en `consultas`.
- [x] Simulador por consola (`pnpm bot:probar`) para probar sin Chatwoot: lee los artículos de Supabase y guarda casos y consultas en memoria.
- [x] Pruebas de `conversacion/` (funciones puras) y del flujo completo con dobles (`pnpm test`).

- [x] `supabase/seed/05_textos_del_bot.sql`: textos de sistema nuevos (resuelto, sí/no, aclaración, menú, pedir datos, error). **Falta enviarlo a Supabase** (`supabase db push --include-seed`); mientras tanto el bot usa los mismos textos de respaldo.
- [x] Probado en el widget contra una copia local de la base: el bot da el paso 1 y `ASESOR` deja la conversación en "Abiertas" con la nota.
- [x] Probar desde el teléfono por WhatsApp (lo hizo el usuario, 2026-12-09): 7 conversaciones, los 5 artículos. El bot encontró el artículo correcto o preguntó entre dos en todas; dejó ver 2 fallas (ver MEMORY.md). La bandeja "Cotizador bot pruebas" sigue usando el bot "Soporte"; al terminar las pruebas hay que devolverla a "Cotizador" (comando en MEMORY.md).
- [x] Arreglos tras la prueba por WhatsApp (2026-12-09): el caso solo se cierra con una confirmación clara de que se resolvió; los datos para el asesor se piden en un solo mensaje y la siguiente respuesta pasa la conversación al asesor; un problema escrito en vez de los datos no se guarda como dato; `PAN-003` ya no repite la solución. Probado con `pnpm test` (113 pruebas) y con el simulador contra Supabase real.
- [x] Paso más rápido al asesor (2026-12-14): primero se pasa la conversación y después se piden los datos; la nota lleva todo lo que dijo el cliente; el saludo pregunta una sola cosa; horario de 9:00 a 17:00. Probado con `pnpm test` y con el simulador.
- [x] Enviar `supabase/seed/07_paso_al_asesor_y_horario.sql` y reiniciar el bot.
- [x] Correr el bot contra Supabase real. Confirmado el 2026-12-14 con un mensaje por el chat web: el bot respondió y el caso y la consulta quedaron en Supabase.

**Listo cuando:** en el widget de prueba, un problema con artículo se resuelve con el bot, y uno sin artículo llega a "Abiertas" con la nota para el asesor.

## Fase 4 — Motor de respuesta

Cómo decide el bot qué artículo aplica y cómo redacta. **Decidido el 2026-12-14** (ver MEMORY.md). Las tablas sirven para cualquier opción.

- [x] Definir la interfaz en `bot/src/motor/`: `Motor` (búsqueda) e `Interprete` (IA, opcional). El flujo decide si responde, pregunta o escala.
- [x] Implementar el motor elegido: IA que interpreta, con la búsqueda de respaldo. Las revisiones van juntas en un mensaje. (2026-12-14)
- [x] Elegir modelo: Haiku 5.5, medido con `pnpm ia:probar` (29 de 29 con mensajes inventados). (2026-12-14)
- [ ] Juego de pruebas: 30–50 mensajes reales (sin datos personales) con el artículo esperado. Medir aciertos antes de salir a clientes.

**Listo cuando:** el motor acierta el artículo en el porcentaje acordado y escala cuando no debe responder.

## Fase 5 — Clientes y pantallas

- [ ] Migración del grupo C (o conexión con las tablas existentes).
- [ ] Cargar modelos, clientes y pantallas (datos reales solo en Supabase, nunca en el repo).
- [ ] Reconocer al contacto por su teléfono; si tiene varias pantallas, preguntar cuál (por `codigo`).
- [ ] Filtrar artículos por modelo de pantalla.
- [ ] Guardar pantalla y contacto en el `caso` y mostrarlos en la nota para el asesor.

**Listo cuando:** un cliente registrado no tiene que decir qué pantalla tiene y el asesor ve esos datos al tomar el caso.

## Fase 6 — Panel de contenido (`soporte_tecnico/`)

- [ ] Confirmar con el usuario que esta app es para esto (ver MEMORY.md).
- [ ] Limpiar la plantilla de Vite.
- [ ] Ingreso con Supabase Auth.
- [ ] Crear y editar artículos, frases y pasos; publicar y archivar.
- [ ] Lista de consultas sin respuesta, con botón "crear artículo desde esta consulta".
- [ ] Activar y desactivar avisos.

**Listo cuando:** una persona sin conocimientos técnicos puede publicar un artículo y el bot lo usa de inmediato.

## Fase 7 — Producción en VPS

- [ ] VPS con Docker: Chatwoot + bot, dominio propio y HTTPS.
- [ ] Bandeja del canal real y Agent Bot "Soporte" asignado.
- [ ] Respaldos del Postgres de Chatwoot. (Supabase tiene los suyos.)
- [ ] Monitoreo básico: `GET /salud` del bot y aviso si se cae.
- [ ] Prueba con pocos clientes antes de abrirlo a todos.

**Listo cuando:** clientes reales reciben la primera respuesta del bot y los asesores atienden lo escalado desde Chatwoot.
