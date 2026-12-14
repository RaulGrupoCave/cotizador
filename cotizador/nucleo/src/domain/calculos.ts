import type { ItemCotizacion } from './tipos'

// Funciones puras. Todo en centavos.

export interface LineaCalculada {
  item: ItemCotizacion
  precioUnitarioCentavos: number
  subtotalCentavos: number
}

/** Los montos que se muestran en la hoja y se guardan en el historial. */
export type TotalesHoja = Pick<Totales, 'subtotalCentavos' | 'descuentoCentavos' | 'ivaCentavos' | 'totalCentavos'>

export interface Totales {
  /** Suma de los productos a precio normal, sin IVA. */
  subtotalCentavos: number
  /** Diferencia entre el precio normal y el precio especial (0 si no hay precio especial). */
  descuentoCentavos: number
  /** Subtotal menos descuento: lo que se cobra antes del IVA. */
  subtotalConDescuentoCentavos: number
  /** Base que grava IVA, ya con su parte del descuento. */
  baseIvaCentavos: number
  /** Base 0 %, ya con su parte del descuento. */
  baseCeroCentavos: number
  ivaCentavos: number
  totalCentavos: number
}

export function calcularLinea(item: ItemCotizacion): LineaCalculada {
  return {
    item,
    precioUnitarioCentavos: item.producto.precioCentavos,
    subtotalCentavos: Math.round(item.cantidad * item.producto.precioCentavos),
  }
}

/**
 * @param precioEspecialCentavos total sin IVA que se le cobra a un cliente especial.
 *   El descuento (subtotal − precio especial) se aplica antes del IVA. Si se omite, no hay descuento.
 */
export function calcularCotizacion(items: ItemCotizacion[], ivaPorcentaje: number, precioEspecialCentavos?: number) {
  const lineas = items.map(calcularLinea)

  let subtotal = 0
  let baseIva = 0
  for (const linea of lineas) {
    subtotal += linea.subtotalCentavos
    if (linea.item.producto.gravaIva) baseIva += linea.subtotalCentavos
  }
  const baseCero = subtotal - baseIva

  const descuento =
    precioEspecialCentavos === undefined ? 0 : Math.min(Math.max(subtotal - precioEspecialCentavos, 0), subtotal)

  // El descuento se reparte en proporción entre la base con IVA y la base 0 %.
  const descuentoBaseIva = subtotal > 0 ? Math.round((descuento * baseIva) / subtotal) : 0
  const baseIvaNeta = baseIva - descuentoBaseIva
  const baseCeroNeta = baseCero - (descuento - descuentoBaseIva)
  const iva = Math.round((baseIvaNeta * ivaPorcentaje) / 100)

  const totales: Totales = {
    subtotalCentavos: subtotal,
    descuentoCentavos: descuento,
    subtotalConDescuentoCentavos: subtotal - descuento,
    baseIvaCentavos: baseIvaNeta,
    baseCeroCentavos: baseCeroNeta,
    ivaCentavos: iva,
    totalCentavos: subtotal - descuento + iva,
  }
  return { lineas, totales }
}

/** Porcentaje de descuento equivalente (1 decimal). 0 si no hay descuento. */
export function porcentajeDescuento(totales: Pick<Totales, 'subtotalCentavos' | 'descuentoCentavos'>): number {
  if (totales.subtotalCentavos <= 0 || totales.descuentoCentavos <= 0) return 0
  return Math.round((totales.descuentoCentavos / totales.subtotalCentavos) * 1000) / 10
}
