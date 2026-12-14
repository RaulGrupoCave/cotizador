import { jsPDF } from 'jspdf'
import { autoTable } from 'jspdf-autotable'
import { porcentajeDescuento } from '../domain/calculos'
import { formatearDolares } from '../domain/dinero'
import { aTextoArchivo, formatearCantidad } from '../domain/formato'
import {
  datosCotizacion,
  descripcionProducto,
  lineasAsesor,
  lineasCliente,
  lineasEmpresa,
  textoEmpresaPie,
  textoGenerada,
} from '../domain/hoja'
import type { CotizacionLista, Empresa } from '../domain/tipos'

// Plantilla única del PDF (A4, en mm), parametrizada por empresa. La usan la app web y el bot.
// Mismo diseño que la previsualización (HojaCotizacion.tsx): si cambias uno, cambia el otro.
// Este módulo se carga bajo demanda (import dinámico) para no pesar en la carga inicial de la app.

type RGB = [number, number, number]

const MARGEN = 15
const ANCHO = 210
const ALTO = 297
const DERECHA = ANCHO - MARGEN
const NEGRO: RGB = [17, 24, 39]
const TEXTO: RGB = [55, 65, 81]
const GRIS: RGB = [107, 114, 128]
const BORDE: RGB = [229, 231, 235]
const FONDO_SUAVE: RGB = [246, 247, 249]
const BLANCO: RGB = [255, 255, 255]
/** Alto de la franja gris del pie de cada página. */
const ALTO_FRANJA = 17

function hexARgb(hex: string): RGB {
  const limpio = hex.replace('#', '')
  const valor = parseInt(limpio.length === 3 ? limpio.replace(/./g, '$&$&') : limpio, 16)
  return [(valor >> 16) & 255, (valor >> 8) & 255, valor & 255]
}

