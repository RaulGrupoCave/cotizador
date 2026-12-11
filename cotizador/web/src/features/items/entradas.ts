import { parsearMontoACentavos } from '@cotizador/nucleo/domain/dinero'
import type { ItemCotizacion, Producto } from '@cotizador/nucleo/domain/tipos'

/** Lo que el usuario escribe por producto (texto, tal como está en el input). */
export interface EntradaProducto {
  cantidad: string
  /** Descripción opcional de este producto en la cotización. */
  descripcion?: string
}

export type EntradasProductos = Record<string, EntradaProducto>

export interface ErroresEntrada {
  cantidad?: string
}

/** Acepta enteros o hasta 2 decimales ("2", "2,5", "2.75"). Null si no es válida o es 0. */
export function parsearCantidad(texto: string): number | null {
  const limpio = texto.trim().replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return null
  const n = Number(limpio)
  return n > 0 ? n : null
}

/**
 * Convierte las entradas de texto en ítems de cotización y reporta los errores por producto.
 * Respeta el orden en que se agregaron los productos (orden de inserción de `entradas`).
 */
export function construirItems(productos: Producto[], entradas: EntradasProductos) {
  const items: ItemCotizacion[] = []
  const errores: Record<string, ErroresEntrada> = {}
  const porCodigo = new Map(productos.map((p) => [p.codigo, p]))

  for (const [codigo, entrada] of Object.entries(entradas)) {
    const producto = porCodigo.get(codigo)
    if (!producto) continue

    const cantidad = parsearCantidad(entrada.cantidad)
    if (cantidad === null) {
      errores[codigo] = { cantidad: entrada.cantidad.trim() ? 'Cantidad no válida' : 'Ingresa la cantidad' }
    } else {
      items.push({ producto, cantidad, descripcion: entrada.descripcion })
    }
  }

  return { items, errores }
}

/**
 * Precio especial (total sin IVA) escrito por el usuario. Vacío = sin precio especial.
 * No puede ser mayor que el precio normal (sería un recargo, no un descuento).
 */
export function parsearPrecioEspecial(
  texto: string,
  subtotalNormalCentavos: number,
): { centavos?: number; error?: string } {
  if (!texto.trim()) return {}
  const valor = parsearMontoACentavos(texto)
  if (valor === null) return { error: 'Valor no válido. Ej: 850,00' }
  if (valor <= 0) return { error: 'Debe ser mayor a 0' }
  if (valor > subtotalNormalCentavos) return { error: 'No puede ser mayor al precio normal' }
  return { centavos: valor }
}
