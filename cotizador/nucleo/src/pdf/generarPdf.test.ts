import { describe, expect, it } from 'vitest'
import { buscarEmpresa } from '../config/empresas'
import { calcularCotizacion } from '../domain/calculos'
import type { CotizacionLista } from '../domain/tipos'
import { leerProductosDeDisco } from '../disco'
import { generarPdfCotizacion, nombreArchivoPdf } from './generarPdf'

const empresa = buscarEmpresa('duoprint')!
const PRODUCTOS_DUOPRINT = leerProductosDeDisco('duoprint')
const { lineas, totales } = calcularCotizacion(
  [
    { producto: PRODUCTOS_DUOPRINT[2], cantidad: 2.5 },
    { producto: PRODUCTOS_DUOPRINT[4], cantidad: 1, descripcion: 'Lona de 3 x 2 metros, full color' },
  ],
  15,
  8000,
)

const cotizacion: CotizacionLista = {
  numero: 'DP-000007',
  fecha: new Date(2026, 11, 7),
  fechaEmision: new Date('2026-12-05T12:00:00-05:00'),
  empresa,
  cliente: { nombre: 'Comercial Ándina S.A.', identificacion: '1710034065001', direccion: 'Av. Amazonas N24-55, Quito' },
  lineas,
  totales,
  ivaPorcentaje: 15,
  ejecutivo: { nombre: 'Asesor Prueba', correo: 'asesor@prueba.ec', telefono: '' },
  formaPago: 'Contado',
  observacion: 'Entrega en 5 días hábiles.\nIncluye instalación en Quito.',
  terminos: 'Precios sujetos a cambio.',
  validaHasta: new Date(2027, 0, 6),
}

describe('nombreArchivoPdf', () => {
  it('sin espacios, tildes ni símbolos', () => {
    expect(nombreArchivoPdf(cotizacion)).toBe('Cotizacion-DuoPrint-DP-000007-Comercial-Andina-S-A.pdf')
  })
})

describe('generarPdfCotizacion', () => {
  it('genera un PDF válido', async () => {
    const blob = await generarPdfCotizacion(cotizacion)
    const bytes = new Uint8Array(await blob.arrayBuffer())
    expect(blob.type).toBe('application/pdf')
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe('%PDF-')
    expect(bytes.length).toBeGreaterThan(2000)
  })

  const textoPdf = async (c: CotizacionLista) => new TextDecoder('latin1').decode(new Uint8Array(await (await generarPdfCotizacion(c)).arrayBuffer()))

  it('incluye la observación solo si hay', async () => {
    const texto = await textoPdf(cotizacion)
    expect(texto).toContain('Entrega en 5 d')
    expect(texto).toContain('OBSERVACI')
    expect(await textoPdf({ ...cotizacion, observacion: '' })).not.toContain('Entrega en 5 d')
  })

  it('incluye los términos y el teléfono del cliente solo si hay', async () => {
    const texto = await textoPdf({ ...cotizacion, cliente: { ...cotizacion.cliente, telefono: '099 123 4567' } })
    expect(texto).toContain('Precios sujetos a cambio.')
    expect(texto).toContain('Tel: 099 123 4567')
    const sin = await textoPdf({ ...cotizacion, terminos: '' })
    expect(sin).not.toContain('RMINOS Y CONDICIONES')
    expect(sin).not.toContain('Tel: 099 123 4567')
  })

  it('reparte en varias páginas unos términos con muchas líneas', async () => {
    const terminos = Array.from({ length: 150 }, (_, i) => `Linea ${i + 1}`).join('\n')
    const texto = await textoPdf({ ...cotizacion, terminos })
    expect(texto).toContain('(Linea 150) Tj')
    expect(texto.match(/\/Type \/Page\b/g)!.length).toBeGreaterThan(3)
  })

  it('muestra completa una forma de pago larga, en varias líneas', async () => {
    const texto = await textoPdf({ ...cotizacion, formaPago: '30% anticipo, 70% contra entrega' })
    expect(texto).toContain('30% anticipo')
    expect(texto).toMatch(/entrega\) Tj/)
  })

  it('pone la descripción de cada producto debajo de su nombre', async () => {
    expect(await textoPdf(cotizacion)).toContain('Lona de 3 x 2 metros, full color')
  })
})

describe('textos de la hoja (previsualización y PDF)', () => {
  it('encabezado con el correo del asesor y pie con fecha y hora de Ecuador', async () => {
    const { lineasEmpresa, lineasAsesor, textoGenerada, datosCotizacion } = await import('../domain/hoja')
    expect(lineasEmpresa(empresa, cotizacion.ejecutivo)).toEqual([
      'RUC: 0992670835001',
      empresa.direccion,
      'Tel: 04 6018410',
      'asesor@prueba.ec',
    ])
    // Sin teléfono del asesor se usa el de la empresa.
    expect(lineasAsesor(empresa, cotizacion.ejecutivo)).toEqual(['asesor@prueba.ec', '04 6018410', empresa.direccion])
    expect(textoGenerada({ numero: 'DP-000007', fecha: new Date('2026-12-10T16:45:00Z') })).toBe(
      'Cotización N° DP-000007 - Generada el 10/12/2026 a las 11:45',
    )
    expect(datosCotizacion(cotizacion)).toContainEqual(['Fecha de emisión', '05/12/2026'])
    expect(datosCotizacion(cotizacion)).toContainEqual(['Ejecutivo', 'Asesor Prueba'])
  })
})
