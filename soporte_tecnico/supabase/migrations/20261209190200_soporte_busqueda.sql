-- Migración 3 — Triggers de "busqueda" y "actualizado_en", función buscar_articulos
-- y vista v_consultas_sin_respuesta.

-- ---------------------------------------------------------------------------
-- articulos.busqueda: título + frases (peso A) y problema (peso B).
-- Se recalcula al guardar el artículo y al cambiar sus frases.
-- ---------------------------------------------------------------------------
create function soporte.articulos_antes_de_guardar()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_frases text;
begin
  select string_agg(f.frase, E'\n')
    into v_frases
    from soporte.articulo_frases f
   where f.articulo_id = new.id;

  new.busqueda :=
    setweight(to_tsvector('pg_catalog.spanish', soporte.normalizar(new.titulo)), 'A')
    || setweight(to_tsvector('pg_catalog.spanish', soporte.normalizar(coalesce(v_frases, ''))), 'A')
    || setweight(to_tsvector('pg_catalog.spanish', soporte.normalizar(new.problema)), 'B');

  if tg_op = 'UPDATE' then
    new.actualizado_en := now();
  end if;
  return new;
end;
$$;

create trigger articulos_antes_de_guardar
  before insert or update on soporte.articulos
  for each row execute function soporte.articulos_antes_de_guardar();

-- Al cambiar una frase se "toca" su artículo, y el trigger de arriba recalcula "busqueda".
create function soporte.articulo_frases_despues_de_cambiar()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' then
    update soporte.articulos set busqueda = busqueda where id = old.articulo_id;
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.articulo_id <> old.articulo_id) then
    update soporte.articulos set busqueda = busqueda where id = new.articulo_id;
  end if;
  return null;
end;
$$;

create trigger articulo_frases_despues_de_cambiar
  after insert or update or delete on soporte.articulo_frases
  for each row execute function soporte.articulo_frases_despues_de_cambiar();

-- ---------------------------------------------------------------------------
-- configuracion.actualizado_en
-- ---------------------------------------------------------------------------
create function soporte.marcar_actualizado_en()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.actualizado_en := now();
  return new;
end;
$$;

create trigger configuracion_marcar_actualizado_en
  before update on soporte.configuracion
  for each row execute function soporte.marcar_actualizado_en();

-- ---------------------------------------------------------------------------
-- buscar_articulos: artículos publicados que se parecen a lo que escribió el cliente.
--
-- Dos formas de medir, las dos entre 0 y 1:
--   puntaje_frases  parecido por trigramas entre el mensaje y la frase (o el título) que más
--                   se le parece. Aguanta errores de tipeo: "pantaya" ~ "pantalla".
--   puntaje_texto   texto completo en español sobre "busqueda": qué parte de las palabras del
--                   mensaje aparece en el artículo.
-- "puntaje" es el mayor de los dos. Los parciales se devuelven para desempatar y para
-- ajustar los umbrales en la Fase 4.
--
-- p_ambito: 'pantalla' o 'plataforma'. Incluye también las categorías de ámbito 'general'.
-- El filtro por modelo de pantalla (p_modelo_id) se agrega en la Fase 5, con articulo_modelos.
-- ---------------------------------------------------------------------------
create function soporte.buscar_articulos(
  p_texto           text,
  p_ambito          text default null,
  p_limite          int  default 5,
  p_puntaje_minimo  real default 0.2
)
returns table (
  articulo_id     uuid,
  codigo          text,
  titulo          text,
  categoria_id    uuid,
  ambito          text,
  nivel           text,
  puntaje         real,
  puntaje_frases  real,
  puntaje_texto   real,
  frase_parecida  text
)
language sql
stable
set search_path = extensions, public
as $$
  with entrada as (
    select soporte.normalizar(p_texto) as texto
  ),
  consulta as (
    -- plainto_tsquery une las palabras con "y"; se cambia a "o" para que un mensaje largo
    -- no tenga que coincidir entero. Si solo hay palabras vacías ("no", "la"), queda nulo.
    select e.texto,
           nullif(replace(plainto_tsquery('pg_catalog.spanish', e.texto)::text, '&', '|'), '')::tsquery as palabras
      from entrada e
     where btrim(e.texto) <> ''
  ),
  puntuados as (
    select a.id,
           a.codigo,
           a.titulo,
           a.categoria_id,
           c.ambito,
           a.nivel,
           coalesce(mejor.parecido, 0)::real as puntaje_frases,
           coalesce(ts_rank(a.busqueda, q.palabras), 0)::real as puntaje_texto,
           mejor.frase as frase_parecida
      from consulta q
      join soporte.articulos a on a.estado = 'publicado'
      join soporte.categorias c on c.id = a.categoria_id
      left join lateral (
        select t.frase,
               greatest(
                 similarity(soporte.normalizar(t.frase), q.texto),
                 word_similarity(soporte.normalizar(t.frase), q.texto)
               ) as parecido
          from (
            select f.frase from soporte.articulo_frases f where f.articulo_id = a.id
            union all
            select a.titulo
          ) t
         order by parecido desc
         limit 1
      ) mejor on true
     where p_ambito is null or c.ambito in (p_ambito, 'general')
  )
  select p.id,
         p.codigo,
         p.titulo,
         p.categoria_id,
         p.ambito,
         p.nivel,
         greatest(p.puntaje_frases, p.puntaje_texto) as puntaje,
         p.puntaje_frases,
         p.puntaje_texto,
         p.frase_parecida
    from puntuados p
   where greatest(p.puntaje_frases, p.puntaje_texto) >= p_puntaje_minimo
   order by greatest(p.puntaje_frases, p.puntaje_texto) desc,
            p.puntaje_frases + p.puntaje_texto desc,
            p.codigo
   limit greatest(p_limite, 1);
$$;
comment on function soporte.buscar_articulos(text, text, int, real) is
  'Artículos publicados que se parecen al mensaje del cliente, con puntaje de 0 a 1. Combina texto completo en español y parecido por trigramas con las frases.';

-- ---------------------------------------------------------------------------
-- v_consultas_sin_respuesta: lista de trabajo para escribir artículos nuevos.
-- security_invoker: la vista respeta el RLS de quien la consulta.
-- ---------------------------------------------------------------------------
create view soporte.v_consultas_sin_respuesta
with (security_invoker = true)
as
select q.id,
       q.creado_en,
       q.texto,
       q.resultado,
       q.util,
       q.motor,
       q.candidatos,
       q.articulo_id,
       a.codigo as articulo_codigo,
       a.titulo as articulo_titulo,
       q.caso_id,
       c.chatwoot_conversation_id,
       c.estado as caso_estado,
       c.motivo_escalamiento
  from soporte.consultas q
  join soporte.casos c on c.id = q.caso_id
  left join soporte.articulos a on a.id = q.articulo_id
 where q.resultado = 'sin_respuesta' or q.util is false
 order by q.creado_en desc;
comment on view soporte.v_consultas_sin_respuesta is
  'Consultas sin respuesta o que no le sirvieron al cliente, las más recientes primero.';
