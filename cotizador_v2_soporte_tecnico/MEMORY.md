# MEMORY.md — Lo que todo agente debe saber

Memoria compartida del proyecto. Leer siempre al empezar. **Agregar aquí** cada decisión nueva (con fecha) y mover los pendientes a "Decisiones" cuando se resuelvan.

## Contexto esencial

- Proyecto: **Soporte técnico v2** de **Grupo Cave**. Bot de primera respuesta para soporte.
- Atiende dos temas: **pantallas publicitarias** (el equipo) y **la plataforma** donde se administran.
- El bot responde con lo que está en la **base de conocimiento en Supabase**. Si no sabe, pasa a un **asesor** en Chatwoot.
- País: **Ecuador**. Idioma: **español**.
- Carpeta: `cotizador_ia/cotizador_v2_soporte_tecnico/`. El repositorio git es `cotizador_ia` y también contiene `cotizador_v1` (cotizador de PDF y su bot de WhatsApp).

## Decisiones tomadas

| Fecha | Decisión |
|---|---|
| 2026-12-09 | **Chatwoot** es la bandeja de conversaciones y donde trabajan los asesores. Self-hosted: en pruebas vive en Docker en la PC del usuario; en producción irá a un VPS. |
| 2026-12-09 | La base de datos es **Supabase**, en un proyecto que **ya existe**. Le falta el contenido para que el bot pueda responder. |
| 2026-12-09 | Las tablas del bot van en un esquema aparte, **`soporte`**, para no chocar con lo que ya haya. Diseño en [PLAN.md](PLAN.md). |
| 2026-12-09 | Todo cambio de estructura se hace con **migraciones** en `supabase/migrations/`, no a mano en el panel. |
| 2026-12-09 | El bot solo responde con artículos **publicados**. Sin artículo, escala. No inventa. |
| 2026-12-09 | La solución se guarda **por pasos** (`articulo_pasos`): el bot envía uno, pregunta si funcionó y sigue. |
| 2026-12-09 | Se registra cada consulta (`consultas`), incluidas las que no tuvieron respuesta, para saber qué artículos faltan. |
| 2026-12-09 | El motor de respuesta va detrás de una sola interfaz (`bot/src/motor/`), para poder cambiarlo sin tocar el resto. |
| 2026-12-09 | Stack del bot: Node + TypeScript + pnpm + Vitest, reutilizando el cliente de Chatwoot de la v1. |
| 2026-12-09 | Orden acordado con el usuario: **primero que el bot funcione, después se decide cómo usar la IA.** |
| 2026-12-09 | `bot/` creado con pnpm y `@supabase/supabase-js` 2.120.0. Los `.ts` se ejecutan **directo con Node** (versión 22.18 o mayor; la PC tiene la 24), sin `tsx` ni paso de compilación. Por eso los imports locales llevan la extensión `.ts` y no se usan `enum` ni otras cosas que Node no puede quitar. `pnpm typecheck` revisa los tipos. |
| 2026-12-09 | **Supabase real revisado** (`pnpm probar:supabase`, solo lectura): `public` no tiene tablas y `soporte` no existe. No hay tablas de clientes ni pantallas: el grupo C se crea en la Fase 5. |
| 2026-12-09 | **Migraciones de la Fase 1 escritas** en `supabase/migrations/` (4 archivos) y seed de ejemplo en `supabase/seed/01_ejemplo.sql`. Probadas en un Postgres 18 local temporal (también con `supabase db push --db-url` local). Aplicadas después por el usuario (ver más abajo). |
| 2026-12-09 | Las extensiones `unaccent` y `pg_trgm` se instalan en el esquema `extensions` (costumbre de Supabase). Todo texto se compara con `soporte.normalizar()` (minúsculas, sin tildes). |
| 2026-12-09 | `buscar_articulos` devuelve `puntaje` = el mayor entre parecido por trigramas (`puntaje_frases`) y texto completo (`puntaje_texto`). No lleva `p_modelo_id` hasta la Fase 5. Se agregó `p_puntaje_minimo` (0.2). |
| 2026-12-09 | `casos.contacto_id` y `casos.pantalla_id` son `uuid` sin clave foránea hasta la Fase 5, porque esas tablas aún no existen. |
| 2026-12-09 | Los artículos del seed de ejemplo llevan código `EJ-…` y categorías `ejemplo-…`. **No se envían a Supabase**: `sql_paths` en `supabase/config.toml` apunta solo al seed real. |
| 2026-12-09 | **Primer contenido real** (dato del usuario): la consulta más común es "no se actualizan los videos" y la causa es que **el equipo está desconectado de internet**. Quedó como artículo `PAN-001` en `supabase/seed/02_contenido_real.sql`, estado `publicado`, categoría `contenido-no-se-actualiza` (ámbito `general`). Los 3 pasos y las 15 frases los redactó el agente a partir de ese dato. |
| 2026-12-09 | `articulo_pasos.verificacion` pregunta siempre si el problema **quedó resuelto** ("sí" cierra el caso). No se usan preguntas de diagnóstico. |
| 2026-12-09 | **Migraciones y seed real aplicados en Supabase** por el usuario (`supabase link` + `supabase db push --include-seed`). Verificado en solo lectura con `supabase migration list` y `supabase inspect db table-stats`. Desde ahora todo cambio de estructura es una **migración nueva**; no editar las 4 ya aplicadas. |
| 2026-12-09 | `pnpm probar:supabase` ahora también hace una búsqueda de prueba (`buscar_articulos`) y termina con error si `soporte` no se puede usar. |
| 2026-12-09 | **Lista de problemas más frecuentes** (dato del usuario; cierra esa tarea de la Fase 0). Además de `PAN-001`: (1) pantalla en negro: el video subido no tiene las medidas correctas o es muy grande, o la pantalla está desconectada, o el punto donde está enchufada no tiene energía; (2) pantalla sin contenido: falla de las pantallas LG, se arregla con el control remoto (Home y luego OK dos veces); (3) licencia caducada; (4) no carga el video aunque hay internet y luz: bloqueo del equipo de sistemas del cliente. |
| 2026-12-09 | Esos 4 problemas quedaron en `supabase/seed/03_problemas_frecuentes.sql` como `PAN-002`, `PAN-003`, `PAN-004` y `PLA-001`, estado `publicado` para empezar las pruebas. Frases, pasos y textos los redactó el agente a partir de la lista; falta revisión (ver pendientes). `PLA-001` es `nivel = 'asesor'` (sin pasos: el bot pide datos y escala) porque el usuario no dio una solución que el cliente pueda hacer solo. `PAN-004` va en la categoría `contenido-no-se-actualiza`, junto a `PAN-001`: es lo que sigue cuando el internet sí funciona. |
| 2026-12-09 | **Supabase CLI no vuelve a correr un seed ya enviado** aunque el archivo cambie; solo corre los archivos nuevos (hay que agregarlos a `sql_paths` en `supabase/config.toml`). Comprobado en local y con `--dry-run` contra el proyecto real. Por eso no se editan los seeds ya enviados (02, 03). |
| 2026-12-09 | Seed 03 enviado a Supabase por el usuario. En remoto hay 5 artículos publicados. |
| 2026-12-09 | **El contenido se escribe en archivos**: un artículo por archivo en `contenido/articulos/CÓDIGO.md`, con el formato de `contenido/plantilla-articulo.md` (Markdown con partes fijas). Los 5 artículos ya están ahí, iguales a lo que dejaron los seeds. Los seeds 02 y 03 quedan como historia; los artículos nuevos y las correcciones van por archivo + script, no por seed. |
| 2026-12-09 | **Script de carga** en `bot/src/contenido/` (`pnpm contenido:revisar`, `contenido:cargar`, `contenido:publicar`). Reglas: lo nuevo entra como `borrador`; un artículo que ya existe no se toca sin `--actualizar`; `--actualizar` no cambia el estado (si está publicado, el cambio llega a los clientes de inmediato); las frases de origen `conversacion` nunca se quitan; `publicar` exige `--revisado-por`. Usa `supabase-js`, sin transacciones: si falla a medias, se repite con `--actualizar`. |
| 2026-12-09 | **Las categorías no se crean desde archivos**: son el menú del cliente y cambian poco. Una categoría nueva va en un seed nuevo (hasta que exista el panel). El script avisa si un artículo nombra una que no existe. |
| 2026-12-09 | "Datos a pedir" acepta solo `codigo_pantalla`, `foto`, `ciudad`, `usuario_plataforma` (lista en `leer-articulo.ts`). Para agregar otro hay que enseñarle al bot a pedirlo. |
| 2026-12-09 | Vitest 5.1.2 instalado en `bot/` (`pnpm test`). `bot/` todavía no tiene `lint` ni `build`; se revisa con `pnpm test` y `pnpm typecheck`. |
| 2026-12-09 | `supabase/seed/04_configuracion.sql`: las 7 claves de `configuracion`. Usa `on conflict do nothing` para no pisar valores editados en Supabase. `horario_atencion` = `null` (sin definir: el bot no usa el mensaje de fuera de horario); `minutos_para_abandono` = 1440 (supuesto del agente). |
| 2026-12-09 | Seed 04 (configuración) enviado a Supabase por el usuario; el remoto está al día. |
| 2026-12-09 | **Consultas de solo lectura a la base real**: `supabase db query --linked "select …"` funciona sin la API. Así se comprobó que los permisos son los de la migración 4: `service_role` tiene SELECT, INSERT, UPDATE y DELETE en `soporte`; `anon` y `authenticated` no tienen nada. El bot necesita escribir (`casos`, `consultas`, `mensajes_procesados`): no dejar a `service_role` solo con SELECT, y no dar permisos a `anon` ni `authenticated`. |
| 2026-12-09 | **Cómo probar contra una copia local sin `supabase start`**: Postgres 18 temporal (`initdb` en una carpeta temporal, con el esquema `extensions` y los roles `anon`, `authenticated`, `service_role`), `supabase db push --db-url "…?sslmode=disable" --include-seed`, la imagen `public.ecr.aws/supabase/postgrest` (ya está en Docker) apuntando a `host.docker.internal`, y un proxy que quite `/rest/v1`. En esa copia hay que dar `grant usage on schema extensions to service_role`; si no, `buscar_articulos` falla con "function similarity does not exist". En Supabase ese permiso viene de fábrica. |
| 2026-12-09 | Variables del bot para Supabase: `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`, en `bot/.env` (ignorado por git). `bot/src/config.ts` es el único archivo que lee `process.env`. |

