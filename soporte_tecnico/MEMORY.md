# MEMORY.md — Lo que todo agente debe saber

Memoria compartida del proyecto. Leer siempre al empezar. Mantenerla corta: lo viejo o superado va a [MEMORY_historial.md](MEMORY_historial.md). **Agregar aquí** cada decisión nueva (con fecha) y mover los pendientes a "Decisiones" cuando se resuelvan.

## Contexto esencial

- Proyecto: **Soporte técnico v2** de **Grupo Cave**. Bot de primera respuesta para soporte.
- Atiende dos temas: **pantallas publicitarias** (el equipo) y **la plataforma** donde se administran.
- El bot responde con lo que está en la **base de conocimiento en Supabase**. Si no sabe, pasa a un **asesor** en Chatwoot.
- País: **Ecuador**. Idioma: **español**.
- Carpeta: `bots_whatsapp/soporte_tecnico/` (antes `cotizador_v2_soporte_tecnico`, renombrada el 2026-12-11). El repositorio git es `bots_whatsapp` y también contiene `cotizador/` (cotizador de PDF y su bot de WhatsApp), que es un proyecto **aparte**: no se comparte código entre los dos.
- La subcarpeta `soporte_tecnico/soporte_tecnico/` (plantilla de Vite) se conserva para el futuro **panel** (decisión del usuario, 2026-12-11).
- El `project_id` de `supabase/config.toml` sigue siendo `cotizador_v2_soporte_tecnico` a propósito: es el nombre de los contenedores locales de Supabase y cambiarlo crearía una base local nueva y vacía.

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
| 2026-12-09 | **El contenido se escribe en archivos**: un artículo por archivo en `contenido/articulos/CÓDIGO.md`, con el formato de `contenido/plantilla-articulo.md` (Markdown con partes fijas). Los 5 artículos ya están ahí, iguales a lo que dejaron los seeds. Los seeds 02 y 03 quedan como historia; los artículos nuevos y las correcciones van por archivo + script, no por seed. |
| 2026-12-09 | **Script de carga** en `bot/src/contenido/` (`pnpm contenido:revisar`, `contenido:cargar`, `contenido:publicar`). Reglas: lo nuevo entra como `borrador`; un artículo que ya existe no se toca sin `--actualizar`; `--actualizar` no cambia el estado (si está publicado, el cambio llega a los clientes de inmediato); las frases de origen `conversacion` nunca se quitan; `publicar` exige `--revisado-por`. Usa `supabase-js`, sin transacciones: si falla a medias, se repite con `--actualizar`. |
| 2026-12-09 | **Las categorías no se crean desde archivos**: son el menú del cliente y cambian poco. Una categoría nueva va en un seed nuevo (hasta que exista el panel). El script avisa si un artículo nombra una que no existe. |
| 2026-12-09 | "Datos a pedir" acepta solo `codigo_pantalla`, `foto`, `ciudad`, `usuario_plataforma` (lista en `leer-articulo.ts`). Para agregar otro hay que enseñarle al bot a pedirlo. |
| 2026-12-09 | Vitest 5.1.2 instalado en `bot/` (`pnpm test`). `bot/` todavía no tiene `lint` ni `build`; se revisa con `pnpm test` y `pnpm typecheck`. |
| 2026-12-09 | `supabase/seed/04_configuracion.sql`: las 7 claves de `configuracion`. Usa `on conflict do nothing` para no pisar valores editados en Supabase. `horario_atencion` = `null` (sin definir: el bot no usa el mensaje de fuera de horario); `minutos_para_abandono` = 1440 (supuesto del agente). |
| 2026-12-09 | **Consultas de solo lectura a la base real**: `supabase db query --linked "select …"` funciona sin la API. Así se comprobó que los permisos son los de la migración 4: `service_role` tiene SELECT, INSERT, UPDATE y DELETE en `soporte`; `anon` y `authenticated` no tienen nada. El bot necesita escribir (`casos`, `consultas`, `mensajes_procesados`): no dejar a `service_role` solo con SELECT, y no dar permisos a `anon` ni `authenticated`. |
| 2026-12-09 | **Fase 3, bot conectado a Chatwoot** (`bot/src/`): `index.ts` (servidor, puerto 3002), `chatwoot/` (cliente, eventos, firma), `conversacion/` (flujo y funciones puras), `conocimiento/` (Supabase y registro en memoria), `motor/`. Comandos: `pnpm bot:dev`, `pnpm bot:probar` (simulador), `pnpm test`, `pnpm typecheck`. |
| 2026-12-09 | Estado del bot dentro del caso: `casos.datos` guarda qué respuesta espera (`esperando`: problema, aclaracion, menu, verificacion, datos), las opciones ofrecidas, los datos que faltan pedir, los recogidos, la consulta con la que se eligió el artículo y la última actividad. No hizo falta cambiar tablas. |
| 2026-12-09 | Primer motor (`motor/busqueda.ts`, nombre `busqueda`): usa `buscar_articulos`; responde solo si el mejor puntaje es **0.6 o más**; si el segundo queda a menos de **0.1** del primero, pregunta cuál es (hasta 3 opciones). Supuestos del agente a partir de las pruebas; se ajustan en la Fase 4. |
| 2026-12-09 | Reglas del flujo (supuestos del agente): un saludo solo recibe `mensaje_saludo` sin registrar consulta; antes de escalar por `no_funciono` o `requiere_persona` se piden los "datos a pedir" del artículo (con `ASESOR` no se pide nada); si a mitad de los pasos el cliente cuenta otro problema que coincide con otro artículo, se sigue con ese; al resolverse con el bot la conversación pasa a `resolved` en Chatwoot, y un "gracias" después no abre un caso nuevo; un caso `escalado` cuya conversación vuelve a `pending` se cierra como `resuelto_asesor`; el abandono se revisa al llegar el siguiente mensaje (no hay tarea periódica). |
| 2026-12-09 | Textos de sistema nuevos en `supabase/seed/05_textos_del_bot.sql` (con `on conflict do nothing`). `bot/src/conversacion/configuracion.ts` tiene los mismos como respaldo si falta una clave; la configuración se relee cada minuto. |
| 2026-12-09 | Chatwoot local: Agent Bot **"Soporte"** (id 2, cuenta 3) con webhook `http://host.docker.internal:3002/webhooks/chatwoot` firmado con el secreto del bot (`CHATWOOT_WEBHOOK_SECRET`), y bandeja web **"Soporte Web pruebas"** (id 3). Creados con `rails runner`; token y secreto solo en `bot/.env`. Si el bot no responde, Chatwoot pasa la conversación a `open` solo. |
| 2026-12-09 | **Prueba desde el teléfono** (decisión del usuario): mientras dure, la bandeja de WhatsApp "Cotizador bot pruebas" (id 2) usa el bot "Soporte" en vez de "Cotizador"; el cotizador no responde por WhatsApp. No se tocó Meta ni el bot "Cotizador". Para devolverla, desde `chatwoot_local`: `docker compose exec rails bundle exec rails runner 'AgentBotInbox.find_by!(inbox_id: 2).update!(agent_bot: AgentBot.find_by!(name: "Cotizador", account_id: 3))'`. |
| 2026-12-09 | Variables del bot para Supabase: `SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY`, en `bot/.env` (ignorado por git). `bot/src/config.ts` es el único archivo que lee `process.env`. |
| 2026-12-09 | **El esquema `soporte` ya está expuesto en la API** (lo hizo el usuario). `pnpm probar:supabase`, `pnpm contenido:cargar` y el simulador funcionan contra Supabase real, y `service_role` puede escribir. La copia local en Docker (`soporte-prueba-db`, `soporte-prueba-rest` y el proxy) ya no hace falta. |
| 2026-12-09 | **Cuándo un "sí" cierra el caso** (`respuestaSiNo(texto, pregunta)` en `conversacion/interpretar.ts`; arregla la falla de la conversación 3 de WhatsApp, donde "Si esta conectado" cerró el caso). Vale como sí: una frase que dice que ya funciona ("ya se ve", "ya está", "funcionó"), 👍, o un mensaje que empieza con "sí/ya/listo" y no dice nada más o solo repite palabras de la pregunta del paso ("Si se ve" tras "¿Ya se ve la imagen?"). Si empieza con "sí" y dice otra cosa ("sí está conectado", "ya lo revisé"), no queda claro: el bot **repite la pregunta del paso** más `mensaje_pedir_si_o_no`. "Ok", "gracias", "dale" o "perfecto" solos tampoco cierran el caso (antes sí). A la segunda respuesta poco clara, pasa a un asesor (`max_intentos_fallidos`). |
| 2026-12-09 | **Los datos para el asesor se piden en un solo mensaje** (`escalar` y `recibirDato` en `conversacion/flujo.ts`): `mensaje_antes_de_datos` + una viñeta por dato. La siguiente respuesta, sea cual sea, pasa la conversación al asesor, para que no se quede escondida en `pending`. La respuesta se guarda tal como la escribió el cliente en `casos.datos.respuesta_datos` (ya no hay `recogidos` por campo) y la nota dice "Datos pedidos (código de pantalla, ciudad): …" o "Datos pedidos, sin respuesta: …". `casos.datos.pedir` guarda lo que se pidió y evita pedirlo dos veces; se borra si el caso cambia de artículo. Texto nuevo de `mensaje_antes_de_datos` en `configuracion.ts` y en el seed 05 (aún sin enviar). |
| 2026-12-09 | **Un problema escrito en vez de los datos no se guarda como dato** (falla de la conversación 6): si la respuesta coincide con un artículo con puntaje **0.85 o más** (`PUNTAJE_OTRO_PROBLEMA` en `flujo.ts`), se suma a "Lo que escribió el cliente" y los datos quedan "sin respuesta". El mismo mínimo vale para cambiar de artículo a mitad de los pasos, y un mensaje que empieza con "sí/ya/listo" nunca cambia de artículo. Es más alto que el 0.6 del motor porque las respuestas cortas se parecen a artículos por casualidad (búsqueda real: "la pantalla esta en la av amazonas…" 0.75 con `PAN-002`; "Si esta conectado" 0.65 y "ya lo revise" 0.61 con `PAN-004`). Supuesto del agente; se ajusta en la Fase 4. |
| 2026-12-09 | `PAN-003`: la respuesta corta ya no repite los botones ("Es una falla conocida de las pantallas LG y se arregla con el control remoto."). Cambiado en `contenido/articulos/PAN-003.md` y guardado en Supabase real con `pnpm contenido:cargar --actualizar` (sigue `publicado`, sin `revisado_por`). |
| 2026-12-09 | Después de pasar a un asesor el bot no responde (así está definido). Para seguir probando con la misma conversación hay que marcarla como resuelta en Chatwoot. |
| 2026-12-09 | **El bot corre contra Supabase real**: reiniciado con `pnpm bot:iniciar` desde `bot/` (usa `bot/.env`), en una pestaña de terminal de la app; puerto 3002. `pnpm bot:iniciar` no recarga solo: tras cambiar código hay que detenerlo (Ctrl-C) y volver a arrancarlo. Los casos de las pruebas anteriores quedaron en la copia local, no en Supabase. |
| 2026-12-14 | **Se retoman las pruebas de soporte** (decisión del usuario): la bandeja de WhatsApp "Cotizador bot pruebas" (id 2) había vuelto a "Cotizador" y se le asignó otra vez el bot "Soporte". "Prueba Web" (id 1) sigue con "Cotizador". La causa era `chatwoot_local/reconectar-meta.rb` (se corre al cambiar la URL del túnel), que siempre ponía "Cotizador"; desde ese día **respeta el bot que ya tenga la bandeja** y solo muestra cuál es. |
| 2026-12-14 | **Bot confirmado contra Supabase real** con un mensaje por el chat web "Soporte Web pruebas" (conversación 20): respondió el paso 1 de `PAN-001` y el caso y la consulta quedaron guardados. Son datos de prueba: limpiarlos antes de salir a clientes. |
| 2026-12-14 | **La bandeja de WhatsApp (id 2) se llama ahora "Soporte WhatsApp pruebas"** (pedido del usuario; antes "Cotizador bot pruebas", nombre que sigue en las notas viejas). Solo cambió el nombre: es el mismo número de prueba. Probado ese día por WhatsApp: el bot respondió y el mensaje quedó "leído". Si se devuelve al cotizador, cambiar también el nombre. |
| 2026-12-14 | **Tono más humano** (pedido del usuario: que no parezca un robot). Ya no hay "Paso 1 de 3", ni "Respóndeme SÍ o NO", ni "escribe ASESOR": el primer paso empieza con `frase_entendido` + la respuesta corta, y los siguientes con `frase_siguiente_paso`; si el sí/no no queda claro va `mensaje_pedir_si_o_no` + la pregunta del paso en un solo párrafo. **Un texto de `configuracion` puede ser una lista**: el bot alterna las formas según el id del mensaje (`decir()` en `flujo.ts`, `variantes` en la configuración). Los datos para el asesor van como viñetas sin signos de pregunta. Textos nuevos en `configuracion.ts` y en `supabase/seed/06_textos_mas_humanos.sql`, que sí reemplaza los de los seeds 04 y 05. Decisión del agente: el bot **no dice que es una persona** ni se pone nombre, y tampoco dice que es un bot; sigue ofreciendo pasar a un asesor. |
| 2026-12-14 | **El saludo es siempre la primera respuesta de cada caso** (pedido del usuario), aunque el cliente ya cuente su problema, y ahora también pregunta **dónde está la pantalla y qué plataforma usan**. Solo se salta si lo primero que pide es un asesor. Lo que el cliente escribió antes del saludo se guarda en `casos.datos.primer_mensaje`; cuando responde, el bot busca primero con eso y, si no coincide con ningún artículo, con la respuesta (`saludar` y `buscarConPrimerMensaje` en `flujo.ts`). La respuesta sobre el lugar y la plataforma no se separa en campos: llega al asesor dentro de "Lo que escribió el cliente". Reemplaza la regla anterior de "un saludo solo recibe `mensaje_saludo`": ahora lo recibe todo primer mensaje. El texto está en el seed 06, **aún sin enviar** (el usuario pidió corregir primero en local). |

