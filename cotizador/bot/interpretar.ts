import { EMPRESAS } from '@cotizador/nucleo/config/empresas'
import type { IdEmpresa, Producto } from '@cotizador/nucleo/domain/tipos'
import { normalizar } from '@cotizador/nucleo/domain/buscar'
import { obtenerProductos } from './catalogo'

// Interpretación de mensajes SIN IA (decisión Fase 0): se buscan los productos de la lista de precios
// por palabras y se toma la cantidad del número escrito. Nunca se inventan productos ni precios:
// todo sale de las listas de src/config/precios/listas/.

export interface ProductoDeEmpresa {
  empresaId: IdEmpresa
  producto: Producto
}

export interface PedidoDetectado {
  /** Texto del pedido tal como lo escribió el cliente (para decir "No encontré …"). */
  texto: string
  cantidad: number
  /** Productos que coinciden mejor. 0 = no se encontró; 1 = claro; 2+ = hay que preguntar. */
  candidatos: ProductoDeEmpresa[]
}

/** Palabras que no ayudan a encontrar un producto. */
const PALABRAS_VACIAS = new Set(
  (
    'a al con de del el en la las lo los me mi para por que q un una unas unos ' +
    'quiero quisiera necesito dame deme dar cotizar cotizame cotizacion cotizaciones precio precios valor ' +
    'hola buenas buenos dias tardes noches favor porfa gracias tambien mas otro otra otros otras ' +
    'cantidad unidad unidades u x m m2 mt mts metro metros cuadrado cuadrados'
  ).split(' '),
)

const NUMEROS_EN_LETRAS: Record<string, number> = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
}

const CANTIDAD_MAXIMA = 100_000

/** Quita el plural: "reflectores" → "reflector", "tiras" → "tira". */
function singular(p: string): string {
  const sinEs = p.length > 3 && p.endsWith('es') && !p.endsWith('ees') ? p.slice(0, -2) : p
  return sinEs.length > 2 && sinEs.endsWith('s') ? sinEs.slice(0, -1) : sinEs
}

/** "Roll-ups" → "rollups"? No: se separa por símbolos y se quita la "s" final: ["roll", "up"]. */
function palabras(texto: string): string[] {
  return normalizar(texto).split(/[^a-z0-9]+/).filter(Boolean).map(singular)
}

function palabrasProducto(p: Producto): Set<string> {
  return new Set(palabras(`${p.nombre} ${p.codigo}`))
}

/** Separa "2 roll-up, 3,5 m2 de lona y 100 tarjetas" en pedidos (sin cortar decimales como 3,5). */
export function separarPedidos(texto: string): string[] {
  return texto
    .split(/(?<!\d),|,(?!\d)|[;\n]|\s+y\s+|\s+e\s+/i)
    .map((s) => s.trim())
    .filter(Boolean)
}

const NUMERO = /^\d+(?:[.,]\d+)?$/

/**
 * Parte el texto en fichas: números sueltos ("3,5", "005") y palabras ("tira", "m2", "100w").
 * Un número pegado a letras ("100w", "80x200") no cuenta como número.
 */
function fichas(texto: string): string[] {
  return normalizar(texto).match(/\d+(?:[.,]\d+)?(?![a-z0-9])|[a-z0-9]+/g) ?? []
}

/** Valor de una ficha si es un número ("3,5" → 3.5, "dos" → 2); si no, undefined. */
function valorDe(ficha: string): number | undefined {
  if (NUMERO.test(ficha)) return Number(ficha.replace(',', '.'))
  return NUMEROS_EN_LETRAS[ficha]
}

function contieneCodigo(textoNormal: string, codigo: string): boolean {
  return new RegExp(`(^|[^a-z0-9])${normalizar(codigo)}($|[^a-z0-9])`).test(textoNormal)
}

/** Productos de una empresa, listos para buscar. */
export function catalogoDe(empresaId: IdEmpresa): ProductoDeEmpresa[] {
  return obtenerProductos(empresaId).map((producto) => ({ empresaId, producto }))
}

/** Productos de todas las empresas del bot (para reconocer un pedido antes de elegir la empresa). */
export function todosLosProductos(): ProductoDeEmpresa[] {
  return EMPRESAS.flatMap((e) => catalogoDe(e.id))
}

/**
 * Entre productos empatados por palabras, prefiere los que tienen los números escritos
 * ("pantalla lg 55" → la de 55", no la de 65"). Si ninguno los tiene, deja el empate.
 */
