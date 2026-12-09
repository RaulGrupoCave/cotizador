-- Contenido REAL de soporte. Este es el seed que se envía a Supabase
-- (supabase db push --include-seed). El de ejemplo (01_ejemplo.sql) es solo para pruebas locales.
--
-- Artículo PAN-001: la consulta más común de soporte.
--   Problema: "no se actualizan los videos".
--   Causa:    el equipo está desconectado de internet.
--
-- Se puede correr más de una vez: actualiza el artículo y sus pasos con lo que diga este archivo.
-- No cambia el estado del artículo si ya existe (para no volver a publicar algo archivado).

insert into soporte.categorias (slug, nombre, texto_menu, ambito, orden) values
  ('contenido-no-se-actualiza', 'Contenido que no se actualiza', 'Los videos no se actualizan', 'general', 1)
on conflict (slug) do update
  set nombre = excluded.nombre,
      texto_menu = excluded.texto_menu,
      ambito = excluded.ambito,
      orden = excluded.orden;

insert into soporte.articulos
  (codigo, categoria_id, titulo, problema, cuando_aplica, respuesta_corta, nivel, datos_a_pedir, estado)
select
  'PAN-001',
  c.id,
  'Los videos no se actualizan en la pantalla',
  'Subí o cambié los videos en la plataforma, pero la pantalla sigue mostrando los anteriores.',
  'Cuando la pantalla está encendida y reproduce contenido, pero no el nuevo. No aplica si la pantalla está apagada o si la plataforma no deja subir el video.',
  'Casi siempre pasa porque el equipo de la pantalla se quedó sin internet. Sin conexión no puede descargar los videos nuevos.',
  'cliente',
  '{codigo_pantalla,ciudad}'::text[],
  'publicado'
from soporte.categorias c
where c.slug = 'contenido-no-se-actualiza'
on conflict (codigo) do update
  set categoria_id = excluded.categoria_id,
      titulo = excluded.titulo,
      problema = excluded.problema,
      cuando_aplica = excluded.cuando_aplica,
      respuesta_corta = excluded.respuesta_corta,
      nivel = excluded.nivel,
      datos_a_pedir = excluded.datos_a_pedir;

-- Frases: cómo lo dice la gente. Completas, no palabras sueltas.
insert into soporte.articulo_frases (articulo_id, frase)
select a.id, v.frase
from (values
  ('no se actualizan los videos'),
  ('los videos no se actualizan'),
  ('no se actualiza la pantalla'),
  ('no se actualiza el contenido'),
  ('subí un video y no aparece en la pantalla'),
  ('el video nuevo no sale en la pantalla'),
  ('sigue saliendo el video anterior'),
  ('la pantalla muestra los videos viejos'),
  ('cambié los videos y no se actualiza'),
  ('no cambia la publicidad en la pantalla'),
  ('no se reproduce el video nuevo'),
  ('no carga el contenido nuevo'),
  ('la pantalla no descarga los videos'),
  ('el equipo está sin internet'),
  ('la pantalla está desconectada de internet')
) as v (frase)
cross join soporte.articulos a
where a.codigo = 'PAN-001'
on conflict do nothing;

-- Pasos: uno a la vez. La verificación pregunta siempre si el problema quedó resuelto:
-- "sí" cierra el caso, "no" pasa al siguiente paso. Si ninguno funciona, pasa a un asesor.
insert into soporte.articulo_pasos (articulo_id, orden, instruccion, verificacion)
select a.id, v.orden, v.instruccion, v.verificacion
from (values
  (1,
   'Revisa que el equipo de la pantalla esté conectado a internet. Si usa cable de red y lo tienes a tu alcance, mira que esté bien enchufado.',
   'Espera unos minutos. ¿Ya se actualizaron los videos?'),
  (2,
   'Revisa que el internet del local funcione: conecta tu celular al mismo wifi y abre cualquier página. Si no abre, apaga el router, espera 1 minuto y vuelve a encenderlo.',
   'Cuando vuelva el internet, espera unos minutos. ¿Ya se actualizaron los videos?'),
  (3,
   'Apaga la pantalla, espera 1 minuto y vuelve a encenderla. Al encender se conecta otra vez a internet y descarga los videos nuevos.',
   'Espera unos minutos. ¿Ya se actualizaron los videos?')
) as v (orden, instruccion, verificacion)
cross join soporte.articulos a
where a.codigo = 'PAN-001'
on conflict (articulo_id, orden) do update
  set instruccion = excluded.instruccion,
      verificacion = excluded.verificacion;
