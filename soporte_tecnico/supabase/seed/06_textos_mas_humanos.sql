-- Textos del bot con un tono más natural (pedido del usuario, 2026-12-14).
-- Se envía a Supabase con: supabase db push --include-seed
--
-- A diferencia de los seeds 04 y 05, este SÍ cambia las claves que ya existen: reemplaza los
-- textos que dejaron esos seeds. El 2026-12-14 se comprobó que en Supabase estaban sin editar.
--
-- Un valor puede ser un texto o una lista de textos: con una lista, el bot va alternando las
-- formas para no repetir siempre la misma frase. Son los mismos textos que
-- bot/src/conversacion/configuracion.ts usa de respaldo si falta una clave.
--
-- El bot no dice que es una persona ni que es un bot. Falta que el negocio revise los textos.

insert into soporte.configuracion (clave, valor, descripcion) values
  ('mensaje_saludo',
   to_jsonb('¡Hola! 👋 Gracias por escribir a soporte. Cuéntame qué pasa con tu pantalla o con la plataforma y lo revisamos. Dime también dónde está la pantalla y qué plataforma usan. Si prefieres que te atienda un asesor, solo dímelo.'::text),
   'Primera respuesta del bot en cada caso nuevo, escriba lo que escriba el cliente. Pregunta el problema, dónde está la pantalla y qué plataforma usan.'),

  ('mensaje_no_entendi',
   to_jsonb('Mmm, creo que no te entendí bien. ¿Me cuentas un poco más qué está pasando? Por ejemplo, qué se ve ahora en la pantalla.'::text),
   'Cuando el bot no encuentra un artículo para lo que escribió el cliente.'),

  ('mensaje_escalamiento',
   to_jsonb('Dame un momento, te paso con un asesor para que lo revise contigo. Ya le dejé el resumen de tu caso, así no tienes que repetir nada.'::text),
   'Cuando la conversación pasa a un asesor.'),

  ('mensaje_fuera_de_horario',
   to_jsonb('Ahora mismo los asesores no están en línea, pero tu caso ya quedó anotado y te escriben apenas vuelvan.'::text),
   'Se agrega al pasar a un asesor fuera del horario de atención.'),

  ('mensaje_resuelto',
   to_jsonb(array[
     '¡Qué bueno que ya quedó! 🙌 Si vuelve a pasar o necesitas algo más, me escribes.',
     '¡Excelente, me alegra que se haya solucionado! Cualquier otra cosa, aquí estamos.'
   ]),
   'Cuando el cliente confirma que el problema quedó resuelto.'),

  ('mensaje_pedir_si_o_no',
   to_jsonb(array['Perdón, no me quedó claro.', 'Disculpa, no te entendí bien.']),
   'Cuando la respuesta no dejó claro si se resolvió. Va antes de repetir la pregunta del paso, en el mismo párrafo.'),

  ('mensaje_aclaracion',
   to_jsonb('Para ayudarte mejor, ¿cuál de estas se parece más a lo que te pasa? Me puedes responder con el número, o contarme con otras palabras si no es ninguna.'::text),
   'Antes de la lista numerada cuando hay varios artículos parecidos.'),

  ('mensaje_menu',
   to_jsonb('Claro, te puedo ayudar con estos temas. Dime el número del que necesitas:'::text),
   'Antes de la lista de categorías, cuando el cliente escribe MENÚ.'),

  ('mensaje_antes_de_datos',
   to_jsonb('Para dejarle todo listo al asesor, ¿me ayudas con estos datos en un solo mensaje, por favor?'::text),
   'Antes de la lista de datos del artículo (código de pantalla, ciudad…). Se piden todos en un mensaje y, con la respuesta, la conversación pasa a un asesor.'),

  ('mensaje_solo_texto',
   to_jsonb('Por aquí solo puedo revisar mensajes escritos 🙏 ¿Me cuentas qué pasa con tu pantalla o con la plataforma?'::text),
   'Cuando el cliente envía una foto, audio u otro archivo sin texto.'),

  ('mensaje_error',
   to_jsonb('Uy, se me presentó un inconveniente. Te paso con un asesor para que te ayude.'::text),
   'Cuando el bot falla: la conversación pasa a un asesor.'),

  ('pregunta_resuelto',
   to_jsonb('¿Te funcionó?'::text),
   'Pregunta después de un paso que no tiene su propia verificación.'),

  ('frase_entendido',
   to_jsonb(array['Entiendo, vamos a revisarlo.', 'Ya veo, te ayudo con eso.', 'Listo, revisemos eso.']),
   'Con lo que el bot empieza al dar la primera respuesta de un artículo. Va antes de la respuesta corta.'),

  ('frase_siguiente_paso',
   to_jsonb(array['Ok, probemos otra cosa.', 'Entiendo. Intentemos esto otro.', 'No te preocupes, vamos con lo siguiente.']),
   'Con lo que el bot empieza el paso siguiente cuando el anterior no funcionó.'),

  ('preguntas_datos',
   jsonb_build_object(
     'codigo_pantalla', 'El código de tu pantalla (si no lo tienes a la mano, dime dónde está instalada)',
     'foto', 'Una foto de cómo se ve la pantalla ahora',
     'ciudad', 'La ciudad donde está la pantalla',
     'usuario_plataforma', 'El usuario con el que entras a la plataforma'
   ),
   'Cómo nombra el bot cada dato de "Datos a pedir" de un artículo. Van como viñetas después de mensaje_antes_de_datos.')
on conflict (clave) do update set valor = excluded.valor, descripcion = excluded.descripcion;
