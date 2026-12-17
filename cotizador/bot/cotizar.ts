import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { FORMA_PAGO_POR_DEFECTO } from '@cotizador/nucleo/config/condiciones'
import { buscarEmpresa } from '@cotizador/nucleo/config/empresas'
import { IVA_PORCENTAJE } from '@cotizador/nucleo/config/impuestos'
import { armarCotizacion } from '@cotizador/nucleo/domain/cotizacion'
import { formatearDolares } from '@cotizador/nucleo/domain/dinero'
import { formatearFecha } from '@cotizador/nucleo/domain/formato'
import type { CotizacionLista, Ejecutivo, Empresa } from '@cotizador/nucleo/domain/tipos'
import { generarPdfBytes, nombreArchivoPdf, type CargadorLogo } from '@cotizador/nucleo/pdf/generarPdf'
import type { Almacen } from './almacen'
import { fechasDelBorrador, itemsDelBorrador, type Borrador } from './conversacion'

/**
 * Marca de las cotizaciones hechas por WhatsApp: "DP-B-000001" (B de bot). Así no chocan con la numeración
 * por dispositivo de la app web ("DP-000001"). Decisión Fase 0, ver MEMORY.md.
 * Hasta el 2026-12-14 la marca era "W": las cotizaciones ya enviadas conservan su número y el consecutivo sigue.
 */
export const MARCA_WHATSAPP = 'B'

export function numeroWhatsapp(empresa: Empresa, consecutivo: number): string {
  return `${empresa.prefijoNumeracion}-${MARCA_WHATSAPP}-${String(consecutivo).padStart(6, '0')}`
}

/** Cargador de logos para Node: lee el archivo de `public/` (el navegador usa fetch). */
export function cargadorLogoDesdeCarpeta(carpetaPublica: string): CargadorLogo {
  return async (ruta) => {
    const formato = { '.png': 'PNG', '.jpg': 'JPEG', '.jpeg': 'JPEG' }[extname(ruta).toLowerCase()] as 'PNG' | 'JPEG' | undefined
    if (!formato) return null
    const archivo = join(carpetaPublica, normalize(ruta).replace(/^([/\\])+/, ''))
    if (!archivo.startsWith(carpetaPublica)) return null
    try {
      const datos = await readFile(archivo)
      return { data: `data:image/${formato.toLowerCase()};base64,${datos.toString('base64')}`, formato }
    } catch {
      return null
    }
  }
}

export interface CotizacionGenerada {
  cotizacion: CotizacionLista
  pdf: Uint8Array
  nombreArchivo: string
  /** Texto que acompaña al PDF en el mismo mensaje. */
  pie: string
}

/** Arma la cotización del borrador confirmado, le asigna número y genera el PDF (misma plantilla que la app). */
export async function generarCotizacion(
  borrador: Borrador,
  almacen: Almacen,
  carpetaPublica: string,
  ejecutivo: Ejecutivo = { nombre: '', correo: '', telefono: '' },
  fecha = new Date(),
): Promise<CotizacionGenerada> {
  const empresa = buscarEmpresa(borrador.empresaId)
  const items = itemsDelBorrador(borrador)
  const { nombre, identificacion, direccion, telefono, correo } = borrador.cliente
  if (!empresa || items.length === 0 || !nombre || !identificacion || !direccion) {
    throw new Error('Borrador incompleto')
  }
  const { emision, validaHasta } = fechasDelBorrador(borrador, fecha)
  const numero = numeroWhatsapp(empresa, almacen.siguienteConsecutivo(empresa.id))
  const cotizacion = armarCotizacion({
    numero,
    fecha,
    fechaEmision: emision,
    validaHasta,
    empresa,
    cliente: { nombre, identificacion, direccion, telefono, correo },
    items,
    ivaPorcentaje: IVA_PORCENTAJE,
    ejecutivo,
    // Los borradores de antes de preguntar la forma de pago no la tienen.
    formaPago: borrador.formaPago ?? FORMA_PAGO_POR_DEFECTO,
    observacion: borrador.observacion,
    terminos: borrador.terminos,
    // Decisión Fase 0: el bot nunca aplica precio especial; eso lo hace un vendedor.
  })
  const pdf = await generarPdfBytes(cotizacion, { cargarLogo: cargadorLogoDesdeCarpeta(carpetaPublica) })
  const pie =
    `Aquí está tu cotización ${numero} de ${empresa.nombreComercial}. ` +
    `Total: ${formatearDolares(cotizacion.totales.totalCentavos)} (IVA incluido). ` +
    `Válida hasta el ${formatearFecha(cotizacion.validaHasta)}.\nEscribe **NUEVA** para otra cotización o **AYUDA** para hablar con un supervisor.`
  return { cotizacion, pdf, nombreArchivo: nombreArchivoPdf(cotizacion), pie }
}
