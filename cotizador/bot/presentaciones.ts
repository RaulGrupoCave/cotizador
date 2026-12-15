import { clavesDe, type Presentacion } from '@cotizador/nucleo/config/presentaciones/leerPresentaciones'
import { compactar } from '@cotizador/nucleo/domain/buscar'
import { leerPresentacionesDeDisco } from '@cotizador/nucleo/disco'

// Presentaciones comerciales (links de Canva) por palabra reservada: el asesor escribe el título o un alias
// y el bot le manda el link. Aquí solo se busca (sin IA); conversacion.ts arma la respuesta y agente.ts
// consulta a la IA cuando estas reglas no alcanzan. El link sale siempre del JSON, nunca de la IA.

export type { Presentacion }

/** Palabras que dicen que se pide una presentación y no sirven para buscar cuál. */
const PIDE_SOLO = ['presentacion', 'presentaciones', 'link', 'links', 'enlace', 'enlaces', 'canva']
/** "brochure" también pide una presentación, pero sí sirve para buscar: hay presentaciones que son brochures. */
const PIDE = new Set([...PIDE_SOLO, 'brochure', 'brochures'])

/** Palabras de cortesía o de relleno al inicio ("pásame la presentación de…") o al final ("…porfa"). */
const RELLENO_INICIO = new Set([
  'hola', 'buenas', 'buenos', 'dias', 'tardes', 'noches', 'pasame', 'pasa', 'mandame', 'manda', 'enviame', 'envia', 'enviar', 'dame',
  'me', 'quiero', 'necesito', 'tienes', 'tiene', 'hay', 'puedes', 'podrias', 'por', 'favor', 'porfa', 'porfis', 'pls', 'ver', 'lista',
  'listado', 'todas', 'la', 'el', 'los', 'las', 'lo', 'un', 'una', 'de', 'del', 'sobre', ...PIDE_SOLO,
])
const RELLENO_FINAL = new Set(['por', 'favor', 'porfa', 'porfis', 'pls', 'please', 'gracias'])
/** Palabras que no sirven para buscar. "con" y "sin" sí sirven: separan el brochure con precios del sin precios. */
const VACIAS = new Set([...RELLENO_INICIO, ...RELLENO_FINAL, 'en', 'y', 'a', 'al', 'para', 'que', 'mas', 'medio', 'medios'])

/** Cuántas opciones se muestran como máximo cuando hay varias. */
export const MAXIMO_OPCIONES = 8

let cache: Presentacion[] | undefined

/** Las presentaciones activas, leídas del JSON la primera vez. */
export function obtenerPresentaciones(): Presentacion[] {
  cache ??= leerPresentacionesDeDisco()
  return cache
}

/** Solo para pruebas: usa estas presentaciones en vez de las del JSON (que el usuario edita a mano). */
export function usarPresentaciones(presentaciones: Presentacion[]) {
  cache = presentaciones
}

export function presentacionPorId(id: number): Presentacion | undefined {
  return obtenerPresentaciones().find((p) => p.id === id)
}

/**
 * Lee el JSON y revisa que ningún título ni alias sea igual a una palabra del bot o a un producto
 * (si no, ese mensaje haría dos cosas). Se llama al arrancar: si algo está mal, el bot no arranca.
 */
export function cargarPresentaciones(reservadas: Iterable<string>): number {
  const lista = [...reservadas]
  const ocupadas = new Set(lista.map(compactar))
  // También como se comparan los pedidos con relleno ("los tótems del village" = "totems village").
  const ocupadasReducidas = new Set(lista.map((r) => palabrasUtiles(r).join(' ')).filter(Boolean))
  const presentaciones = leerPresentacionesDeDisco()
  for (const p of presentaciones) {
    for (const clave of clavesDe(p)) {
      if (ocupadas.has(clave) || ocupadasReducidas.has(palabrasUtiles(clave).join(' '))) {
        throw new Error(`presentaciones.json, id ${p.id}: "${clave}" se confunde con una palabra del bot o con un producto`)
      }
    }
  }
  cache = presentaciones
  return presentaciones.length
}

/** Plural a singular, lo justo para comparar: "totems" → "totem", "tradicionales" → "tradicional". */
function raiz(palabra: string): string {
  if (palabra.length > 5 && palabra.endsWith('es') && !/[aeiou]es$/.test(palabra)) return palabra.slice(0, -2)
  if (palabra.length > 3 && palabra.endsWith('s')) return palabra.slice(0, -1)
  return palabra
}

