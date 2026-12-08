import { jsPDF } from 'jspdf'
import { autoTable } from 'jspdf-autotable'
import { porcentajeDescuento } from '../../domain/calculos'
import { formatearDolares } from '../../domain/dinero'
import { aTextoArchivo, formatearCantidad, formatearFecha } from '../../domain/formato'
import type { CotizacionLista, Empresa } from '../../domain/tipos'

// Plantilla única del PDF (A4, en mm), parametrizada por empresa.
// Este módulo se carga bajo demanda (import dinámico) para no pesar en la carga inicial de la app.

const MARGEN = 15
const ANCHO = 210
const DERECHA = ANCHO - MARGEN
const GRIS: [number, number, number] = [107, 114, 128]
const NEGRO: [number, number, number] = [17, 24, 39]

type RGB = [number, number, number]

function hexARgb(hex: string): RGB {
  const limpio = hex.replace('#', '')
  const valor = parseInt(limpio.length === 3 ? limpio.replace(/./g, '$&$&') : limpio, 16)
  return [(valor >> 16) & 255, (valor >> 8) & 255, valor & 255]
}

/** Las fuentes estándar del PDF no tienen algunos símbolos Unicode: se reemplazan por equivalentes. */
function seguro(texto: string): string {
  return texto.replaceAll(String.fromCharCode(0x2212), '-').replaceAll(String.fromCharCode(0xa0), ' ')
}

/** Logo listo para el PDF: data URL (o base64) y formato que entiende jsPDF. */
export interface LogoPdf {
  data: string
  formato: 'PNG' | 'JPEG'
}

/** Recibe la ruta del logo (ej. "/logos/duoprint.png") y lo devuelve listo, o null si no se pudo. */
export type CargadorLogo = (ruta: string) => Promise<LogoPdf | null>

export interface OpcionesPdf {
  /** En el navegador se usa `fetch`; en el servidor se inyecta un cargador que lee de `public/`. */
  cargarLogo?: CargadorLogo
}

/** Cargador del navegador: pide el logo a /public. Si falla, devuelve null y se dibujan las iniciales. */
async function cargarLogoNavegador(ruta: string): Promise<LogoPdf | null> {
  try {
    const respuesta = await fetch(ruta)
    if (!respuesta.ok) return null
    const blob = await respuesta.blob()
    const data = await new Promise<string>((resolve, reject) => {
      const lector = new FileReader()
      lector.onload = () => resolve(lector.result as string)
      lector.onerror = () => reject(lector.error)
      lector.readAsDataURL(blob)
    })
    const formato = blob.type.includes('png') ? 'PNG' : blob.type.includes('jpeg') || blob.type.includes('jpg') ? 'JPEG' : null
    return formato ? { data, formato } : null
  } catch {
    return null
  }
}

function iniciales(empresa: Empresa): string {
  return empresa.nombreComercial.replace(/[^A-Z]/g, '').slice(0, 2) || empresa.nombreComercial.slice(0, 2).toUpperCase()
}

export function nombreArchivoPdf(cotizacion: CotizacionLista): string {
  const partes = ['Cotizacion', cotizacion.empresa.nombreComercial, cotizacion.numero, cotizacion.cliente.nombre]
  return `${partes.map(aTextoArchivo).filter(Boolean).join('-')}.pdf`
}

/** PDF como Blob (navegador: descargar / compartir). */
export async function generarPdfCotizacion(cotizacion: CotizacionLista, opciones: OpcionesPdf = {}): Promise<Blob> {
  const doc = await dibujarPdf(cotizacion, opciones)
  return doc.output('blob')
}

/** PDF como bytes (servidor: adjuntarlo en un mensaje). */
export async function generarPdfBytes(cotizacion: CotizacionLista, opciones: OpcionesPdf = {}): Promise<Uint8Array> {
  const doc = await dibujarPdf(cotizacion, opciones)
  return new Uint8Array(doc.output('arraybuffer'))
}

