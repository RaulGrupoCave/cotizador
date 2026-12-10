import { describe, expect, it } from 'vitest'
import { obtenerProductos } from '../../config/precios'
import { construirItems, parsearPrecioEspecial } from './entradas'
import { filtrarProductos } from './buscar'

const PRODUCTOS_TECHLED = obtenerProductos('techled')

describe('filtrarProductos', () => {
  it('sin texto devuelve todos', () => {
    expect(filtrarProductos(PRODUCTOS_TECHLED, '  ')).toHaveLength(PRODUCTOS_TECHLED.length)
  })

  it('ignora mayúsculas y tildes, y acepta palabras en cualquier orden', () => {
    expect(filtrarProductos(PRODUCTOS_TECHLED, 'VISITA').map((p) => p.codigo)).toEqual(['GD-013'])
    expect(filtrarProductos(PRODUCTOS_TECHLED, 'hibrido letrero').map((p) => p.codigo)).toEqual(['GD-005'])
    expect(filtrarProductos(PRODUCTOS_TECHLED, 'lg 55 uh7n').map((p) => p.codigo)).toEqual(['GD-015'])
  })

  it('busca también por código', () => {
    expect(filtrarProductos(PRODUCTOS_TECHLED, 'gd-100').map((p) => p.codigo)).toEqual(['GD-100'])
  })

  it('sin coincidencias devuelve vacío', () => {
    expect(filtrarProductos(PRODUCTOS_TECHLED, 'xyz')).toEqual([])
  })
})

describe('construirItems', () => {
  it('respeta el orden en que se agregaron los productos y reporta cantidades inválidas', () => {
    const { items, errores } = construirItems(PRODUCTOS_TECHLED, {
      'GD-013': { cantidad: '1' },
      'GD-001': { cantidad: '2' },
      'GD-003': { cantidad: '' },
    })
    expect(items.map((i) => i.producto.codigo)).toEqual(['GD-013', 'GD-001'])
    expect(errores['GD-003']?.cantidad).toBe('Ingresa la cantidad')
  })
})

describe('parsearPrecioEspecial', () => {
  it('vacío = sin precio especial', () => {
    expect(parsearPrecioEspecial('', 10000)).toEqual({})
  })

  it('acepta valores hasta el precio normal', () => {
    expect(parsearPrecioEspecial('85', 10000)).toEqual({ centavos: 8500 })
    expect(parsearPrecioEspecial('100,00', 10000)).toEqual({ centavos: 10000 })
  })

  it('rechaza valores inválidos, cero o mayores al normal', () => {
    expect(parsearPrecioEspecial('abc', 10000).error).toBeDefined()
    expect(parsearPrecioEspecial('0', 10000).error).toBeDefined()
    expect(parsearPrecioEspecial('101', 10000).error).toBe('No puede ser mayor al precio normal')
  })
})