function sinRelleno(palabras: string[]): string[] {
  let inicio = 0
  let fin = palabras.length
  while (inicio < fin && RELLENO_INICIO.has(palabras[inicio])) inicio++
  while (fin > inicio && RELLENO_FINAL.has(palabras[fin - 1])) fin--
  return palabras.slice(inicio, fin)
}

/** Lo que importa para buscar: sin relleno ni palabras vacías, en singular. */
function palabrasUtiles(texto: string): string[] {
  return compactar(texto)
    .split(' ')
    .filter((p) => p && !VACIAS.has(p))
    .map(raiz)
}

interface Indice {
  exactas: Map<string, Presentacion>
  /** Claves sin palabras vacías ("tótems del village" = "totems village"). Las que comparten dos presentaciones no entran. */
  reducidas: Map<string, Presentacion>
  /** Palabras de cada presentación: título y alias, y todo lo demás (ciudad, categoría, palabras clave). */
  palabras: Map<number, { titulo: Set<string>; todas: Set<string> }>
}

let indice: { de: Presentacion[]; indice: Indice } | undefined

function indiceDe(presentaciones: Presentacion[]): Indice {
  if (indice?.de === presentaciones) return indice.indice
  const exactas = new Map<string, Presentacion>()
  const reducidas = new Map<string, Presentacion | null>()
  const palabras = new Map<number, { titulo: Set<string>; todas: Set<string> }>()
  for (const p of presentaciones) {
    for (const clave of clavesDe(p)) {
      exactas.set(clave, p)
      const reducida = palabrasUtiles(clave).join(' ')
      if (reducida) reducidas.set(reducida, reducidas.has(reducida) && reducidas.get(reducida)?.id !== p.id ? null : p)
    }
    const titulo = new Set(palabrasUtiles([p.titulo, ...p.alias].join(' ')))
    const resto = palabrasUtiles([p.categoria, p.ciudad, p.tipoMedio, p.descripcion, p.palabrasClave].join(' '))
    palabras.set(p.id, { titulo, todas: new Set([...titulo, ...resto]) })
  }
  const unicas = new Map([...reducidas].filter((e): e is [string, Presentacion] => e[1] !== null))
  const nuevo = { exactas, reducidas: unicas, palabras }
  indice = { de: presentaciones, indice: nuevo }
  return nuevo
}

export type PedidoPresentacion =
  /** Escribió el título o un alias: se manda sin preguntar. */
  | { tipo: 'exacto'; presentacion: Presentacion }
  /** Pidió presentaciones sin decir cuál ("PRESENTACIONES", "link"). */
  | { tipo: 'lista' }
  /** Pidió una presentación con otras palabras. `opciones`: las que tienen todas las palabras escritas (o, si ninguna, las que más tienen: `aproximadas`). */
  | { tipo: 'buscar'; opciones: Presentacion[]; aproximadas: boolean }

/**
 * ¿El mensaje pide una presentación? `null` = no (sigue la cotización).
 * `textoLibre`: el bot espera un texto (observación, datos del cliente…); ahí solo cuenta el título o un alias
 * de varias palabras escrito solo, o un mensaje que empieza pidiendo la presentación ("link de…").
 */
export function leerPedidoPresentacion(
  mensaje: string,
  textoLibre = false,
  presentaciones: Presentacion[] = obtenerPresentaciones(),
): PedidoPresentacion | null {
  const m = compactar(mensaje)
  if (!m) return null
  const { exactas, reducidas, palabras } = indiceDe(presentaciones)
  const todas = m.split(' ')

  const exacta = exactas.get(m)
  if (exacta && (!textoLibre || todas.length > 1)) return { tipo: 'exacto', presentacion: exacta }

  // Cédulas, RUC, teléfonos y correos: son datos del cliente, no un pedido de presentación.
  if (/\d{7,}/.test(mensaje.replace(/[\s.-]/g, '')) || mensaje.includes('@')) return null

  const pide = textoLibre ? todas.slice(0, 3).some((p) => PIDE.has(p)) : todas.some((p) => PIDE.has(p))
  if (textoLibre && !pide) return null

  const sinCortesia = sinRelleno(todas).join(' ')
  const conRelleno = exactas.get(sinCortesia) ?? reducidas.get(palabrasUtiles(m).join(' '))
  if (conRelleno) return { tipo: 'exacto', presentacion: conRelleno }
  if (!pide) return null

  const buscadas = [...new Set(palabrasUtiles(m))]
  if (buscadas.length === 0) return { tipo: 'lista' }
  const puntaje = (p: Presentacion) => {
    const { titulo, todas: suyas } = palabras.get(p.id)!
    return { todas: buscadas.filter((b) => suyas.has(b)).length, titulo: buscadas.filter((b) => titulo.has(b)).length }
  }
  const conPuntaje = presentaciones.map((p) => ({ p, ...puntaje(p) }))
  const ordenar = (a: (typeof conPuntaje)[number], b: (typeof conPuntaje)[number]) =>
    b.todas - a.todas || b.titulo - a.titulo || Number(b.p.destacada) - Number(a.p.destacada)
  const completas = conPuntaje.filter((x) => x.todas === buscadas.length).sort(ordenar)
  if (completas.length > 0) return { tipo: 'buscar', opciones: completas.map((x) => x.p), aproximadas: false }

  // Ninguna tiene todas las palabras: las que más tienen, si tienen al menos la mitad.
  const mejor = Math.max(...conPuntaje.map((x) => x.todas))
  const aproximadas = mejor > 0 && mejor * 2 >= buscadas.length ? conPuntaje.filter((x) => x.todas === mejor).sort(ordenar) : []
  return { tipo: 'buscar', opciones: aproximadas.map((x) => x.p), aproximadas: true }
}

