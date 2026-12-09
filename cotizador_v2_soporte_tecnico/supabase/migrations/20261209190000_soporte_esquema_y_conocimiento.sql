-- Migración 1 — Esquema "soporte", extensiones y grupo A (conocimiento).
-- Diseño en PLAN.md. No toca nada del esquema "public".

-- En Supabase las extensiones viven en el esquema "extensions".
-- Se deja "public" en la ruta por si alguna ya estaba instalada ahí.
set search_path = public, extensions;

create schema if not exists soporte;
comment on schema soporte is 'Bot de soporte técnico: base de conocimiento y operación del bot.';

create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm with schema extensions;

-- Texto en minúsculas y sin tildes. Es la única forma de comparar textos en el esquema:
-- la usan el índice de frases, el trigger de "busqueda" y buscar_articulos.
-- Se marca "immutable" para poder usarla en un índice (unaccent sola no lo permite).
create function soporte.normalizar(p_texto text)
returns text
language sql
immutable
strict
parallel safe
set search_path = extensions, public
as $$
  select lower(unaccent(p_texto));
$$;
comment on function soporte.normalizar(text) is 'Minúsculas y sin tildes, para comparar textos.';

-- ---------------------------------------------------------------------------
-- categorias: cómo se agrupan los problemas. También es el menú del cliente.
-- ---------------------------------------------------------------------------
create table soporte.categorias (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  nombre      text not null,
  texto_menu  text not null,
  ambito      text not null check (ambito in ('pantalla', 'plataforma', 'general')),
  padre_id    uuid references soporte.categorias (id),
  orden       int not null default 0,
  activa      boolean not null default true,
  constraint categorias_padre_distinto check (padre_id is null or padre_id <> id)
);
create index categorias_padre_id_idx on soporte.categorias (padre_id);

comment on table soporte.categorias is 'Agrupa los problemas. También sirve de menú para el cliente.';
comment on column soporte.categorias.texto_menu is 'Lo que lee el cliente en el menú.';

-- ---------------------------------------------------------------------------
-- articulos: un artículo = un problema y su solución. Tabla central.
-- ---------------------------------------------------------------------------
create table soporte.articulos (
  id               uuid primary key default gen_random_uuid(),
  codigo           text not null unique check (codigo ~ '^[A-Z]+-[0-9]+$'),
  categoria_id     uuid not null references soporte.categorias (id),
  titulo           text not null,
  problema         text not null,
  cuando_aplica    text,
  respuesta_corta  text,
  nivel            text not null default 'cliente'
                   check (nivel in ('cliente', 'asesor', 'tecnico_en_sitio')),
  datos_a_pedir    text[] not null default '{}',
  estado           text not null default 'borrador'
                   check (estado in ('borrador', 'publicado', 'archivado')),
  revisado_por     text,
  revisado_en      timestamptz,
  busqueda         tsvector not null default ''::tsvector,
  creado_en        timestamptz not null default now(),
  actualizado_en   timestamptz not null default now()
);
create index articulos_categoria_id_idx on soporte.articulos (categoria_id);
create index articulos_busqueda_idx on soporte.articulos using gin (busqueda);

comment on table soporte.articulos is 'Un artículo = un problema y su solución. El bot solo usa los de estado "publicado".';
comment on column soporte.articulos.codigo is 'Referencia corta para personas: PAN-001, PLA-014.';
comment on column soporte.articulos.nivel is 'Quién puede resolverlo. Si no es "cliente", el bot no da pasos: pide los datos y escala.';
comment on column soporte.articulos.busqueda is 'Título + problema + frases, en español y sin tildes. La llena un trigger; no escribirla a mano.';

