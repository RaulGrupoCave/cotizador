-- Contenido REAL de soporte, segunda tanda: los otros 4 problemas más frecuentes
-- (lista dada por el usuario el 2026-12-09). Se envía a Supabase junto con 02_contenido_real.sql
-- (supabase db push --include-seed).
--
--   PAN-002  Pantalla en negro.
--            Causas: está desconectada, el punto donde está enchufada no tiene energía,
--            o el video que subieron no tiene las medidas correctas o es muy pesado.
--   PAN-003  La pantalla no muestra contenido (falla de las pantallas LG).
--            Solución: en el control remoto, Home y luego OK dos veces.
--   PAN-004  No carga el video aunque tiene internet y luz.
--            Causa: el equipo de sistemas del cliente bloquea el equipo de la pantalla.
--   PLA-001  Licencia caducada. Lo resuelve un asesor (nivel "asesor": el bot no da pasos).
--
-- Va en un archivo aparte porque Supabase CLI no vuelve a correr un seed que ya envió,
-- aunque el archivo cambie: solo corre los archivos nuevos.
--
-- Se puede correr más de una vez: actualiza los artículos y sus pasos con lo que diga este archivo.
-- No cambia el estado de un artículo que ya existe (para no volver a publicar algo archivado).

-- ---------------------------------------------------------------------------
-- Categorías. PAN-004 usa "contenido-no-se-actualiza", que ya creó el seed 02.
-- ---------------------------------------------------------------------------
insert into soporte.categorias (slug, nombre, texto_menu, ambito, orden) values
  ('pantalla-en-negro',      'Pantalla en negro',      'La pantalla está en negro',                       'pantalla',   2),
  ('pantalla-sin-contenido', 'Pantalla sin contenido', 'La pantalla está encendida pero no muestra nada', 'pantalla',   3),
  ('licencia-caducada',      'Licencia caducada',      'La licencia está caducada',                       'plataforma', 4)
on conflict (slug) do update
  set nombre = excluded.nombre,
      texto_menu = excluded.texto_menu,
      ambito = excluded.ambito,
      orden = excluded.orden;

-- ---------------------------------------------------------------------------
-- Artículos
-- ---------------------------------------------------------------------------
insert into soporte.articulos
  (codigo, categoria_id, titulo, problema, cuando_aplica, respuesta_corta, nivel, datos_a_pedir, estado)
select v.codigo, c.id, v.titulo, v.problema, v.cuando_aplica, v.respuesta_corta, v.nivel, v.datos_a_pedir, 'publicado'
from (values
  ('PAN-002',
   'pantalla-en-negro',
   'La pantalla está en negro',
   'La pantalla se quedó en negro: no se ve ninguna imagen.',
   'Cuando la pantalla no da ninguna imagen, esté apagada o encendida. No aplica si la pantalla muestra videos anteriores (PAN-001) ni si está encendida y se arregla con el control remoto (PAN-003).',
   'Suele pasar por una de tres cosas: la pantalla se desconectó, el punto donde está enchufada no tiene energía, o el último video que se subió no tiene las medidas de la pantalla o es muy pesado.',
   'cliente',
   '{codigo_pantalla,ciudad,foto}'::text[]),

  ('PAN-003',
   'pantalla-sin-contenido',
   'La pantalla LG no muestra el contenido',
   'La pantalla está encendida pero no muestra los videos ni la publicidad.',
   'Pantallas LG que están encendidas pero dejaron de mostrar el contenido. No aplica si la pantalla está apagada o sin energía (PAN-002) ni si muestra videos anteriores (PAN-001).',
   'Es una falla conocida de las pantallas LG. Se arregla con el control remoto: botón Home y luego OK dos veces.',
   'cliente',
   '{codigo_pantalla,ciudad,foto}'::text[]),

  ('PAN-004',
   'contenido-no-se-actualiza',
   'El video no carga aunque la pantalla tiene internet y luz',
   'El video no carga en la pantalla, y la pantalla sí tiene internet y sí tiene luz.',
   'Cuando ya se revisó que la pantalla tiene energía e internet y el video sigue sin cargar. Es común en empresas donde un equipo de sistemas controla la red. Si no se ha revisado el internet, primero va PAN-001.',
   'Si la pantalla tiene luz e internet y el video no carga, casi siempre es porque la red de la empresa está bloqueando el equipo de la pantalla. Lo desbloquea el equipo de sistemas.',
   'cliente',
   '{codigo_pantalla,ciudad}'::text[]),

  ('PLA-001',
   'licencia-caducada',
   'Licencia caducada',
   'Me aparece que la licencia está caducada.',
   'Cuando el cliente ve un mensaje de licencia caducada o vencida, o pregunta cómo renovarla.',
   'La licencia venció y hay que renovarla. Eso lo revisa un asesor.',
   'asesor',
   '{codigo_pantalla,usuario_plataforma}'::text[])
) as v (codigo, categoria_slug, titulo, problema, cuando_aplica, respuesta_corta, nivel, datos_a_pedir)
join soporte.categorias c on c.slug = v.categoria_slug
on conflict (codigo) do update
  set categoria_id = excluded.categoria_id,
      titulo = excluded.titulo,
      problema = excluded.problema,
      cuando_aplica = excluded.cuando_aplica,
      respuesta_corta = excluded.respuesta_corta,
      nivel = excluded.nivel,
      datos_a_pedir = excluded.datos_a_pedir;

