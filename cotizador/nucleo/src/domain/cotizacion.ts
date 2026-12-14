import { calcularCotizacion } from './calculos'
import { sumarDias } from './formato'
import type { Cliente, CotizacionLista, Ejecutivo, Empresa, ItemCotizacion } from './tipos'

export interface DatosCotizacion {
  numero: string
  fecha: Date
  /** Omitir = la misma `fecha`. */
  fechaEmision?: Date
  /** Omitir = fecha de emisión + días de validez de la empresa. */
  validaHasta?: Date
  empresa: Empresa
  cliente: Cliente
  items: ItemCotizacion[]
  ivaPorcentaje: number
  /** Precio especial total sin IVA (clientes especiales). Omitir = sin descuento. */
  precioEspecialCentavos?: number
  ejecutivo: Ejecutivo
  formaPago: string
  /** Observación general de la cotización (opcional). */
  observacion?: string
  /** Términos y condiciones escritos por el vendedor (opcional). */
  terminos?: string
}

/** Largo máximo de la observación general (cabe holgada en el PDF). */
export const LARGO_MAXIMO_OBSERVACION = 600
/** Largo máximo de los términos y condiciones. */
export const LARGO_MAXIMO_TERMINOS = 1500
/** Largo máximo de la descripción de cada producto. */
export const LARGO_MAXIMO_DESCRIPCION_PRODUCTO = 250

/** Sin espacios de más ni más de una línea en blanco seguida, y cortado al largo máximo. */
export function limpiarTexto(texto = '', largoMaximo = LARGO_MAXIMO_OBSERVACION): string {
  return texto
    .split(/\r?\n/)
    .map((linea) => linea.replace(/\s+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, largoMaximo)
}

/** Arma la cotización final (datos congelados + cálculos). La usan la app web y el servidor de WhatsApp. */
export function armarCotizacion(datos: DatosCotizacion): CotizacionLista {
  const items = datos.items.map((item) => ({
    ...item,
    descripcion: limpiarTexto(item.descripcion, LARGO_MAXIMO_DESCRIPCION_PRODUCTO) || undefined,
  }))
  const { lineas, totales } = calcularCotizacion(items, datos.ivaPorcentaje, datos.precioEspecialCentavos)
  const fechaEmision = datos.fechaEmision ?? datos.fecha
  return {
    numero: datos.numero,
    fecha: datos.fecha,
    fechaEmision,
    empresa: datos.empresa,
    cliente: {
      ...datos.cliente,
      nombre: datos.cliente.nombre.trim(),
      direccion: datos.cliente.direccion.trim(),
      telefono: datos.cliente.telefono?.trim() || undefined,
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
    observacion: limpiarTexto(datos.observacion),
    terminos: limpiarTexto(datos.terminos, LARGO_MAXIMO_TERMINOS),
    validaHasta: datos.validaHasta ?? sumarDias(fechaEmision, datos.empresa.diasValidez),
  }
}