## Supuestos (hechos por el agente, sin confirmar)

- El primer canal será **WhatsApp**, como en la v1. Chatwoot permite sumar otros después.
- La app `soporte_tecnico/` (hoy plantilla de Vite sin tocar) será el **panel para cargar y revisar contenido**. Por eso quedó en la Fase 6.
- El último commit se llama `soporte_tecnico_duo_print`: se asume que el soporte es de **DuoPrint**.

## Pendientes por confirmar con el usuario o el negocio

- [ ] **Limpiar los datos de prueba** de `soporte.casos` y `soporte.consultas` antes de salir a clientes.
- [ ] **Lo que dejó ver la prueba por WhatsApp del 2026-12-09** (conversaciones 3 y 6 a 11 de Chatwoot local) y sigue abierto. Las fallas del "sí", de los datos y la repetición de `PAN-003` ya están arregladas (ver Decisiones).
  - **`PAN-002` y `PAN-003` se confunden** (conversación 8): a "La pantalla esta encendida pero no muestra publicidad" el bot ofreció "1. La pantalla LG no muestra el contenido / 2. La pantalla está en negro" y el usuario eligió la 2. Falta saber con soporte qué ve el cliente cuando falla la LG, y si conviene quitar "LG" del título.
  - Los mensajes copiados del texto del artículo sacan puntaje 1.00; con otras palabras salió 0.70–0.83. Para medir de verdad hacen falta mensajes de clientes (Fase 4).
  - La respuesta a los datos llega al asesor como un solo texto, sin separar código, ciudad y foto. Si el cliente responde solo una parte, el asesor pide el resto.