## Supuestos (hechos por el agente, sin confirmar)

- El primer canal será **WhatsApp**, como en la v1. Chatwoot permite sumar otros después.
- La app `soporte_tecnico/` (hoy plantilla de Vite sin tocar) será el **panel para cargar y revisar contenido**. Por eso quedó en la Fase 6.
- El último commit se llama `soporte_tecnico_duo_print`: se asume que el soporte es de **DuoPrint**.

## Pendientes por confirmar con el usuario o el negocio

- [ ] **Exponer el esquema `soporte` en la API**: Supabase → Project Settings → Data API → *Exposed schemas*, agregar `soporte` y guardar. Sin esto `supabase-js` responde `PGRST106 Invalid schema: soporte` y el bot no puede leer nada. Después, `pnpm probar:supabase`. El usuario dijo haberlo hecho el 2026-12-09 ("con permiso de SELECT en todas las tablas"), pero la API seguía exponiendo solo `public` y `graphql_public`, y los permisos de la base no cambiaron: lo que hizo no quedó guardado o fue en otro lugar.
- [ ] **Revisar los pasos de `PAN-001`** con quien atiende soporte: ¿el equipo usa cable de red o wifi?, ¿el cliente puede apagar y encender la pantalla?, ¿cuánto tarda en bajar los videos al volver el internet? El artículo no tiene `revisado_por`.
- [ ] **Correr el script de carga contra Supabase real** cuando el esquema esté expuesto: `pnpm contenido:cargar --ensayo` debe decir "sin cambios" en los 5 artículos. Hasta ahora solo se probó contra una copia local.
- [ ] **Revisar los textos de `configuracion`** (seed 04) con el negocio: saludo, nombre con el que se presenta el bot, horario de los asesores, y si 24 horas sin respuesta es un buen plazo para dar un caso por abandonado.
- [ ] **Revisar los artículos del seed 03** con quien atiende soporte. Para corregir: cambiar el archivo en `contenido/articulos/` y `pnpm contenido:cargar --actualizar`. Al aprobar: `pnpm contenido:publicar CÓDIGO --revisado-por "Nombre"`.
  - `PAN-002`: ¿qué medidas y qué peso máximo debe tener un video? Hoy el paso solo dice "quita ese video y deja uno que antes funcionaba". ¿"Desconectado" es de la corriente (así se interpretó) o de internet?
  - `PAN-003`: ¿qué ve el cliente en la pantalla LG cuando falla (negro, menú de LG, "sin señal")? Si se ve en negro, se confunde con `PAN-002`. ¿Todos los clientes con LG tienen el control remoto?
  - `PAN-004`: ¿qué debe desbloquear el equipo de sistemas (direcciones, puertos)? Hoy el paso solo dice que permitan la conexión del equipo.
  - `PLA-001`: ¿dónde aparece el mensaje (en la pantalla o en la plataforma)?, ¿cómo se renueva la licencia y quién lo hace? Se puso ámbito `plataforma` y nivel `asesor` como supuesto.
