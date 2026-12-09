-- Textos de sistema que usa el bot desde la Fase 3 (soporte.configuracion).
-- Se envía a Supabase con: supabase db push --include-seed
--
-- Los redactó el agente; falta que el negocio los revise. Son los mismos que bot/src/conversacion/
-- configuracion.ts usa de respaldo si falta una clave. Para cambiarlos, editarlos en Supabase:
-- el bot los relee cada minuto.
--
-- Si una clave ya existe, NO se cambia: así no se pisa un valor editado en Supabase.

insert into soporte.configuracion (clave, valor, descripcion) values
  ('mensaje_resuelto',
   to_jsonb('¡Qué bueno que se resolvió! Si vuelve a pasar o necesitas algo más, escríbeme.'::text),
   'Cuando el cliente confirma que el problema quedó resuelto.'),

  ('mensaje_pedir_si_o_no',
   to_jsonb('Respóndeme SÍ si ya se resolvió o NO si sigue igual. Si prefieres hablar con una persona, escribe ASESOR.'::text),
   'Cuando el bot preguntó si funcionó y la respuesta no dejó claro si se resolvió. Va después de repetir la pregunta del paso.'),

  ('mensaje_aclaracion',
   to_jsonb('¿Cuál de estos se parece más a lo que te pasa? Responde con el número. Si no es ninguno, cuéntame con otras palabras.'::text),
   'Antes de la lista numerada cuando hay varios artículos parecidos.'),

  ('mensaje_menu',
   to_jsonb('Estos son los temas en los que te puedo ayudar. Responde con el número:'::text),
   'Antes de la lista de categorías, cuando el cliente escribe MENÚ.'),

  ('mensaje_antes_de_datos',
   to_jsonb('Te voy a pasar con un asesor. Para que no tengas que repetirlo, respóndeme esto en un solo mensaje:'::text),
   'Antes de la lista de datos del artículo (código de pantalla, ciudad…). Se piden todos en un mensaje y, con la respuesta, la conversación pasa a un asesor.'),

  ('mensaje_solo_texto',
   to_jsonb('Por ahora solo puedo leer mensajes de texto. Cuéntame con palabras qué pasa con tu pantalla o con la plataforma.'::text),
   'Cuando el cliente envía una foto, audio u otro archivo sin texto.'),

  ('mensaje_error',
   to_jsonb('Tuve un problema para atenderte. Te comunico con un asesor.'::text),
   'Cuando el bot falla: la conversación pasa a un asesor.'),

  ('pregunta_resuelto',
   to_jsonb('¿Con esto se resolvió?'::text),
   'Pregunta después de un paso que no tiene su propia verificación.'),

  ('preguntas_datos',
   jsonb_build_object(
     'codigo_pantalla', '¿Cuál es el código de tu pantalla? Si no lo conoces, dime dónde está instalada.',
     'foto', '¿Me puedes enviar una foto de cómo se ve la pantalla ahora?',
     'ciudad', '¿En qué ciudad está la pantalla?',
     'usuario_plataforma', '¿Con qué usuario entras a la plataforma?'
   ),
   'Cómo pide el bot cada dato de "Datos a pedir" de un artículo.')
on conflict (clave) do nothing;