/**
 * Presentaciones fáciles de confundir con la elegida, que el mensaje no distingue:
 * la misma con precios / sin precios, o el mismo lugar con otro medio ("Tótems Mall del Sur" / "Pantallas Mall del Sur").
 * Si devuelve más de una, hay que preguntar en vez de mandar.
 */
export function confundibles(elegida: Presentacion, mensaje: string, presentaciones: Presentacion[] = obtenerPresentaciones()): Presentacion[] {
  const escritas = new Set(compactar(mensaje).split(' ').map(raiz))
  const titulo = compactar(elegida.titulo)
  const resultado = [elegida]
  const otro = (t: string) => presentaciones.find((p) => p.id !== elegida.id && compactar(p.titulo) === t)

  if (!escritas.has('con') && !escritas.has('sin')) {
    const gemela = titulo.includes('con precio')
      ? otro(titulo.replace('con precio', 'sin precio'))
      : titulo.includes('sin precio')
        ? otro(titulo.replace('sin precio', 'con precio'))
        : undefined
    if (gemela) resultado.push(gemela)
  }

  const [medio, ...lugar] = titulo.split(' ')
  if (lugar.length > 0 && !escritas.has(raiz(medio))) {
    for (const p of presentaciones) {
      const [suMedio, ...suLugar] = compactar(p.titulo).split(' ')
      if (p.id !== elegida.id && suMedio !== medio && suLugar.join(' ') === lugar.join(' ')) resultado.push(p)
    }
  }
  return resultado
}

/** El mensaje con el link: título en negrita, descripción (si dice algo más que el título) y el link solo en su línea. */
export function mensajePresentacion(p: Presentacion): string {
  const descripcion = p.descripcion && compactar(p.descripcion) !== compactar(p.titulo) ? p.descripcion : ''
  return [`**${p.titulo}**`, descripcion, p.link].filter(Boolean).join('\n')
}

/** Todas, en el orden en que se numeran en la lista: las destacadas primero y luego por categoría. */
export function ordenDeLista(presentaciones: Presentacion[] = obtenerPresentaciones()): { grupo: string; presentaciones: Presentacion[] }[] {
  const grupos = new Map<string, Presentacion[]>()
  const destacadas = presentaciones.filter((p) => p.destacada)
  if (destacadas.length > 0) grupos.set('Destacadas', destacadas)
  for (const p of presentaciones) {
    if (p.destacada) continue
    const grupo = p.categoria || 'Otras'
    const clave = [...grupos.keys()].find((g) => compactar(g) === compactar(grupo)) ?? grupo
    grupos.set(clave, [...(grupos.get(clave) ?? []), p])
  }
  return [...grupos].map(([grupo, lista]) => ({ grupo, presentaciones: lista }))
}

/** Lo que se le da a la IA para elegir: sin links. */
export function presentacionesParaIA(presentaciones: Presentacion[] = obtenerPresentaciones()): string {
  return presentaciones
    .map((p) =>
      [
        `${p.id}. ${p.titulo}`,
        p.alias.length > 0 && `alias: ${p.alias.join(', ')}`,
        p.ciudad && `ciudad: ${p.ciudad}`,
        p.categoria && `categoría: ${p.categoria}`,
        p.palabrasClave && `palabras: ${p.palabrasClave}`,
      ]
        .filter(Boolean)
        .join(' | '),
    )
    .join('\n')
}