- [ ] **Artículos que se parecen entre sí**: con los 5 cargados el correcto salió primero en las 15 frases de prueba, pero a veces por poco: "pantalla sin contenido" `PAN-003` 1.00 / `PAN-001` 0.85; "no sale la publicidad" `PAN-003` 0.69 / `PAN-001` 0.68; "la pantalla está prendida pero no muestra nada" `PAN-003` 0.81 / `PAN-002` 0.73; "el video no carga" `PAN-004` 1.00 / `PAN-001` 0.78. Cuando el segundo queda cerca del primero, el motor (Fase 4) debe preguntar en vez de elegir.
- [ ] **Umbrales de la búsqueda**: en las pruebas con el seed el artículo correcto siempre salió primero (puntaje 0.55–1.00), pero una pregunta sin artículo ("cuánto cuesta una pantalla nueva") sacó 0.50 por compartir la palabra "pantalla". El puntaje solo no alcanza para decidir "no hay artículo"; se ajusta en la Fase 4 con mensajes reales. Con solo `PAN-001` cargado pasa lo mismo: sus consultas sacan 0.59–1.00, pero "la pantalla no enciende" (otro problema) saca 0.52. El bot necesita un puntaje mínimo cercano a 0.6 para responder; por debajo, escalar.
- [ ] **Chatwoot local y de producción contra la misma base**: `casos` se identifica por `chatwoot_conversation_id`, que se repite entre instalaciones de Chatwoot. Usar proyectos de Supabase distintos para pruebas y producción, o limpiar los datos de prueba antes de salir.
- [ ] Crear el bucket `soporte-medios` en Storage cuando haya fotos o manuales que subir.
- [ ] **Motor de respuesta**: reglas, IA o ambas (PLAN Fase 4).
- [ ] **Canal**: ¿WhatsApp? ¿Con qué número? ¿También chat dentro de la plataforma?
- [ ] **Empresa y marca** que da el soporte, y nombre con el que se presenta el bot.
- [ ] **Nombre y dirección de la plataforma** de pantallas. ¿Tiene API para consultar si una pantalla está en línea? ¿Quién la mantiene?
- [ ] **Quién escribe y quién aprueba** los artículos.
- [ ] **De dónde sale el contenido inicial**: ¿hay manuales, conversaciones anteriores o una lista de problemas frecuentes?
- [ ] **Modelos de pantalla** que se venden y cómo identifica el cliente la suya (¿tiene un código visible?).
- [ ] **Horario de los asesores** y qué dice el bot fuera de horario.
- [ ] **Cuántas conversaciones de soporte** hay al mes, aproximado.
- [ ] Confirmar el uso de `soporte_tecnico/` (ver Supuestos).
- [ ] VPS de producción: proveedor y dominio.

