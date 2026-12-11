-- Textos de sistema y ajustes del bot (soporte.configuracion).
-- Se envía a Supabase con: supabase db push --include-seed
--
-- Los textos los redactó el agente; falta que el negocio los revise (nombre con el que se
-- presenta el bot, horario de los asesores). Ver pendientes en MEMORY.md.
--
-- Si una clave ya existe, NO se cambia: así no se pisa un valor editado en Supabase.
-- Para cambiar un valor ya cargado: editarlo en Supabase o escribir un seed nuevo.

insert into soporte.configuracion (clave, valor, descripcion) values
  ('mensaje_saludo',
   to_jsonb('Hola, soy el asistente de soporte. Cuéntame qué pasa con tu pantalla o con la plataforma y te ayudo. Si prefieres hablar con una persona, escribe ASESOR.'::text),
   'Primer mensaje del bot en una conversación nueva.'),

  ('mensaje_no_entendi',
   to_jsonb('No estoy seguro de haber entendido. ¿Me cuentas con otras palabras qué está pasando? Por ejemplo: "la pantalla está en negro".'::text),
   'Cuando el bot no encuentra un artículo para lo que escribió el cliente.'),

  ('mensaje_escalamiento',
   to_jsonb('Te paso con un asesor. Ya le dejé un resumen de tu caso para que no tengas que repetirlo.'::text),
   'Cuando la conversación pasa a un asesor.'),

  ('mensaje_fuera_de_horario',
   to_jsonb('En este momento nuestros asesores no están disponibles. Tu caso quedó registrado y te escribirán en cuanto vuelvan.'::text),
   'Se agrega al pasar a un asesor fuera del horario de atención.'),

  ('horario_atencion',
   'null'::jsonb,
   'Horario de los asesores. null = sin definir: el bot no usa el mensaje de fuera de horario. Formato: {"zona": "America/Guayaquil", "dias": {"lun": ["08:30", "17:30"], "mar": ["08:30", "17:30"]}}. Un día que no aparece es un día sin atención.'),

  ('max_intentos_fallidos',
   to_jsonb(2),
   'Veces seguidas que el bot puede no entender o no encontrar artículo antes de pasar a un asesor.'),

  ('minutos_para_abandono',
   to_jsonb(1440),
   'Minutos sin respuesta del cliente para dar el caso por abandonado. 1440 = 24 horas.')
on conflict (clave) do nothing;
