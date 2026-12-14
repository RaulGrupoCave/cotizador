import { describe, expect, it } from 'vitest'
import type { CotizacionGuardada, ResumenCotizacion } from '@cotizador/nucleo/domain/historial'
import { filtrarCotizaciones, SIN_FILTROS, unirConPendientes } from './lista'

const resumen = (id: string, cambios: Partial<ResumenCotizacion> = {}): ResumenCotizacion => ({
  id,
  origen: 'web',
  numero: 'DP-000001',
  fecha: '2026-12-14T10:00:00.000Z',
  empresaId: 'duoprint',
  cliente: 'Construcción Andina',
  identificacion: '1710034065001',
  vendedor: 'María Asesora',
  totalCentavos: 100,
  ...cambios,
})

describe('lista del historial', () => {
  const bot = resumen('DC-W-000001', { origen: 'bot', numero: 'DC-W-000001', empresaId: 'duocell', cliente: null, identificacion: null, vendedor: null })
  const lista = [resumen('a'), bot]
  const ids = (filtros: object) => filtrarCotizaciones(lista, { ...SIN_FILTROS, ...filtros }).map((c) => c.id)

  it('busca por cliente, identificación, número y vendedor, sin tildes', () => {
    expect(ids({ texto: 'construccion maria' })).toEqual(['a'])
    expect(ids({ texto: '171003' })).toEqual(['a'])
    expect(ids({ texto: 'dc-w' })).toEqual(['DC-W-000001'])
    expect(ids({ texto: 'null' })).toEqual([])
  })

  it('filtra por empresa y por origen', () => {
    expect(ids({})).toHaveLength(2)
    expect(ids({ origen: 'bot' })).toEqual(['DC-W-000001'])
    expect(ids({ empresaId: 'duoprint' })).toEqual(['a'])
    expect(ids({ empresaId: 'duoprint', origen: 'bot' })).toEqual([])
  })

  it('une lo pendiente de este dispositivo sin repetir y en orden', () => {
    const pendiente = {
      ...resumen('a', { fecha: '2026-12-14T12:00:00.000Z', totalCentavos: 500 }),
      cliente: { nombre: 'Corregido', identificacion: '1', direccion: '', correo: null },
      vendedor: null,
    } as unknown as CotizacionGuardada
    const unida = unirConPendientes([resumen('b', { fecha: '2026-12-14T13:00:00.000Z' }), resumen('a')], [pendiente])
    expect(unida.map((c) => [c.id, c.cliente])).toEqual([
      ['b', 'Construcción Andina'],
      ['a', 'Corregido'],
    ])
  })
})
