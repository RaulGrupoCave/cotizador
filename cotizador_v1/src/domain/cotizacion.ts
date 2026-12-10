import { calcularCotizacion } from './calculos'
import { sumarDias } from './formato'
import type { Cliente, CotizacionLista, Ejecutivo, Empresa, ItemCotizacion } from './tipos'

export interface DatosCotizacion {
  numero: string
  fecha: Date
  empresa: Empresa
  cliente: Cliente
  items: ItemCotizacion[]
  ivaPorcentaje: number
  /** Precio especial total sin IVA (clientes especiales). Omitir = sin descuento. */
  precioEspecialCentavos?: number
  ejecutivo: Ejecutivo
  formaPago: string
  /** Descripción u observaciones generales (opcional). */
  descripcion?: string
}

/** Largo máximo de la descripción (cabe holgada en el PDF). */
export const LARGO_MAXIMO_DESCRIPCION = 600

/** Sin espacios de más ni más de una línea en blanco seguida. */
export function limpiarDescripcion(texto = ''): string {
  return texto
    .split(/\r?\n/)
    .map((linea) => linea.replace(/\s+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, LARGO_MAXIMO_DESCRIPCION)
}

/** Arma la cotización final (datos congelados + cálculos). La usan la app web y el servidor de WhatsApp. */
export function armarCotizacion(datos: DatosCotizacion): CotizacionLista {
  const { lineas, totales } = calcularCotizacion(datos.items, datos.ivaPorcentaje, datos.precioEspecialCentavos)
  return {
    numero: datos.numero,
    fecha: datos.fecha,
    empresa: datos.empresa,
    cliente: {
      ...datos.cliente,
      nombre: datos.cliente.nombre.trim(),
      direccion: datos.cliente.direccion.trim(),
      correo: datos.cliente.correo?.trim() || undefined,
    },
    lineas,
    totales,
    ivaPorcentaje: datos.ivaPorcentaje,
    ejecutivo: {
      nombre: datos.ejecutivo.nombre.trim(),
      correo: datos.ejecutivo.correo.trim(),
      telefono: datos.ejecutivo.telefono.trim(),
    },
    formaPago: datos.formaPago.trim(),
    descripcion: limpiarDescripcion(datos.descripcion),
    validaHasta: sumarDias(datos.fecha, datos.empresa.diasValidez),
  }
}
