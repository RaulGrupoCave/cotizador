// Cómo entiende el bot respuestas cortas del cliente: sí/no, un número, ASESOR, MENÚ, un saludo.
// Funciones puras.

// Minúsculas, sin tildes, sin signos y con un solo espacio entre palabras.
export function limpiar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const PIDE_ASESOR = [
  /\b(asesor|asesora|asesores|humano|humana)\b/,
  /\bhablar con (alguien|una persona|un agente|soporte)\b/,
  /\b(persona real|un agente|atencion personalizada)\b/,
]

export function pideAsesor(texto: string): boolean {
  const t = limpiar(texto)
  return PIDE_ASESOR.some((patron) => patron.test(t))
}

export function pideMenu(texto: string): boolean {
  return /^(el |ver )?(menu|opciones)$/.test(limpiar(texto))
}

const PALABRAS_DE_SALUDO = new Set([
  'hola', 'ola', 'holi', 'buenas', 'buenos', 'buen', 'dia', 'dias', 'tardes', 'noches', 'saludos',
  'que', 'tal', 'como', 'esta', 'estas', 'hey', 'alo', 'hi', 'hello', 'muy', 'senor', 'senorita',
])

// Solo un saludo, sin contar ningún problema ("hola", "buenas tardes").
export function esSaludo(texto: string): boolean {
  const palabras = limpiar(texto).split(' ').filter(Boolean)
  return palabras.length > 0 && palabras.length <= 6 && palabras.every((p) => PALABRAS_DE_SALUDO.has(p))
}

const NEGATIVO = [
  /^(no+|nop|nope|negativo|nada|tampoco)\b/,
  /\b(todavia no|aun no|sigue|siguen|sigo|igual|tampoco)\b/,
  /\bno (funciona|funciono|sirve|sirvio|se|sale|aparece|prende|enciende|carga|cambia|cambio|hay|veo)\b/,
]
// Dice con sus palabras que el problema quedó resuelto.
const RESUELTO = [
  /\b(funciono|ya funciona|se arreglo|se soluciono|se resolvio|ya se ve|ya sale|ya aparece|ya carga|ya cargo|ya cambio|ya prendio|ya encendio)\b/,
  /\bya se actualiz/,
  /^(si |listo )?ya (esta|quedo)( (bien|listo|todo|funcionando|arreglado|solucionado|resuelto))*$/,
]
// Palabras con las que empieza una confirmación.
const AFIRMA = /^(si+|sip|ya|listo|afirmativo|correcto|exacto)$/
// Palabras que pueden acompañar a un "sí" sin cambiar lo que dice: "sí, ya funciona, gracias".
const ACOMPANA = new Set([
  'gracias', 'muchas', 'ok', 'okay', 'okey', 'perfecto', 'excelente', 'genial', 'super', 'claro', 'todo', 'bien',
  'ahora', 'por', 'fin', 'senor', 'senora', 'senorita', 'funciona', 'funciono', 'quedo', 'sirvio', 'resolvio',
  'arreglo', 'soluciono', 'se', 'lo', 'le', 'me', 'la', 'el', 'los', 'las', 'que', 'de', 'muy',
])

// El mensaje empieza con "sí", "ya" o "listo": está respondiendo a lo que se le preguntó,
// aunque no quede claro qué quiso decir. No es un problema nuevo.
export function empiezaConfirmando(texto: string): boolean {
  return AFIRMA.test(limpiar(texto).split(' ')[0] ?? '')
}

function mismaPalabra(a: string, b: string): boolean {
  return a === b || (a.length >= 4 && b.length >= 4 && a.slice(0, 4) === b.slice(0, 4))
}

// ¿El cliente dice que el problema quedó resuelto ("si"), que no ("no"), o no queda claro (null)?
//
// "pregunta" es lo que el bot preguntó ("¿Ya se ve la imagen?"). Un mensaje que empieza con "sí"
// solo vale como sí si no dice nada más o si repite la pregunta ("sí se ve"). "Sí está conectado"
// habla de otra cosa (del paso, no del resultado): no queda claro, y el bot vuelve a preguntar.
// Un "ok" o un "gracias" solos tampoco confirman nada.
export function respuestaSiNo(texto: string, pregunta = ''): 'si' | 'no' | null {
  if (texto.includes('👎')) return 'no'
  const t = limpiar(texto)
  if (NEGATIVO.some((patron) => patron.test(t))) return 'no'
  if (RESUELTO.some((patron) => patron.test(t)) || /👍|👌/u.test(texto)) return 'si'
  const palabras = t.split(' ').filter(Boolean)
  if (!AFIRMA.test(palabras[0] ?? '')) return null
  const dePregunta = limpiar(pregunta).split(' ')
  const diceOtraCosa = palabras.some(
    (p) => !AFIRMA.test(p) && !ACOMPANA.has(p) && !dePregunta.some((q) => mismaPalabra(p, q)),
  )
  return diceOtraCosa ? null : 'si'
}

const NUMEROS_EN_PALABRAS: Record<string, number> = {
  uno: 1, una: 1, primero: 1, primera: 1,
  dos: 2, segundo: 2, segunda: 2,
  tres: 3, tercero: 3, tercera: 3,
  cuatro: 4, cuarto: 4, cuarta: 4,
  cinco: 5, quinto: 5, quinta: 5,
  seis: 6, siete: 7, ocho: 8, nueve: 9,
}

// El número de una opción (de 1 a "cantidad"), o null si el texto no es una elección.
export function numeroElegido(texto: string, cantidad: number): number | null {
  const t = limpiar(texto).replace(/^(la |el )?(opcion |numero |el |la )?/, '')
  const palabras = t.split(' ')
  if (palabras.length > 2) return null
  const primera = palabras[0] ?? ''
  const numero = /^\d{1,2}$/.test(primera) ? Number(primera) : NUMEROS_EN_PALABRAS[primera]
  return numero !== undefined && numero >= 1 && numero <= cantidad ? numero : null
}

const PALABRAS_DE_CORTESIA = new Set([
  'gracias', 'muchas', 'mil', 'muchisimas', 'ok', 'okay', 'okey', 'listo', 'perfecto', 'excelente', 'genial',
  'vale', 'dale', 'chao', 'chau', 'adios', 'bye', 'hasta', 'luego', 'pronto', 'saludos', 'dios', 'le', 'te',
  'lo', 'pague', 'bendiga', 'buenisimo', 'muy', 'amable', 'bien', 'super',
])

// Un mensaje que solo agradece o se despide ("gracias", "ok, muchas gracias", "👍").
export function esCortesia(texto: string): boolean {
  const palabras = limpiar(texto).split(' ').filter(Boolean)
  if (palabras.length === 0) return /^[\p{Extended_Pictographic}\s]+$/u.test(texto.trim())
  return palabras.length <= 8 && palabras.every((p) => PALABRAS_DE_CORTESIA.has(p))
}
