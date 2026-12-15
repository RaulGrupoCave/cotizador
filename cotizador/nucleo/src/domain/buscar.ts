import type { Producto } from './tipos'

/** Minúsculas y sin tildes: "Iluminación" → "iluminacion". */
export function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

/** Minúsculas, sin tildes ni signos, con un solo espacio entre palabras: "¡Tótems P.S. Durán!" → "totems p s duran". */
export function compactar(texto: string): string {
  return normalizar(texto).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
}

/** Filtra por nombre o código. Todas las palabras escritas deben aparecer (en cualquier orden). */
export function filtrarProductos(productos: Producto[], consulta: string): Producto[] {
  const palabras = normalizar(consulta).split(/\s+/).filter(Boolean)
  if (palabras.length === 0) return productos
  return productos.filter((p) => {
    const texto = normalizar(`${p.nombre} ${p.codigo}`)
    return palabras.every((palabra) => texto.includes(palabra))
  })
}
