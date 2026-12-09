-- Migración 2 — Grupo B (operación del bot).

-- ---------------------------------------------------------------------------
-- casos: un caso = un problema atendido. Guarda también en qué punto va el bot.
-- ---------------------------------------------------------------------------
create table soporte.casos (
  id                        uuid primary key default gen_random_uuid(),
  chatwoot_conversation_id  bigint not null,
  chatwoot_inbox_id         bigint not null,
  -- Sin clave foránea por ahora: "contactos" y "pantallas" se crean en la Fase 5.
  contacto_id               uuid,
  pantalla_id               uuid,
  categoria_id              uuid references soporte.categorias (id),
  articulo_id               uuid references soporte.articulos (id),
  paso_actual               int check (paso_actual > 0),
  estado                    text not null default 'bot'
                            check (estado in ('bot', 'escalado', 'resuelto_bot', 'resuelto_asesor', 'abandonado')),
  intentos_fallidos         int not null default 0 check (intentos_fallidos >= 0),
  motivo_escalamiento       text
                            check (motivo_escalamiento in
                              ('cliente_lo_pidio', 'sin_articulo', 'no_funciono', 'requiere_persona', 'error_bot')),
  resumen                   text,
  datos                     jsonb not null default '{}'::jsonb,
  abierto_en                timestamptz not null default now(),
  escalado_en               timestamptz,
  cerrado_en                timestamptz
);
-- Un solo caso abierto por conversación.
create unique index casos_un_abierto_por_conversacion_idx
  on soporte.casos (chatwoot_conversation_id)
  where estado in ('bot', 'escalado');
create index casos_conversacion_idx on soporte.casos (chatwoot_conversation_id, abierto_en desc);
create index casos_categoria_id_idx on soporte.casos (categoria_id);
create index casos_articulo_id_idx on soporte.casos (articulo_id);

comment on table soporte.casos is 'Un caso = un problema atendido. Una conversación puede tener varios casos en el tiempo, pero solo uno abierto.';
comment on column soporte.casos.paso_actual is '"orden" del último paso enviado del artículo que se sigue.';
comment on column soporte.casos.resumen is 'Lo que va en la nota privada para el asesor.';
comment on column soporte.casos.datos is 'Datos recogidos: código de pantalla, ciudad, etc.';
comment on column soporte.casos.contacto_id is 'Se llena desde la Fase 5 (la clave foránea se agrega ahí).';
comment on column soporte.casos.pantalla_id is 'Se llena desde la Fase 5 (la clave foránea se agrega ahí).';

-- ---------------------------------------------------------------------------
-- consultas: cada pregunta que el bot intentó responder.
-- ---------------------------------------------------------------------------
create table soporte.consultas (
  id                   uuid primary key default gen_random_uuid(),
  caso_id              uuid not null references soporte.casos (id) on delete cascade,
  chatwoot_message_id  bigint not null,
  texto                text not null,
  candidatos           jsonb not null default '[]'::jsonb,
  articulo_id          uuid references soporte.articulos (id),
  resultado            text not null
                       check (resultado in ('respondida', 'aclaracion', 'sin_respuesta', 'escalada')),
  util                 boolean,
  motor                text not null,
  ms                   int not null check (ms >= 0),
  creado_en            timestamptz not null default now()
);
create index consultas_caso_id_idx on soporte.consultas (caso_id);
create index consultas_articulo_id_idx on soporte.consultas (articulo_id);
create index consultas_creado_en_idx on soporte.consultas (creado_en desc);

comment on table soporte.consultas is 'Registro de cada pregunta que el bot intentó responder, también las que no tuvieron respuesta.';
comment on column soporte.consultas.candidatos is 'Artículos encontrados y su puntaje.';
comment on column soporte.consultas.util is 'Respuesta del cliente a "¿Te sirvió?".';
comment on column soporte.consultas.motor is 'Qué motor respondió.';
comment on column soporte.consultas.ms is 'Tiempo que tardó, en milisegundos.';

-- ---------------------------------------------------------------------------
-- mensajes_procesados: evita responder dos veces si Chatwoot reenvía un webhook.
-- ---------------------------------------------------------------------------
create table soporte.mensajes_procesados (
  chatwoot_message_id  bigint primary key,
  recibido_en          timestamptz not null default now()
);
create index mensajes_procesados_recibido_en_idx on soporte.mensajes_procesados (recibido_en);

comment on table soporte.mensajes_procesados is 'Mensajes de Chatwoot ya atendidos. Borrar los de más de 30 días.';

-- ---------------------------------------------------------------------------
-- configuracion: ajustes y textos de sistema que se cambian sin volver a publicar el bot.
-- ---------------------------------------------------------------------------
create table soporte.configuracion (
  clave           text primary key,
  valor           jsonb not null,
  descripcion     text not null default '',
  actualizado_en  timestamptz not null default now()
);

comment on table soporte.configuracion is 'Ajustes y textos de sistema del bot (saludo, horario, límites).';