- [ ] **Revisar los pasos de `PAN-001`** con quien atiende soporte: ¿el equipo usa cable de red o wifi?, ¿el cliente puede apagar y encender la pantalla?, ¿cuánto tarda en bajar los videos al volver el internet? El artículo no tiene `revisado_por`.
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
- [ ] **Devolver la bandeja de WhatsApp al bot "Cotizador"** al terminar la prueba de soporte (comando en Decisiones).
- [ ] **Enviar el seed 06** a Supabase (`supabase db push --include-seed`; el 05 ya estaba enviado, comprobado el 2026-12-14) y reiniciar el bot. Hasta entonces el bot real usa los textos viejos, menos `frase_entendido` y `frase_siguiente_paso`, que salen del respaldo del código. Revisar los textos con el negocio.
- [ ] **¿El bot se presenta con un nombre?** y qué responde si el cliente pregunta si habla con una persona. Hoy no dice ni una cosa ni la otra.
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

Detalle completo en [../chatwoot_local/plan-chatwoot-selfhost.md](../chatwoot_local/plan-chatwoot-selfhost.md).

- Está en `C:\Users\Personal\Documents\Trabajo\GrupoCave\bots_whatsapp\chatwoot_local\` (en el repo desde el 2026-12-11; el `.env` sigue fuera de git; el proyecto de Docker sigue llamándose `chatwoot-local`). Se abre en `http://localhost:3000`. Usa unos 3–4 GB de RAM: apagarlo con `docker compose stop` cuando no se use.
- Ya tiene el Agent Bot **"Cotizador"** y las bandejas "Prueba Web" y la de WhatsApp (id 2, hoy prestada a soporte como "Soporte WhatsApp pruebas") de la v1. **No cambiarlos** sin que el usuario lo pida. Soporte crea su propio bot y su propia bandeja.
- El bot de la v1 usa el puerto `3001`. El de soporte usará el **`3002`**.
- Chatwoot llama al bot por `http://host.docker.internal:<puerto>`. Para que funcione hicieron falta dos ajustes, ya aplicados:
  - `SAFE_FETCH_ALLOW_PRIVATE_NETWORK=true` en el `.env` de Chatwoot (solo pruebas locales).
  - `extra_hosts` con IPv4 fija en `docker-compose.yml` (`host.docker.internal:192.168.65.254`); con `host-gateway` entraba una IPv6 que no responde.
