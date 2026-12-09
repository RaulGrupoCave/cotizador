-- Datos de ejemplo INVENTADOS para probar la búsqueda y el bot. No son contenido real.
-- Solo para pruebas locales: NO se envía a Supabase (ver sql_paths en config.toml).
-- Los artículos usan el código "EJ-…" para distinguirlos. Para quitarlos:
--
--   delete from soporte.articulos where codigo like 'EJ-%';
--   delete from soporte.categorias where slug like 'ejemplo-%';
--
-- Se puede correr más de una vez: no duplica.

insert into soporte.categorias (slug, nombre, texto_menu, ambito, orden) values
  ('ejemplo-pantalla-encendido', 'Ejemplo: encendido', 'La pantalla no enciende',           'pantalla',   1),
  ('ejemplo-pantalla-imagen',    'Ejemplo: imagen',    'La pantalla se ve mal o sin imagen', 'pantalla',   2),
  ('ejemplo-plataforma',         'Ejemplo: plataforma', 'Problemas con la plataforma',       'plataforma', 3)
on conflict (slug) do nothing;

insert into soporte.articulos
  (codigo, categoria_id, titulo, problema, cuando_aplica, respuesta_corta, nivel, datos_a_pedir, estado, revisado_por, revisado_en)
select v.codigo, c.id, v.titulo, v.problema, v.cuando_aplica, v.respuesta_corta, v.nivel, v.datos_a_pedir,
       'publicado', 'datos de ejemplo', now()
from (values
  ('EJ-001', 'ejemplo-pantalla-encendido',
   'La pantalla no enciende',
   'La pantalla está totalmente apagada y no muestra nada.',
   'Cuando la pantalla está apagada por completo. Si enciende pero dice "Sin señal", usar EJ-002.',
   null, 'cliente', '{}'::text[]),
  ('EJ-002', 'ejemplo-pantalla-imagen',
   'La pantalla muestra "Sin señal"',
   'La pantalla enciende pero aparece el mensaje "Sin señal" en lugar de la publicidad.',
   'Cuando la pantalla sí enciende y muestra un mensaje. Si está apagada del todo, usar EJ-001.',
   null, 'cliente', '{}'::text[]),
  ('EJ-003', 'ejemplo-pantalla-imagen',
   'La pantalla tiene cuadros apagados o de otro color',
   'Una parte de la pantalla se ve negra, con rayas o con colores distintos al resto.',
   'Cuando el daño está en una zona de la pantalla. Requiere revisión de un técnico.',
   null, 'tecnico_en_sitio', '{codigo_pantalla,foto,ciudad}'::text[]),
  ('EJ-004', 'ejemplo-plataforma',
   'No puedo ingresar a la plataforma',
   'Al escribir el usuario y la contraseña, la plataforma no deja entrar.',
   'Cuando el problema es al iniciar sesión. Si la página no carga, es otro caso.',
   null, 'cliente', '{usuario_plataforma}'::text[]),
  ('EJ-005', 'ejemplo-plataforma',
   'Subí un contenido y no aparece en la pantalla',
   'El video o la imagen ya está cargado en la plataforma pero la pantalla sigue mostrando lo anterior.',
   'Cuando el contenido se subió sin error. Si la plataforma no deja subirlo, es otro caso.',
   'La pantalla puede tardar unos minutos en actualizar el contenido nuevo.', 'cliente', '{codigo_pantalla}'::text[])
) as v (codigo, categoria_slug, titulo, problema, cuando_aplica, respuesta_corta, nivel, datos_a_pedir)
join soporte.categorias c on c.slug = v.categoria_slug
on conflict (codigo) do nothing;

insert into soporte.articulo_frases (articulo_id, frase)
select a.id, v.frase
from (values
  ('EJ-001', 'la pantalla no prende'),
  ('EJ-001', 'no enciende la pantalla'),
  ('EJ-001', 'la pantalla está apagada'),
  ('EJ-001', 'se quedó en negro'),
  ('EJ-001', 'se apagó la pantalla y no vuelve'),
  ('EJ-002', 'dice sin señal'),
  ('EJ-002', 'sale un mensaje de sin señal'),
  ('EJ-002', 'no hay señal en la pantalla'),
  ('EJ-002', 'aparece no signal'),
  ('EJ-003', 'tiene cuadros negros'),
  ('EJ-003', 'una parte de la pantalla no se ve'),
  ('EJ-003', 'salen rayas de colores'),
  ('EJ-003', 'hay un módulo dañado'),
  ('EJ-004', 'no puedo entrar a la plataforma'),
  ('EJ-004', 'olvidé mi contraseña'),
  ('EJ-004', 'no me deja iniciar sesión'),
  ('EJ-004', 'dice usuario o clave incorrecta'),
  ('EJ-005', 'subí un video y no sale'),
  ('EJ-005', 'el contenido nuevo no aparece'),
  ('EJ-005', 'sigue saliendo la publicidad anterior'),
  ('EJ-005', 'cambié la imagen y no se actualiza')
) as v (codigo, frase)
join soporte.articulos a on a.codigo = v.codigo
on conflict do nothing;

insert into soporte.articulo_pasos (articulo_id, orden, instruccion, verificacion)
select a.id, v.orden, v.instruccion, v.verificacion
from (values
  ('EJ-001', 1, 'Revisa que el cable de corriente de la pantalla esté bien conectado al tomacorriente.', '¿Ya encendió la pantalla?'),
  ('EJ-001', 2, 'Apaga la pantalla desde su interruptor, espera 1 minuto y vuelve a encenderla.', '¿Ya encendió la pantalla?'),
  ('EJ-001', 3, 'Prueba conectar la pantalla en otro tomacorriente que sí tenga corriente.', '¿Ya encendió la pantalla?'),
  ('EJ-002', 1, 'Revisa que el internet del local funcione. Si está caído, apaga el router, espera 1 minuto y enciéndelo.', '¿Ya se ve la publicidad?'),
  ('EJ-002', 2, 'Apaga la pantalla desde su interruptor, espera 1 minuto y vuelve a encenderla.', '¿Ya se ve la publicidad?'),
  ('EJ-004', 1, 'Escribe otra vez el usuario, sin espacios al inicio ni al final, e intenta ingresar.', '¿Pudiste ingresar?'),
  ('EJ-004', 2, 'En la página de ingreso, toca "Olvidé mi contraseña" y sigue los pasos del correo que te llega.', '¿Pudiste ingresar con la nueva contraseña?'),
  ('EJ-005', 1, 'En la plataforma, revisa que el contenido esté asignado a tu pantalla y con fecha de hoy. Si no lo está, asígnalo.', '¿Ya aparece el contenido nuevo?'),
  ('EJ-005', 2, 'Espera 10 minutos: la pantalla descarga el contenido nuevo por internet.', '¿Ya aparece el contenido nuevo?')
) as v (codigo, orden, instruccion, verificacion)
join soporte.articulos a on a.codigo = v.codigo
on conflict (articulo_id, orden) do nothing;
