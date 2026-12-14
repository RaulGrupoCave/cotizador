import { describe, expect, it } from 'vitest'
import { formatearFecha } from './formato'
import { resolverFechas } from './fechas'

// 23:30 del 14/12/2026 en Ecuador (en UTC ya es el 15).
const AHORA = new Date('2026-12-15T04:30:00Z')

describe('resolverFechas', () => {
  it('por defecto: hoy en Ecuador y los días de validez de la empresa', () => {
    const f = resolverFechas({}, AHORA, 30)
    expect(f.textos).toEqual({ emision: '2026-12-14', validaHasta: '2027-01-13' })
    expect([formatearFecha(f.emision), formatearFecha(f.validaHasta)]).toEqual(['14/12/2026', '13/01/2027'])
    expect(f.errores).toEqual({})
  })

  it('la validez sigue a la emisión hasta que se cambia a mano', () => {
    expect(resolverFechas({ emision: '2026-12-20' }, AHORA, 30).textos.validaHasta).toBe('2027-01-19')
    const f = resolverFechas({ emision: '2026-12-20', validaHasta: '2026-12-24' }, AHORA, 30)
    expect(formatearFecha(f.validaHasta)).toBe('24/12/2026')
    expect(f.errores).toEqual({})
  })

  it('marca fechas vacías, imposibles o una validez anterior a la emisión', () => {
    expect(Object.keys(resolverFechas({ emision: '', validaHasta: '' }, AHORA, 30).errores)).toEqual(['emision', 'validaHasta'])
    expect(resolverFechas({ emision: '275760-01-01' }, AHORA, 30).errores.emision).toBeDefined()
    expect(resolverFechas({ emision: '2026-02-31' }, AHORA, 30).errores.emision).toBeDefined()
    expect(resolverFechas({ validaHasta: '2026-12-13' }, AHORA, 30).errores.validaHasta).toContain('antes')
    expect(resolverFechas({ validaHasta: '2026-12-14' }, AHORA, 30).errores).toEqual({})
  })
})