async function dibujarPdf(cotizacion: CotizacionLista, opciones: OpcionesPdf): Promise<jsPDF> {
  const cargarLogo = opciones.cargarLogo ?? cargarLogoNavegador
  const { empresa, cliente, lineas, totales } = cotizacion
  const color = hexARgb(empresa.color)
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  doc.setProperties({ title: `Cotización ${cotizacion.numero}`, author: empresa.razonSocial || empresa.nombreComercial })

  // Franja superior con el color de la empresa
  doc.setFillColor(...color)
  doc.rect(0, 0, ANCHO, 6, 'F')

  // Logo (o iniciales si aún no hay logo)
  const tamanoLogo = 22
  const yLogo = 14
  const logo = empresa.logo ? await cargarLogo(empresa.logo) : null
  if (logo) {
    doc.addImage(logo.data, logo.formato, MARGEN, yLogo, tamanoLogo, tamanoLogo)
  } else {
    doc.setDrawColor(...color)
    doc.setLineWidth(0.6)
    doc.roundedRect(MARGEN, yLogo, tamanoLogo, tamanoLogo, 3, 3, 'S')
    doc.setTextColor(...color)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(16)
    doc.text(iniciales(empresa), MARGEN + tamanoLogo / 2, yLogo + tamanoLogo / 2 + 2, { align: 'center' })
  }

  // Datos de la empresa
  const xEmpresa = MARGEN + tamanoLogo + 6
  doc.setTextColor(...NEGRO)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(13)
  doc.text(seguro(empresa.razonSocial || empresa.nombreComercial), xEmpresa, yLogo + 5)
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(...GRIS)
  const datosEmpresa = [
    empresa.ruc && `RUC ${empresa.ruc}`,
    empresa.direccion,
    empresa.telefono && `Tel. ${empresa.telefono}`,
    empresa.correo,
  ].filter((d): d is string => Boolean(d))
  datosEmpresa.forEach((dato, i) => doc.text(seguro(dato), xEmpresa, yLogo + 10 + i * 4, { maxWidth: 85 }))

  // Bloque "COTIZACIÓN" a la derecha
  doc.setTextColor(...color)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.text('COTIZACIÓN', DERECHA, yLogo + 5, { align: 'right' })
  doc.setFontSize(10)
  doc.setTextColor(...NEGRO)
  doc.text(`N.º ${cotizacion.numero}`, DERECHA, yLogo + 11, { align: 'right' })
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8.5)
  doc.setTextColor(...GRIS)
  doc.text(formatearFecha(cotizacion.fecha), DERECHA, yLogo + 16, { align: 'right' })
  doc.text(`Válida por ${empresa.diasValidez} días`, DERECHA, yLogo + 20, { align: 'right' })

  // Datos del cliente
  let y = Math.max(yLogo + tamanoLogo, yLogo + 10 + datosEmpresa.length * 4) + 8
  doc.setDrawColor(229, 231, 235)
  doc.setLineWidth(0.3)
  doc.line(MARGEN, y - 4, DERECHA, y - 4)

  const filasCliente: [string, string][] = [
    ['Cliente', cliente.nombre.trim()],
    ['RUC / Cédula', cliente.identificacion],
    ['Dirección', cliente.direccion.trim()],
  ]
  doc.setFontSize(9.5)
  for (const [etiqueta, valor] of filasCliente) {
    doc.setTextColor(...GRIS)
    doc.setFont('helvetica', 'normal')
    doc.text(etiqueta, MARGEN, y)
    doc.setTextColor(...NEGRO)
    const lineasTexto = doc.splitTextToSize(seguro(valor || '-'), DERECHA - (MARGEN + 30))
    doc.text(lineasTexto, MARGEN + 30, y)
    y += 5 * lineasTexto.length
  }

  // Tabla de productos
  let finalTabla = y
  autoTable(doc, {
    startY: y + 3,
    margin: { left: MARGEN, right: MARGEN },
    head: [['Cant.', 'Descripción', 'P. unit.', 'Total']],
    body: lineas.map((l) => [
      formatearCantidad(l.item.cantidad),
      seguro(`${l.item.producto.nombre} (${l.item.producto.unidad})`),
      formatearDolares(l.precioUnitarioCentavos),
      formatearDolares(l.subtotalCentavos),
    ]),
    theme: 'plain',
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 2.2, textColor: NEGRO, lineColor: [229, 231, 235] },
    headStyles: { fillColor: color, textColor: [255, 255, 255], fontStyle: 'bold' },
    bodyStyles: { lineWidth: { bottom: 0.2 } },
    columnStyles: {
      0: { halign: 'right', cellWidth: 16 },
      2: { halign: 'right', cellWidth: 28 },
      3: { halign: 'right', cellWidth: 28 },
    },
    didParseCell: (data) => {
      if (data.section === 'head' && data.column.index !== 1) data.cell.styles.halign = 'right'
    },
    didDrawPage: (data) => {
      finalTabla = data.cursor?.y ?? finalTabla
    },
  })

  // Totales
  y = finalTabla + 8
  if (y > 260) {
    doc.addPage()
    y = 20
  }
  const xEtiqueta = DERECHA - 60
  const porcentaje = porcentajeDescuento(totales)
  const filasTotales: [string, string][] = [
    ['Subtotal', formatearDolares(totales.subtotalCentavos)],
    [
      porcentaje > 0 ? `Descuento (${porcentaje.toLocaleString('es-EC')} %)` : 'Descuento',
      `${totales.descuentoCentavos > 0 ? '-' : ''}${formatearDolares(totales.descuentoCentavos)}`,
    ],
    [`IVA ${cotizacion.ivaPorcentaje} %`, formatearDolares(totales.ivaCentavos)],
  ]
  doc.setFontSize(9.5)
  for (const [etiqueta, valor] of filasTotales) {
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...GRIS)
    doc.text(etiqueta, xEtiqueta, y)
    doc.setTextColor(...NEGRO)
    doc.text(valor, DERECHA, y, { align: 'right' })
    y += 5.5
  }
  doc.setDrawColor(...NEGRO)
  doc.setLineWidth(0.5)
  doc.line(xEtiqueta, y - 2, DERECHA, y - 2)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Total', xEtiqueta, y + 4)
  doc.text(formatearDolares(totales.totalCentavos), DERECHA, y + 4, { align: 'right' })
  y += 14

  // Notas / condiciones de la empresa
  if (empresa.notasPorDefecto.length > 0) {
    doc.setFontSize(9)
    doc.setFont('helvetica', 'bold')
    doc.setTextColor(...NEGRO)
    doc.text('Condiciones', MARGEN, y)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...GRIS)
    for (const nota of empresa.notasPorDefecto) {
      const lineasNota = doc.splitTextToSize(`- ${seguro(nota)}`, DERECHA - MARGEN)
      y += 4.5
      doc.text(lineasNota, MARGEN, y)
      y += 4.5 * (lineasNota.length - 1)
    }
  }

  // Pie de página
  const paginas = doc.getNumberOfPages()
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i)
    doc.setFontSize(7.5)
    doc.setFont('helvetica', 'normal')
    doc.setTextColor(...GRIS)
    doc.text(`${empresa.nombreComercial} - Cotización ${cotizacion.numero}`, MARGEN, 290)
    doc.text(`Página ${i} de ${paginas}`, DERECHA, 290, { align: 'right' })
  }

  return doc
}
