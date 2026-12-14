import { CONSUMIDOR_FINAL } from './validaciones'
import { formatearFecha, formatearHora } from './formato'
import type { Cliente, CotizacionLista, Ejecutivo, Empresa } from './tipos'

// Textos de la hoja de cotización que comparten la previsualización (HojaCotizacion.tsx) y el PDF
// (generarPdf.ts), para que los dos muestren siempre lo mismo.

/** Líneas debajo de la razón social: RUC, dirección, teléfono, correo del asesor y web. */
export function lineasEmpresa(empresa: Empresa, ejecutivo: Ejecutivo): string[] {
  return [
    empresa.ruc && `RUC: ${empresa.ruc}`,
    empresa.direccion,
    empresa.telefono && `Tel: ${empresa.telefono}`,
    ejecutivo.correo || empresa.correo,
    empresa.web,
  ].filter((d): d is string => Boolean(d))
}

/** Líneas del bloque "Cliente" debajo del nombre. */
export function lineasCliente(cliente: Cliente): string[] {
  const identificacion = cliente.identificacion === CONSUMIDOR_FINAL ? 'Consumidor final' : cliente.identificacion
  const telefono = cliente.telefono?.trim()
  return [
    identificacion && `RUC / Cédula: ${identificacion}`,
    cliente.direccion.trim(),
    telefono && `Tel: ${telefono}`,
    cliente.correo?.trim(),
  ].filter((d): d is string => Boolean(d))
}

/** Datos del asesor al pie: correo, teléfono (el suyo o el de la empresa) y dirección de la empresa. La web va aparte, en negrita. */
export function lineasAsesor(empresa: Empresa, ejecutivo: Ejecutivo): string[] {
  return [ejecutivo.correo || empresa.correo, ejecutivo.telefono || empresa.telefono, empresa.direccion].filter(
    (d): d is string => Boolean(d),
  )
}

/** Fecha de emisión, validez, forma de pago y ejecutivo. */
export function datosCotizacion(c: Pick<CotizacionLista, 'fechaEmision' | 'validaHasta' | 'formaPago' | 'ejecutivo'>): [string, string][] {
  return [
    ['Fecha de emisión', formatearFecha(c.fechaEmision)],
    ['Válida hasta', formatearFecha(c.validaHasta)],
    ['Forma de pago', c.formaPago || '-'],
    ['Ejecutivo', c.ejecutivo.nombre || '-'],
  ]
}

/** Primera línea de la franja inferior: "Cotización N° DP-000001 - Generada el 10/12/2026 a las 11:45". */
export function textoGenerada(c: Pick<CotizacionLista, 'numero' | 'fecha'>): string {
  return `Cotización N° ${c.numero} - Generada el ${formatearFecha(c.fecha)} a las ${formatearHora(c.fecha)}`
}

/** Segunda línea de la franja inferior: "Duoprint-G S.A. | RUC: 0992670835001". */
export function textoEmpresaPie(empresa: Empresa): string {
  return [empresa.razonSocial || empresa.nombreComercial, empresa.ruc && `RUC: ${empresa.ruc}`].filter(Boolean).join(' | ')
}

/** "m²" se muestra junto al nombre; "unidad" no hace falta. */
export function descripcionProducto(nombre: string, unidad: string): string {
  return unidad && unidad !== 'unidad' ? `${nombre} (${unidad})` : nombre
}
