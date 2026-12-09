// Arma la configuración del bot a partir de las filas de soporte.configuracion.
// Los valores de aquí son solo el respaldo si falta una clave en la base: los textos
// se editan en Supabase (seeds 04 y 05), no aquí.

import type { Configuracion, Horario, Textos } from './tipos.ts'

export const TEXTOS_POR_DEFECTO: Textos = {
  mensaje_saludo:
    'Hola, soy el asistente de soporte. Cuéntame qué pasa con tu pantalla o con la plataforma y te ayudo. Si prefieres hablar con una persona, escribe ASESOR.',
  mensaje_no_entendi:
    'No estoy seguro de haber entendido. ¿Me cuentas con otras palabras qué está pasando? Por ejemplo: "la pantalla está en negro".',
  mensaje_escalamiento: 'Te paso con un asesor. Ya le dejé un resumen de tu caso para que no tengas que repetirlo.',
  mensaje_fuera_de_horario:
    'En este momento nuestros asesores no están disponibles. Tu caso quedó registrado y te escribirán en cuanto vuelvan.',
  mensaje_resuelto: '¡Qué bueno que se resolvió! Si vuelve a pasar o necesitas algo más, escríbeme.',
  mensaje_pedir_si_o_no: 'Respóndeme SÍ si ya se resolvió o NO si sigue igual. Si prefieres hablar con una persona, escribe ASESOR.',
  mensaje_aclaracion:
    '¿Cuál de estos se parece más a lo que te pasa? Responde con el número. Si no es ninguno, cuéntame con otras palabras.',
  mensaje_menu: 'Estos son los temas en los que te puedo ayudar. Responde con el número:',
  mensaje_antes_de_datos: 'Te voy a pasar con un asesor. Para que no tengas que repetirlo, respóndeme esto en un solo mensaje:',
  mensaje_solo_texto:
    'Por ahora solo puedo leer mensajes de texto. Cuéntame con palabras qué pasa con tu pantalla o con la plataforma.',
  mensaje_error: 'Tuve un problema para atenderte. Te comunico con un asesor.',
  pregunta_resuelto: '¿Con esto se resolvió?',
}

export const PREGUNTAS_DATOS_POR_DEFECTO: Record<string, string> = {
  codigo_pantalla: '¿Cuál es el código de tu pantalla? Si no lo conoces, dime dónde está instalada.',
  foto: '¿Me puedes enviar una foto de cómo se ve la pantalla ahora?',
  ciudad: '¿En qué ciudad está la pantalla?',
  usuario_plataforma: '¿Con qué usuario entras a la plataforma?',
}

const MAX_INTENTOS_POR_DEFECTO = 2
const MINUTOS_ABANDONO_POR_DEFECTO = 1440

function texto(valor: unknown): string | null {
  return typeof valor === 'string' && valor.trim() ? valor.trim() : null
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
  const textos = { ...TEXTOS_POR_DEFECTO }
  for (const clave of Object.keys(textos) as (keyof Textos)[]) {
    textos[clave] = texto(valores.get(clave)) ?? textos[clave]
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
    preguntasDatos,
    maxIntentosFallidos: enteroPositivo(valores.get('max_intentos_fallidos'), MAX_INTENTOS_POR_DEFECTO),
    minutosParaAbandono: enteroPositivo(valores.get('minutos_para_abandono'), MINUTOS_ABANDONO_POR_DEFECTO),
    horario: horario(valores.get('horario_atencion')),
  }
}