## Lo que ya se sabe de Chatwoot local (heredado de la v1)

Detalle completo en [../cotizador_v1/plan-chatwoot-selfhost.md](../cotizador_v1/plan-chatwoot-selfhost.md).

- Está en `C:\Users\Personal\Documents\Trabajo\GrupoCave\chatwoot-local\`, **fuera del repo**. Se abre en `http://localhost:3000`. Usa unos 3–4 GB de RAM: apagarlo con `docker compose stop` cuando no se use.
- Ya tiene el Agent Bot **"Cotizador"** y las bandejas "Prueba Web" y "Cotizador bot pruebas" de la v1. **No cambiarlos.** Soporte crea su propio bot y su propia bandeja.
- El bot de la v1 usa el puerto `3001`. El de soporte usará el **`3002`**.
- Chatwoot llama al bot por `http://host.docker.internal:<puerto>`. Para que funcione hicieron falta dos ajustes, ya aplicados:
  - `SAFE_FETCH_ALLOW_PRIVATE_NETWORK=true` en el `.env` de Chatwoot (solo pruebas locales).
  - `extra_hosts` con IPv4 fija en `docker-compose.yml` (`host.docker.internal:192.168.65.254`); con `host-gateway` entraba una IPv6 que no responde.
- **Chatwoot Cloud sin plan de pago bloquea la API** (error 403). Por eso se usa self-hosted.
- Para WhatsApp, Meta tiene que llegar a Chatwoot por una dirección pública: túnel de Cloudflare y `FRONTEND_URL` con esa dirección. La dirección del túnel rápido cambia en cada reinicio.
- **No tocar** el número de Raume (+593 98 573 6875), su bandeja en Chatwoot Cloud ni el webhook de la app de Meta "PRUEBA AUTOMATICA".
- Un número de WhatsApp envía sus mensajes a un solo lugar. Si el número de prueba de Meta (+1 555 158 4194) se usa para soporte, deja de servir al cotizador mientras tanto.

## Notas para agentes

- `soporte_tecnico/` sigue siendo la plantilla de Vite. No construir sobre ella hasta la Fase 6.
- No modificar `cotizador_v1/` desde este proyecto. Se puede leer y copiar código de ahí.
- **Nunca** guardar credenciales en el repo ni en este archivo. El usuario ya escribió una contraseña de producción en un chat anterior (2026-12-09) y se le recomendó cambiarla.
- No usar datos reales de clientes en pruebas, `seed/`, `contenido/` ni commits.
- Al terminar una tarea: marcarla en [PLAN.md](PLAN.md) y anotar aquí cualquier decisión nueva.