/** Las fuentes estándar del PDF no tienen algunos símbolos Unicode: se reemplazan por equivalentes. */
function seguro(texto: string): string {
  return texto
    .replace(/[\u2212\u2013\u2014]/g, '-') // signo menos, guiones largos
    .replace(/[\u00a0\u202f]/g, ' ') // espacios que no se cortan (los usa Intl)
    .replace(/[\u2022]/g, '-')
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
  const { empresa, cliente, lineas, totales, ejecutivo } = cotizacion
  const color = hexARgb(empresa.color)
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  doc.setProperties({ title: `Cotización ${cotizacion.numero}`, author: empresa.razonSocial || empresa.nombreComercial })

  const texto = (valor: string | string[], x: number, y: number, opciones?: Parameters<jsPDF['text']>[3]) =>
    doc.text(Array.isArray(valor) ? valor.map(seguro) : seguro(valor), x, y, opciones)
  const fuente = (tamano: number, estilo: 'normal' | 'bold', rgb: RGB) => {
    doc.setFontSize(tamano)
    doc.setFont('helvetica', estilo)
    doc.setTextColor(...rgb)
  }
  /** Etiqueta pequeña en mayúsculas y espaciada ("CLIENTE", "FECHA DE EMISIÓN"). */
  const etiqueta = (valor: string, x: number, y: number, opciones?: Parameters<jsPDF['text']>[3]) => {
    fuente(7, 'bold', GRIS)
    texto(valor.toUpperCase(), x, y, { charSpace: 0.35, ...opciones })
  }

  // 1. Logo (o iniciales si aún no hay logo) a la izquierda y datos de la empresa a la derecha, a la misma altura
  const yEncabezado = 14
  const logo = empresa.logo ? await cargarLogo(empresa.logo) : null
  let anchoLogo = 18
  let altoLogo = 18
  if (logo) {
    const { width, height } = doc.getImageProperties(logo.data)
    anchoLogo = 62
    altoLogo = (anchoLogo * height) / width
    if (altoLogo > 20) {
      altoLogo = 20
      anchoLogo = (altoLogo * width) / height
    }
  }

  // Datos de la empresa alineados a la derecha; las líneas largas se parten en el espacio libre junto al logo.
  const anchoDatosEmpresa = DERECHA - (MARGEN + anchoLogo + 10)
  fuente(11, 'bold', NEGRO)
  const lineasRazonSocial: string[] = doc.splitTextToSize(seguro(empresa.razonSocial || empresa.nombreComercial), anchoDatosEmpresa)
  fuente(8.5, 'normal', TEXTO)
  const lineasDatos: string[] = lineasEmpresa(empresa, ejecutivo).flatMap((dato) => doc.splitTextToSize(seguro(dato), anchoDatosEmpresa))
  const altoDatosEmpresa = lineasRazonSocial.length * 5 + 0.8 + lineasDatos.length * 4.3
  const altoEncabezado = Math.max(altoLogo, altoDatosEmpresa)

  // El logo queda centrado verticalmente con el bloque de datos.
  const yLogo = yEncabezado + (altoEncabezado - altoLogo) / 2
  if (logo) {
    doc.addImage(logo.data, logo.formato, MARGEN, yLogo, anchoLogo, altoLogo)
  } else {
    doc.setDrawColor(...color)
    doc.setLineWidth(0.6)
    doc.roundedRect(MARGEN, yLogo, 18, 18, 3, 3, 'S')
    fuente(14, 'bold', color)
    texto(iniciales(empresa), MARGEN + 9, yLogo + 11, { align: 'center' })
  }

  let y = yEncabezado + (altoEncabezado - altoDatosEmpresa) / 2 + 3.6
  fuente(11, 'bold', NEGRO)
  for (const linea of lineasRazonSocial) {
    texto(linea, DERECHA, y, { align: 'right' })
    y += 5
  }
  y += 0.8
  fuente(8.5, 'normal', TEXTO)
  for (const linea of lineasDatos) {
    texto(linea, DERECHA, y, { align: 'right' })
    y += 4.3
  }

  // 2. Franja "COTIZACIÓN" con el número
  y = yEncabezado + altoEncabezado + 6
  const altoFranja = 16
  doc.setFillColor(...FONDO_SUAVE)
  doc.rect(0, y, ANCHO, altoFranja, 'F')
  doc.setFillColor(...color)
  doc.rect(0, y, ANCHO, 0.9, 'F')
  doc.rect(0, y + altoFranja - 0.9, ANCHO, 0.9, 'F')
  fuente(17, 'bold', NEGRO)
  texto('COTIZACIÓN', MARGEN, y + altoFranja / 2 + 2.3)
  if (cotizacion.numero) {
    fuente(10.5, 'bold', BLANCO)
    const anchoNumero = doc.getTextWidth(seguro(cotizacion.numero)) + 12
    doc.setFillColor(...color)
    doc.roundedRect(DERECHA - anchoNumero, y + altoFranja / 2 - 4, anchoNumero, 8, 4, 4, 'F')
    texto(cotizacion.numero, DERECHA - anchoNumero / 2, y + altoFranja / 2 + 1.3, { align: 'center' })
  }
  y += altoFranja + 9

  // 3. Cliente (izquierda) y datos de la cotización (derecha, 2 × 2)
  const yBloque = y
  const anchoCliente = 92
  etiqueta('Cliente', MARGEN, y)
  y += 5.5
  fuente(11, 'bold', NEGRO)
  const nombreCliente = doc.splitTextToSize(seguro(cliente.nombre || '-'), anchoCliente)
  texto(nombreCliente, MARGEN, y)
  y += 5 * nombreCliente.length
  fuente(9.5, 'normal', TEXTO)
  for (const dato of lineasCliente(cliente)) {
    const partes = doc.splitTextToSize(seguro(dato), anchoCliente)
    texto(partes, MARGEN, y)
    y += 4.6 * partes.length
  }
  const finCliente = y

  const xDatos = MARGEN + anchoCliente + 10
  const anchoDato = (DERECHA - xDatos - 6) / 2
  const altoLineaDato = 10 * 1.15 * (25.4 / 72)
  let yDatos = yBloque
  let finDatos = yBloque
  datosCotizacion(cotizacion).forEach(([nombre, valor], i) => {
    const x = i % 2 === 0 ? xDatos : xDatos + anchoDato + 6
    if (i % 2 === 0 && i > 0) yDatos = finDatos + 7
    etiqueta(nombre, x, yDatos)
    fuente(10, 'normal', NEGRO)
    // Un valor largo ("30% anticipo, 70% contra entrega") ocupa varias líneas y baja lo que sigue.
    const partes: string[] = doc.splitTextToSize(seguro(valor), anchoDato)
    texto(partes, x, yDatos + 5.5)
    finDatos = Math.max(finDatos, yDatos + 6 + altoLineaDato * (partes.length - 1))
  })
  y = Math.max(finCliente, finDatos) + 7

  // 4. Tabla de productos. La descripción de cada producto va debajo de su nombre, más pequeña y en gris:
  // autoTable dibuja el nombre y aquí se reserva el alto para dibujar la descripción después (didDrawCell).
  const RELLENO_CELDA = { top: 3.2, bottom: 3.2, left: 2.5, right: 2.5 }
  const ANCHOS_FIJOS = 10 + 17 + 27 + 16 + 28
  const anchoTextoDescripcion = DERECHA - MARGEN - ANCHOS_FIJOS - RELLENO_CELDA.left - RELLENO_CELDA.right
  const MM_POR_PUNTO = 25.4 / 72
  const ALTO_LINEA_NOMBRE = 9 * 1.15 * MM_POR_PUNTO
  const TAMANO_DESCRIPCION = 7.8
  const ALTO_LINEA_DESCRIPCION = TAMANO_DESCRIPCION * 1.2 * MM_POR_PUNTO
  doc.setFont('helvetica', 'normal')
  const filasProducto = lineas.map((l) => {
    const nombre = seguro(descripcionProducto(l.item.producto.nombre, l.item.producto.unidad))
    doc.setFontSize(9)
    const lineasNombre: string[] = doc.splitTextToSize(nombre, anchoTextoDescripcion)
    doc.setFontSize(TAMANO_DESCRIPCION)
    const descripcion: string[] = l.item.descripcion ? doc.splitTextToSize(seguro(l.item.descripcion), anchoTextoDescripcion) : []
    return { nombre, lineasNombre: lineasNombre.length, descripcion }
  })
  let finTabla = y
  autoTable(doc, {
    startY: y,
    margin: { left: MARGEN, right: MARGEN, bottom: ALTO_FRANJA + 8 },
    head: [['#', 'DESCRIPCIÓN', 'CANT.', 'P. UNIT.', 'DESC.', 'SUBTOTAL']],
    body: lineas.map((l, i) => [
      String(i + 1),
      filasProducto[i].nombre,
      formatearCantidad(l.item.cantidad),
      seguro(formatearDolares(l.precioUnitarioCentavos)),
      '-',
      seguro(formatearDolares(l.subtotalCentavos)),
    ]),
    theme: 'plain',
    rowPageBreak: 'avoid',
    styles: { font: 'helvetica', fontSize: 9, cellPadding: RELLENO_CELDA, textColor: TEXTO, valign: 'top' },
    headStyles: { fillColor: color, textColor: BLANCO, fontStyle: 'bold', fontSize: 7.5 },
    alternateRowStyles: { fillColor: FONDO_SUAVE },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10, textColor: GRIS },
      2: { halign: 'right', cellWidth: 17 },
      3: { halign: 'right', cellWidth: 27 },
      4: { halign: 'center', cellWidth: 16, textColor: GRIS },
      5: { halign: 'right', cellWidth: 28, fontStyle: 'bold', textColor: NEGRO },
    },
    didParseCell: (data) => {
      if (data.section === 'head') data.cell.styles.halign = data.column.index === 1 ? 'left' : data.column.index >= 2 && data.column.index !== 4 ? 'right' : 'center'
      const fila = data.section === 'body' && data.column.index === 1 ? filasProducto[data.row.index] : undefined
      if (fila && fila.descripcion.length > 0) {
        // Alto para el nombre + la descripción debajo (la dibuja didDrawCell).
        data.cell.styles.minCellHeight =
          RELLENO_CELDA.top + fila.lineasNombre * ALTO_LINEA_NOMBRE + 1.2 + fila.descripcion.length * ALTO_LINEA_DESCRIPCION + RELLENO_CELDA.bottom
      }
    },
    didDrawCell: (data) => {
      const fila = data.section === 'body' && data.column.index === 1 ? filasProducto[data.row.index] : undefined
      if (!fila || fila.descripcion.length === 0) return
      fuente(TAMANO_DESCRIPCION, 'normal', GRIS)
      const yDescripcion = data.cell.y + RELLENO_CELDA.top + fila.lineasNombre * ALTO_LINEA_NOMBRE + 1.2 + ALTO_LINEA_DESCRIPCION * 0.75
      doc.text(fila.descripcion, data.cell.x + RELLENO_CELDA.left, yDescripcion, { lineHeightFactor: 1.2 })
    },
    didDrawPage: (data) => {
      finTabla = data.cursor?.y ?? finTabla
    },
  })

  // 5. Totales: recuadro a la derecha con la franja TOTAL USD en el color de la empresa
  const porcentaje = porcentajeDescuento(totales)
  const filas: [string, string][] = [['Subtotal', formatearDolares(totales.subtotalCentavos)]]
  if (totales.descuentoCentavos > 0) {
    filas.push([
      `Descuento (${porcentaje.toLocaleString('es-EC')} %)`,
      `-${formatearDolares(totales.descuentoCentavos)}`,
    ])
  }
  filas.push([`IVA ${cotizacion.ivaPorcentaje}%`, formatearDolares(totales.ivaCentavos)])

  const altoFila = 9
  const altoTotal = 11
  const anchoTotales = 88
  const xTotales = DERECHA - anchoTotales
  y = finTabla + 8
  if (y + filas.length * altoFila + altoTotal > ALTO - ALTO_FRANJA - 8) {
    doc.addPage()
    y = 20
  }
  doc.setDrawColor(...BORDE)
  doc.setLineWidth(0.3)
  doc.roundedRect(xTotales, y, anchoTotales, filas.length * altoFila + altoTotal, 2.5, 2.5, 'S')
  filas.forEach(([nombre, valor], i) => {
    const base = y + i * altoFila
    if (i > 0) doc.line(xTotales, base, DERECHA, base)
    fuente(9.5, 'normal', GRIS)
    texto(nombre, xTotales + 5, base + 6)
    fuente(9.5, 'bold', nombre.startsWith('Descuento') ? [21, 128, 61] : NEGRO)
    texto(valor, DERECHA - 5, base + 6, { align: 'right' })
  })
  const yTotal = y + filas.length * altoFila
  doc.setFillColor(...color)
  doc.roundedRect(xTotales, yTotal, anchoTotales, altoTotal, 2.5, 2.5, 'F')
  doc.rect(xTotales, yTotal, anchoTotales, 3, 'F') // esquinas de arriba rectas
  fuente(12, 'bold', BLANCO)
  texto('TOTAL USD', xTotales + 5, yTotal + 7.3)
  texto(formatearDolares(totales.totalCentavos), DERECHA - 5, yTotal + 7.3, { align: 'right' })
  y = yTotal + altoTotal + 8

  // 6. Observaciones, términos y condiciones del vendedor (si hay) y notas de la empresa
  const limite = ALTO - ALTO_FRANJA - 8
  const bloqueTexto = (titulo: string, contenido: string) => {
    if (!contenido) return
    fuente(9, 'normal', TEXTO)
    const partes: string[] = doc.splitTextToSize(seguro(contenido), DERECHA - MARGEN)
    const alto = 5 + partes.length * 4.5
    // Si no cabe aquí pero sí en una página, pasa entero a la siguiente; si es más largo, se reparte.
    if (y + alto > limite && (alto <= limite - 20 || y + 15 > limite)) {
      doc.addPage()
      y = 20
    }
    etiqueta(titulo, MARGEN, y)
    fuente(9, 'normal', TEXTO)
    y += 5
    for (const linea of partes) {
      if (y > limite) {
        doc.addPage()
        y = 20
      }
      texto(linea, MARGEN, y)
      y += 4.5
    }
    y += 6
  }
  bloqueTexto('Observaciones', cotizacion.observacion)
  bloqueTexto('Términos y condiciones', cotizacion.terminos)
  if (empresa.notasPorDefecto.length > 0) {
    etiqueta('Condiciones', MARGEN, y)
    fuente(8.5, 'normal', TEXTO)
    for (const nota of empresa.notasPorDefecto) {
      const partes = doc.splitTextToSize(`- ${seguro(nota)}`, DERECHA - MARGEN)
      y += 4.5
      texto(partes, MARGEN, y)
      y += 4.5 * (partes.length - 1)
    }
    y += 6
  }

  // 7. Asesor (izquierda) y cliente (derecha)
  const datosAsesor = lineasAsesor(empresa, ejecutivo)
  const altoPie = 16 + datosAsesor.length * 5 + (empresa.web ? 5 : 0) + 6
  if (y + altoPie > ALTO - ALTO_FRANJA - 6) {
    doc.addPage()
    y = 20
  }
  doc.setDrawColor(...BORDE)
  doc.setLineWidth(0.3)
  doc.line(MARGEN, y, DERECHA, y)
  y += 9
  const anchoAsesor = 80
  fuente(11, 'bold', NEGRO)
  texto(ejecutivo.nombre || empresa.razonSocial || empresa.nombreComercial, MARGEN, y)
  const xCliente = DERECHA - 35
  texto(doc.splitTextToSize(seguro(cliente.nombre || '-'), 60)[0], xCliente, y, { align: 'center' })
  etiqueta('Cliente', xCliente, y + 5.5, { align: 'center' })
  doc.line(MARGEN, y + 2.5, MARGEN + 62, y + 2.5)
  y += 8
  fuente(8.5, 'normal', TEXTO)
  for (const dato of datosAsesor) {
    const partes = doc.splitTextToSize(seguro(dato), anchoAsesor)
    texto(partes, MARGEN, y)
    y += 4.3 * partes.length + 0.7
  }
  if (empresa.web) {
    fuente(8.5, 'bold', NEGRO)
    texto(empresa.web, MARGEN, y)
  }

  // 8. Franja gris del pie en cada página
  const paginas = doc.getNumberOfPages()
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i)
    const yFranja = ALTO - ALTO_FRANJA
    doc.setFillColor(...FONDO_SUAVE)
    doc.rect(0, yFranja, ANCHO, ALTO_FRANJA, 'F')
    doc.setDrawColor(...BORDE)
    doc.line(0, yFranja, ANCHO, yFranja)
    fuente(8, 'normal', GRIS)
    texto(textoGenerada(cotizacion), ANCHO / 2, yFranja + 6.5, { align: 'center' })
    texto(textoEmpresaPie(empresa), ANCHO / 2, yFranja + 11.5, { align: 'center' })
    if (paginas > 1) texto(`Página ${i} de ${paginas}`, DERECHA, yFranja + 11.5, { align: 'right' })
  }

  return doc
}
