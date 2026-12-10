import { describe, expect, it } from 'vitest'
import { buscarEmpresa } from '../../config/empresas'
import { obtenerProductos } from '../../config/precios'
import { calcularCotizacion } from '../../domain/calculos'
import type { CotizacionLista } from '../../domain/tipos'
import { formatearNumero } from '../../storage/numeracion'
import { generarPdfCotizacion, nombreArchivoPdf } from './generarPdf'

const empresa = buscarEmpresa('duoprint')!
const PRODUCTOS_DUOPRINT = obtenerProductos('duoprint')
const { lineas, totales } = calcularCotizacion(
  [
    { producto: PRODUCTOS_DUOPRINT[2], cantidad: 2.5 },
    { producto: PRODUCTOS_DUOPRINT[4], cantidad: 1 },
  ],
  15,
  8000,
)

const cotizacion: CotizacionLista = {
  numero: formatearNumero(empresa, 7),
  fecha: new Date(2026, 11, 7),
  empresa,
  cliente: { nombre: 'Comercial Ándina S.A.', identificacion: '1710034065001', direccion: 'Av. Amazonas N24-55, Quito' },
  lineas,
  totales,
  ivaPorcentaje: 15,
}

describe('numeración', () => {
  it('usa el prefijo de la empresa y 6 dígitos', () => {
    expect(formatearNumero(empresa, 7)).toBe('DP-000007')
  })
})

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
})
