import { EMPRESAS } from '../src/config/empresas'
import { obtenerProductos } from '../src/config/precios'
import type { IdEmpresa, Producto } from '../src/domain/tipos'
import { normalizar } from '../src/features/items/buscar'

// Interpretación de mensajes SIN IA (decisión Fase 0): se buscan los productos de la lista de precios
// por palabras y se toma la cantidad del número escrito. Nunca se inventan productos ni precios:
// todo sale de src/config/precios.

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

/** "Roll-ups" → "rollups"? No: se separa por símbolos y se quita la "s" final: ["roll", "up"]. */
function palabras(texto: string): string[] {
  return normalizar(texto)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((p) => (p.length > 3 && p.endsWith('es') && !p.endsWith('ees') ? p.slice(0, -2) : p))
    .map((p) => (p.length > 2 && p.endsWith('s') ? p.slice(0, -1) : p))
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

function numerosDe(texto: string): { valor: number; texto: string }[] {
  const encontrados = [...texto.matchAll(/(?<![a-z0-9])(\d+(?:[.,]\d+)?)(?![a-z0-9])/gi)].map((m) => ({
    valor: Number(m[1].replace(',', '.')),
    texto: m[1],
  }))
  for (const palabra of normalizar(texto).split(/[^a-z]+/)) {
    if (palabra in NUMEROS_EN_LETRAS) encontrados.push({ valor: NUMEROS_EN_LETRAS[palabra], texto: palabra })
  }
  return encontrados
}

export function todosLosProductos(): ProductoDeEmpresa[] {
  return EMPRESAS.flatMap((e) => obtenerProductos(e.id).map((producto) => ({ empresaId: e.id, producto })))
}

/** Busca los productos de un pedido. `catalogo` = productos entre los que se busca. */
export function buscarCandidatos(texto: string, catalogo: ProductoDeEmpresa[]): ProductoDeEmpresa[] {
  const normal = normalizar(texto)
  const porCodigo = catalogo.filter((c) => new RegExp(`(^|[^a-z0-9])${normalizar(c.producto.codigo)}($|[^a-z0-9])`).test(normal))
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
  return candidatos
}

/**
 * La cantidad es el primer número que no forma parte del nombre del producto
 * ("2 roll-up 80 × 200" → 2). Sin número = 1. Devuelve null si la cantidad no es válida.
 */
export function cantidadDe(texto: string, candidatos: ProductoDeEmpresa[]): number | null {
  const enNombres = new Set(candidatos.flatMap((c) => [...palabrasProducto(c.producto)]))
  const numero = numerosDe(texto).find((n) => !enNombres.has(normalizar(n.texto)))
  if (!numero) return 1
  return numero.valor > 0 && numero.valor <= CANTIDAD_MAXIMA ? numero.valor : null
}

export function interpretarPedidos(texto: string, catalogo: ProductoDeEmpresa[]): PedidoDetectado[] {
  return separarPedidos(texto).map((parte) => {
    const candidatos = buscarCandidatos(parte, catalogo)
    return { texto: parte, cantidad: cantidadDe(parte, candidatos) ?? 0, candidatos }
  })
}
