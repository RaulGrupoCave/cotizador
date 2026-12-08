import { calcularCotizacion } from './calculos'
import type { Cliente, CotizacionLista, Empresa, ItemCotizacion } from './tipos'

export interface DatosCotizacion {
  numero: string
  fecha: Date
  empresa: Empresa
  cliente: Cliente
  items: ItemCotizacion[]
  ivaPorcentaje: number
  /** Precio especial total sin IVA (clientes especiales). Omitir = sin descuento. */
  precioEspecialCentavos?: number
}

/** Arma la cotización final (datos congelados + cálculos). La usan la app web y el servidor de WhatsApp. */
export function armarCotizacion(datos: DatosCotizacion): CotizacionLista {
  const { lineas, totales } = calcularCotizacion(datos.items, datos.ivaPorcentaje, datos.precioEspecialCentavos)
  return {
    numero: datos.numero,
    fecha: datos.fecha,
    empresa: datos.empresa,
    cliente: { ...datos.cliente, nombre: datos.cliente.nombre.trim(), direccion: datos.cliente.direccion.trim() },
    lineas,
    totales,
    ivaPorcentaje: datos.ivaPorcentaje,
  }
}