function desempatarPorNumeros(texto: string, candidatos: ProductoDeEmpresa[]): ProductoDeEmpresa[] {
  if (candidatos.length < 2) return candidatos
  const numeros = new Set(palabras(texto).filter((p) => /^\d+$/.test(p)))
  if (numeros.size === 0) return candidatos
  const puntos = candidatos.map((c) => [...palabrasProducto(c.producto)].filter((p) => numeros.has(p)).length)
  const mejor = Math.max(...puntos)
  return mejor === 0 ? candidatos : candidatos.filter((_, i) => puntos[i] === mejor)
}

/** Busca los productos de un pedido. `catalogo` = productos entre los que se busca. */
export function buscarCandidatos(texto: string, catalogo: ProductoDeEmpresa[]): ProductoDeEmpresa[] {
  const normal = normalizar(texto)
  const porCodigo = catalogo.filter((c) => contieneCodigo(normal, c.producto.codigo))
  if (porCodigo.length > 0) return porCodigo

  const buscadas = palabras(texto).filter((p) => !PALABRAS_VACIAS.has(p) && !/^\d+$/.test(p) && !(p in NUMEROS_EN_LETRAS))
  if (buscadas.length === 0) return []

  let mejor = 0
  let candidatos: ProductoDeEmpresa[] = []
  for (const c of catalogo) {
    const propias = palabrasProducto(c.producto)
    const puntos = buscadas.filter((p) => propias.has(p)).length
    if (puntos === 0 || puntos < mejor) continue
    if (puntos > mejor) {
      mejor = puntos
      candidatos = []
    }
    candidatos.push(c)
  }
  return desempatarPorNumeros(texto, candidatos)
}

/**
 * Cantidad del pedido. Sin número = 1. Devuelve null si la cantidad no es válida.
 * - Un número escrito ANTES del producto es la cantidad: "5 tira led de 5 metros" → 5, "2 roll-up 80 × 200" → 2.
 * - Si no hay, el primer número de después que no sea del nombre (o del código, si se escribió el código).
 *   Cada número del nombre se descuenta una sola vez: "tira led 5 m" → 1, "tira led 5 m x 3" → 3.
 */
export function cantidadDe(texto: string, candidatos: ProductoDeEmpresa[]): number | null {
  const lista = fichas(texto)
  const normal = normalizar(texto)

  const palabrasDelProducto = new Set(candidatos.flatMap((c) => [...palabrasProducto(c.producto)]))
  const esPalabraDelProducto = (f: string) =>
    valorDe(f) === undefined && !PALABRAS_VACIAS.has(singular(f)) && palabrasDelProducto.has(singular(f))
  const inicio = lista.findIndex(esPalabraDelProducto)

  const numeros = lista.flatMap((f, i) => {
    const valor = valorDe(f)
    return valor === undefined ? [] : [{ i, valor }]
  })

  let numero = inicio >= 0 ? numeros.filter((n) => n.i < inicio).at(-1) : undefined
  if (!numero) {
    const porCodigo = candidatos.filter((c) => contieneCodigo(normal, c.producto.codigo))
    const referencias = porCodigo.length > 0 ? porCodigo.map((c) => c.producto.codigo) : candidatos.map((c) => c.producto.nombre)
    // Cuántas veces aparece cada número en el nombre (o el código) del producto.
    const delProducto = new Map<number, number>()
    for (const f of fichas(referencias.join(' '))) {
      if (!NUMERO.test(f)) continue
      const valor = Number(f.replace(',', '.'))
      delProducto.set(valor, (delProducto.get(valor) ?? 0) + 1)
    }
    numero = numeros.find((n) => {
      const veces = delProducto.get(n.valor) ?? 0
      if (veces === 0) return true
      delProducto.set(n.valor, veces - 1)
      return false
    })
  }

  if (!numero) return 1
  return numero.valor > 0 && numero.valor <= CANTIDAD_MAXIMA ? numero.valor : null
}

export function interpretarPedidos(texto: string, catalogo: ProductoDeEmpresa[]): PedidoDetectado[] {
  return separarPedidos(texto).map((parte) => {
    const candidatos = buscarCandidatos(parte, catalogo)
    return { texto: parte, cantidad: cantidadDe(parte, candidatos) ?? 0, candidatos }
  })
}