- **Chatwoot Cloud sin plan de pago bloquea la API** (error 403). Por eso se usa self-hosted.
- Para WhatsApp, Meta tiene que llegar a Chatwoot por una dirección pública: túnel de Cloudflare y `FRONTEND_URL` con esa dirección. La dirección del túnel rápido cambia en cada reinicio.
- **No tocar** el número de Raume (+593 98 573 6875), su bandeja en Chatwoot Cloud ni el webhook de la app de Meta "PRUEBA AUTOMATICA".
- Un número de WhatsApp envía sus mensajes a un solo lugar. Si el número de prueba de Meta (+1 555 158 4194) se usa para soporte, deja de servir al cotizador mientras tanto.

## Notas para agentes

- Historia (pruebas con la copia local de Supabase, seeds ya enviados) en [MEMORY_historial.md](MEMORY_historial.md).
- `soporte_tecnico/` sigue siendo la plantilla de Vite. No construir sobre ella hasta la Fase 6.
- No modificar `cotizador/` desde este proyecto. Se puede leer y copiar código de ahí.
- **Nunca** guardar credenciales en el repo ni en este archivo. El usuario ya escribió una contraseña de producción en un chat anterior (2026-12-09) y se le recomendó cambiarla.
- No usar datos reales de clientes en pruebas, `seed/`, `contenido/` ni commits.
- Al terminar una tarea: marcarla en [PLAN.md](PLAN.md) y anotar aquí cualquier decisión nueva.