-- ---------------------------------------------------------------------------
-- articulo_frases: las formas en que la gente describe el mismo problema.
-- ---------------------------------------------------------------------------
create table soporte.articulo_frases (
  id           uuid primary key default gen_random_uuid(),
  articulo_id  uuid not null references soporte.articulos (id) on delete cascade,
  frase        text not null check (btrim(frase) <> ''),
  origen       text not null default 'manual' check (origen in ('manual', 'conversacion'))
);
-- Una misma frase no se repite dentro de un artículo (sin importar tildes ni mayúsculas).
create unique index articulo_frases_unica_idx
  on soporte.articulo_frases (articulo_id, soporte.normalizar(frase));
create index articulo_frases_frase_trgm_idx
  on soporte.articulo_frases using gin (soporte.normalizar(frase) gin_trgm_ops);

comment on table soporte.articulo_frases is 'Formas en que la gente describe el problema de un artículo. Es lo que más mejora la búsqueda.';
comment on column soporte.articulo_frases.frase is 'Frase completa, como la diría el cliente ("no prende"). No palabras sueltas: una sola palabra coincide con casi todo.';
comment on column soporte.articulo_frases.origen is '"manual" o "conversacion" (tomada de una consulta real).';

-- ---------------------------------------------------------------------------
-- articulo_pasos: la solución, paso por paso.
-- ---------------------------------------------------------------------------
create table soporte.articulo_pasos (
  id            uuid primary key default gen_random_uuid(),
  articulo_id   uuid not null references soporte.articulos (id) on delete cascade,
  orden         int not null check (orden > 0),
  instruccion   text not null,
  verificacion  text,
  constraint articulo_pasos_orden_unico unique (articulo_id, orden),
  -- Permite que articulo_medios exija que el paso sea del mismo artículo.
  constraint articulo_pasos_id_articulo_unico unique (id, articulo_id)
);

comment on table soporte.articulo_pasos is 'Pasos de la solución. El bot envía uno, pregunta si funcionó y sigue.';
comment on column soporte.articulo_pasos.verificacion is 'Pregunta para saber si funcionó: "¿Ya se ve la imagen?".';

-- ---------------------------------------------------------------------------
-- articulo_medios: fotos, videos o manuales de un artículo o de un paso.
-- ---------------------------------------------------------------------------
create table soporte.articulo_medios (
  id           uuid primary key default gen_random_uuid(),
  articulo_id  uuid not null references soporte.articulos (id) on delete cascade,
  paso_id      uuid,
  tipo         text not null check (tipo in ('imagen', 'video', 'pdf')),
  ruta         text not null,
  descripcion  text not null,
  -- Si el medio es de un paso, ese paso tiene que ser del mismo artículo.
  constraint articulo_medios_paso_fk foreign key (paso_id, articulo_id)
    references soporte.articulo_pasos (id, articulo_id) on delete cascade
);
create index articulo_medios_articulo_id_idx on soporte.articulo_medios (articulo_id);
create index articulo_medios_paso_id_idx on soporte.articulo_medios (paso_id);

comment on table soporte.articulo_medios is 'Fotos, videos o manuales que acompañan un artículo o un paso.';
comment on column soporte.articulo_medios.ruta is 'Ruta en Supabase Storage, bucket "soporte-medios".';

-- ---------------------------------------------------------------------------
-- avisos: problemas generales en curso. El bot los informa antes de diagnosticar.
-- ---------------------------------------------------------------------------
create table soporte.avisos (
  id            uuid primary key default gen_random_uuid(),
  titulo        text not null,
  mensaje       text not null,
  ambito        text not null check (ambito in ('pantalla', 'plataforma', 'general')),
  categoria_id  uuid references soporte.categorias (id),
  desde         timestamptz not null default now(),
  hasta         timestamptz,
  activo        boolean not null default true,
  constraint avisos_fechas_en_orden check (hasta is null or hasta > desde)
);
create index avisos_categoria_id_idx on soporte.avisos (categoria_id);
create index avisos_activos_idx on soporte.avisos (desde) where activo;

comment on table soporte.avisos is 'Problemas generales en curso (ej. la plataforma está caída).';
comment on column soporte.avisos.mensaje is 'Lo que se le dice al cliente.';
comment on column soporte.avisos.hasta is 'Nulo = hasta que se desactive.';
