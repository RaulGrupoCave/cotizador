import { describe, expect, it } from 'vitest'
import { leerProductosDeDisco } from '../disco'
import { filtrarProductos } from './buscar'

const PRODUCTOS_TECHLED = leerProductosDeDisco('techled')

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