-- ---------------------------------------------------------------------------
-- Frases: cómo lo dice la gente. Completas, no palabras sueltas.
-- ---------------------------------------------------------------------------
insert into soporte.articulo_frases (articulo_id, frase)
select a.id, v.frase
from (values
  ('PAN-002', 'la pantalla está en negro'),
  ('PAN-002', 'la pantalla se quedó en negro'),
  ('PAN-002', 'pantalla en negro'),
  ('PAN-002', 'la pantalla se puso negra'),
  ('PAN-002', 'la pantalla está negra'),
  ('PAN-002', 'la pantalla no enciende'),
  ('PAN-002', 'la pantalla no prende'),
  ('PAN-002', 'la pantalla está apagada'),
  ('PAN-002', 'la pantalla se apagó sola'),
  ('PAN-002', 'no se ve nada en la pantalla'),
  ('PAN-002', 'la pantalla no da imagen'),
  ('PAN-002', 'subí un video y la pantalla quedó en negro'),
  ('PAN-002', 'la pantalla no tiene energía'),

  ('PAN-003', 'la pantalla no muestra contenido'),
  ('PAN-003', 'la pantalla está sin contenido'),
  ('PAN-003', 'pantalla sin contenido'),
  ('PAN-003', 'la pantalla está encendida pero no muestra los videos'),
  ('PAN-003', 'la pantalla prende pero no pasa los videos'),
  ('PAN-003', 'la pantalla no reproduce el contenido'),
  ('PAN-003', 'la pantalla dejó de mostrar los videos'),
  ('PAN-003', 'no aparece el contenido en la pantalla'),
  ('PAN-003', 'no sale la publicidad en la pantalla'),
  ('PAN-003', 'se quitó el contenido de la pantalla'),
  ('PAN-003', 'la pantalla LG no muestra contenido'),
  ('PAN-003', 'la pantalla LG no reproduce los videos'),

  ('PAN-004', 'no carga el video'),
  ('PAN-004', 'el video no carga'),
  ('PAN-004', 'no carga el video y sí tiene internet'),
  ('PAN-004', 'tiene internet y luz pero no carga el video'),
  ('PAN-004', 'la pantalla tiene internet pero no carga los videos'),
  ('PAN-004', 'la pantalla está conectada a internet y no descarga el video'),
  ('PAN-004', 'ya revisé el internet y sigue sin cargar el video'),
  ('PAN-004', 'el video se queda cargando'),
  ('PAN-004', 'el equipo de sistemas bloqueó la pantalla'),
  ('PAN-004', 'sistemas bloqueó el equipo de la pantalla'),
  ('PAN-004', 'la red de la empresa bloquea la pantalla'),
  ('PAN-004', 'el firewall bloquea la pantalla'),

  ('PLA-001', 'licencia caducada'),
  ('PLA-001', 'la licencia está caducada'),
  ('PLA-001', 'la licencia caducó'),
  ('PLA-001', 'se venció la licencia'),
  ('PLA-001', 'la licencia está vencida'),
  ('PLA-001', 'la licencia expiró'),
  ('PLA-001', 'me sale licencia caducada'),
  ('PLA-001', 'la pantalla dice licencia caducada'),
  ('PLA-001', 'aparece un mensaje de licencia vencida'),
  ('PLA-001', 'se terminó la licencia de la pantalla'),
  ('PLA-001', 'quiero renovar la licencia'),
  ('PLA-001', 'cómo renuevo la licencia')
) as v (codigo, frase)
join soporte.articulos a on a.codigo = v.codigo
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Pasos: uno a la vez. La verificación pregunta siempre si el problema quedó resuelto:
-- "sí" cierra el caso, "no" pasa al siguiente paso. Si ninguno funciona, pasa a un asesor.
-- PLA-001 no tiene pasos: es de nivel "asesor".
-- ---------------------------------------------------------------------------
insert into soporte.articulo_pasos (articulo_id, orden, instruccion, verificacion)
select a.id, v.orden, v.instruccion, v.verificacion
from (values
  ('PAN-002', 1,
   'Revisa que la pantalla esté conectada a la corriente. Si el enchufe está a tu alcance, mira que esté bien puesto.',
   '¿Ya se ve la imagen?'),
  ('PAN-002', 2,
   'Revisa que el punto donde está enchufada tenga energía: conecta ahí otro aparato, por ejemplo el cargador del celular. Si no funciona, ese punto no tiene luz: pide a quien se encarga del local que lo revise.',
   'Cuando el punto tenga energía, ¿ya se ve la imagen?'),
  ('PAN-002', 3,
   'Si la pantalla quedó en negro después de subir un video, puede ser que ese video no tenga las medidas de la pantalla o sea muy pesado. En la plataforma, quita ese video y deja uno que antes funcionaba.',
   'Espera unos minutos. ¿Ya se ve la imagen?'),

  ('PAN-003', 1,
   'Toma el control remoto de la pantalla y presiona el botón Home (el de la casita). Después presiona OK dos veces.',
   '¿Ya se ve el contenido?'),

  ('PAN-004', 1,
   'Pide al equipo de sistemas de tu empresa que revise si la red está bloqueando el equipo de la pantalla y que le permita conectarse a internet.',
   'Cuando lo desbloqueen, espera unos minutos. ¿Ya cargó el video?')
) as v (codigo, orden, instruccion, verificacion)
join soporte.articulos a on a.codigo = v.codigo
on conflict (articulo_id, orden) do update
  set instruccion = excluded.instruccion,
      verificacion = excluded.verificacion;
