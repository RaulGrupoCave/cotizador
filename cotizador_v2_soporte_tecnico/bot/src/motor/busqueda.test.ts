import { describe, expect, it } from 'vitest'
import { elegirPorPuntaje } from './busqueda.ts'

const c = (codigo: string, puntaje: number) => ({ articuloId: codigo, codigo, titulo: codigo, puntaje })

describe('elegirPorPuntaje', () => {
  it('sin candidatos sobre el mínimo, no hay artículo', () => {
    // "cuánto cuesta una pantalla nueva" sacó 0.50 en las pruebas (MEMORY.md)
    expect(elegirPorPuntaje([c('PAN-002', 0.5)])).toEqual({ tipo: 'ninguno' })
    expect(elegirPorPuntaje([])).toEqual({ tipo: 'ninguno' })
  })
  it('elige el mejor si el segundo queda lejos', () => {
    expect(elegirPorPuntaje([c('PAN-003', 1), c('PAN-001', 0.85)])).toEqual({ tipo: 'articulo', articuloId: 'PAN-003' })
  })
  it('pregunta si el segundo queda cerca', () => {
    const eleccion = elegirPorPuntaje([c('PAN-003', 0.69), c('PAN-001', 0.68), c('PAN-002', 0.3)])
    expect(eleccion).toEqual({ tipo: 'aclarar', opciones: [c('PAN-003', 0.69), c('PAN-001', 0.68)] })
  })
})
