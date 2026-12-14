-- Horario de los asesores y textos para pasar antes al asesor (2026-12-14).
-- Se envía a Supabase con: supabase db push --include-seed
--
-- Cambia claves que ya existen (las dejaron los seeds 04 y 06). Son los mismos textos que
-- bot/src/conversacion/configuracion.ts usa de respaldo. Enviarlo junto con el bot actualizado:
-- los textos nuevos suponen que los datos se piden después de pasar al asesor.
--
-- Horario: de 9:00 a 17:00 (dato del usuario). Lunes a viernes es un supuesto sin confirmar.
-- Si cambia, corregir también mensaje_fuera_de_horario, que lo dice con palabras.

insert into soporte.configuracion (clave, valor, descripcion) values
  ('horario_atencion',
   '{"zona": "America/Guayaquil", "dias": {"lun": ["09:00", "17:00"], "mar": ["09:00", "17:00"], "mie": ["09:00", "17:00"], "jue": ["09:00", "17:00"], "vie": ["09:00", "17:00"]}}'::jsonb,
   'Horario de los asesores. Un día que no aparece es un día sin atención. null = sin definir. Si cambia, corregir también mensaje_fuera_de_horario.'),

  ('mensaje_saludo',
   to_jsonb('¡Hola! 👋 Gracias por escribir a soporte. Cuéntame qué está pasando con tu pantalla o con la plataforma.'::text),
   'Primera respuesta cuando el cliente todavía no contó un problema conocido. Pregunta una sola cosa: qué pasa.'),

  ('frase_saludo',
   to_jsonb('¡Hola! 👋 Gracias por escribir a soporte.'::text),
   'Saludo cuando el primer mensaje ya cuenta un problema conocido. Después va la ayuda, en otro mensaje.'),

  ('mensaje_escalamiento',
   to_jsonb('Ya le pasé tu caso a un asesor, con todo lo que me contaste para que no tengas que repetirlo. Te escribe por aquí mismo.'::text),
   'Cuando la conversación pasa a un asesor.'),

  ('mensaje_fuera_de_horario',
   to_jsonb('Los asesores atienden de lunes a viernes, de 9 de la mañana a 5 de la tarde. Tu caso ya quedó anotado y te escriben apenas vuelvan.'::text),
   'Se agrega al pasar a un asesor fuera del horario de atención. Dice el horario: cambiarlo junto con horario_atencion.'),

  ('mensaje_antes_de_datos',
   to_jsonb('Mientras tanto, para avanzar más rápido, mándame por aquí lo que tengas a la mano:'::text),
   'Antes de la lista de datos del artículo (código de pantalla, ciudad…). Va en el mismo mensaje que mensaje_escalamiento: la respuesta la ve el asesor.')
on conflict (clave) do update set valor = excluded.valor, descripcion = excluded.descripcion;
