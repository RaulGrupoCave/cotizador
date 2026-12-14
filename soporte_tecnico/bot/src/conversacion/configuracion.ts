// Arma la configuración del bot a partir de las filas de soporte.configuracion.
// Los valores de aquí son solo el respaldo si falta una clave en la base: los textos
// se editan en Supabase (seeds 04 a 08), no aquí.

import type { Configuracion, Horario, Textos } from './tipos.ts'

// Cada texto puede tener varias formas de decirse: el bot las va alternando para no sonar
// siempre igual. En la base, el valor es un texto o una lista de textos.
export const VARIANTES_POR_DEFECTO: Record<keyof Textos, string[]> = {
  mensaje_saludo: [
    '¡Hola! 👋 Gracias por escribir a soporte. Cuéntame qué está pasando con tu pantalla o con la plataforma.',
  ],
  frase_saludo: ['¡Hola! 👋 Gracias por escribir a soporte.'],
  mensaje_no_entendi: [
    'Mmm, creo que no te entendí bien. ¿Me cuentas un poco más qué está pasando? Por ejemplo, qué se ve ahora en la pantalla.',
  ],
  mensaje_escalamiento: [
    'Ya le pasé tu caso a un asesor, con todo lo que me contaste para que no tengas que repetirlo. Te escribe por aquí mismo.',
  ],
  mensaje_fuera_de_horario: [
    'Los asesores atienden de lunes a viernes, de 9 de la mañana a 5 de la tarde. Tu caso ya quedó anotado y te escriben apenas vuelvan.',
  ],
  mensaje_resuelto: [
    '¡Qué bueno que ya quedó! 🙌 Si vuelve a pasar o necesitas algo más, me escribes.',
    '¡Excelente, me alegra que se haya solucionado! Cualquier otra cosa, aquí estamos.',
  ],
  mensaje_pedir_si_o_no: ['Perdón, no me quedó claro.', 'Disculpa, no te entendí bien.'],
  mensaje_aclaracion: [
    'Para ayudarte mejor, ¿cuál de estas se parece más a lo que te pasa? Me puedes responder con el número, o contarme con otras palabras si no es ninguna.',
  ],
  mensaje_menu: ['Claro, te puedo ayudar con estos temas. Dime el número del que necesitas:'],
  mensaje_antes_de_datos: [
    'Mientras tanto, para avanzar más rápido, mándame por aquí lo que tengas a la mano:',
  ],
  mensaje_solo_texto: [
    'Por aquí solo puedo revisar mensajes escritos 🙏 ¿Me cuentas qué pasa con tu pantalla o con la plataforma?',
  ],
  mensaje_error: ['Uy, se me presentó un inconveniente. Te paso con un asesor para que te ayude.'],
  pregunta_resuelto: ['¿Te funcionó?'],
  frase_entendido: ['Entiendo, vamos a revisarlo.', 'Ya veo, te ayudo con eso.', 'Listo, revisemos eso.'],
  frase_siguiente_paso: [
    'Ok, probemos otra cosa.',
    'Entiendo. Intentemos esto otro.',
    'No te preocupes, vamos con lo siguiente.',
  ],
  frase_revisar: ['Revisa esto, por favor:'],
  frase_al_terminar: ['Cuando termines, cuéntame cómo te fue.'],
  frase_te_falta: ['Solo falta revisar esto:'],
  mensaje_espera: [
    'Claro, tómate tu tiempo. Cuando termines, me cuentas cómo te fue.',
    'Perfecto, aquí te espero. Me avisas cómo te fue.',
  ],
}

// La primera forma de cada texto.
export const TEXTOS_POR_DEFECTO = Object.fromEntries(
  Object.entries(VARIANTES_POR_DEFECTO).map(([clave, formas]) => [clave, formas[0]]),
) as unknown as Textos

export const PREGUNTAS_DATOS_POR_DEFECTO: Record<string, string> = {
  codigo_pantalla: 'El código de tu pantalla (si no lo tienes a la mano, dime dónde está instalada)',
  foto: 'Una foto de cómo se ve la pantalla ahora',
  ciudad: 'La ciudad donde está la pantalla',
  usuario_plataforma: 'El usuario con el que entras a la plataforma',
}

const MAX_INTENTOS_POR_DEFECTO = 2
const MINUTOS_ABANDONO_POR_DEFECTO = 1440

function texto(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() ? valor.trim() : null
}

// Un texto o una lista de textos; null si no hay ninguno que sirva.
function formas(valor: unknown): string[] | null {
  const lista = (Array.isArray(valor) ? valor : [valor]).map(texto).filter((t) => t !== null)
  return lista.length > 0 ? lista : null
}

function enteroPositivo(valor: unknown, porDefecto: number): number {
  return typeof valor === 'number' && Number.isInteger(valor) && valor > 0 ? valor : porDefecto
}

function horario(valor: unknown): Horario | null {
  if (!valor || typeof valor !== 'object') return null
  const { zona, dias } = valor as { zona?: unknown; dias?: unknown }
  if (typeof zona !== 'string' || !dias || typeof dias !== 'object') return null
  return { zona, dias: dias as Horario['dias'] }
}

export function armarConfiguracion(filas: { clave: string; valor: unknown }[]): Configuracion {
  const valores = new Map(filas.map((fila) => [fila.clave, fila.valor]))
  const variantes = { ...VARIANTES_POR_DEFECTO }
  const textos = { ...TEXTOS_POR_DEFECTO }
  for (const clave of Object.keys(textos) as (keyof Textos)[]) {
    variantes[clave] = formas(valores.get(clave)) ?? variantes[clave]
    textos[clave] = variantes[clave][0]!
  }
  const preguntasDatos = { ...PREGUNTAS_DATOS_POR_DEFECTO }
  const preguntas = valores.get('preguntas_datos')
  if (preguntas && typeof preguntas === 'object') {
    for (const [clave, valor] of Object.entries(preguntas)) {
      const pregunta = texto(valor)
      if (pregunta) preguntasDatos[clave] = pregunta
    }
  }
  return {
    textos,
    variantes,
    preguntasDatos,
    maxIntentosFallidos: enteroPositivo(valores.get('max_intentos_fallidos'), MAX_INTENTOS_POR_DEFECTO),
    minutosParaAbandono: enteroPositivo(valores.get('minutos_para_abandono'), MINUTOS_ABANDONO_POR_DEFECTO),
    horario: horario(valores.get('horario_atencion')),
  }
}
