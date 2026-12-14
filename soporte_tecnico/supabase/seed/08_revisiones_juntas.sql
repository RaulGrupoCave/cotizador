-- Textos para enviar todas las revisiones en un solo mensaje (2026-12-14).
-- Se envía a Supabase con: supabase db push --include-seed
--
-- Son claves nuevas: si todavía no están en la base, el bot usa los mismos textos de respaldo
-- de bot/src/conversacion/configuracion.ts.

insert into soporte.configuracion (clave, valor, descripcion) values
  ('frase_revisar',
   to_jsonb('Revisa esto, por favor:'::text),
   'Antes de la lista de revisiones de un artículo.'),

  ('frase_al_terminar',
   to_jsonb('Cuando termines, cuéntame cómo te fue.'::text),
   'Después de la lista de revisiones. Le sigue la pregunta del primer paso del artículo.'),

  ('frase_te_falta',
   to_jsonb('Solo falta revisar esto:'::text),
   'Cuando el cliente probó algunas revisiones y le faltó otra. Se usa una sola vez por caso.'),

  ('mensaje_espera',
   to_jsonb(array['Claro, tómate tu tiempo. Cuando termines, me cuentas cómo te fue.', 'Perfecto, aquí te espero. Me avisas cómo te fue.']),
   'Cuando el cliente dice que todavía está revisando.')
on conflict (clave) do nothing;
