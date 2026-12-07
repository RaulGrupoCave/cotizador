import { describe, expect, it } from 'vitest'
import { esCedulaValida, esRucValido, validarCliente, validarIdentificacion } from './validaciones'

describe('esCedulaValida', () => {
  it('acepta cédulas con dígito verificador correcto', () => {
    expect(esCedulaValida('1710034065')).toBe(true)
    expect(esCedulaValida('0102030400')).toBe(true)
    expect(esCedulaValida('0923456784')).toBe(true)
  })

  it('rechaza dígito verificador incorrecto, provincia inválida o longitud distinta', () => {
    expect(esCedulaValida('1710034066')).toBe(false)
    expect(esCedulaValida('2510034065')).toBe(false)
    expect(esCedulaValida('171003406')).toBe(false)
    expect(esCedulaValida('17100340a5')).toBe(false)
  })
})

describe('esRucValido', () => {
  it('persona natural: cédula válida + 001', () => {
    expect(esRucValido('1710034065001')).toBe(true)
    expect(esRucValido('1710034066001')).toBe(false)
    expect(esRucValido('1710034065000')).toBe(false)
  })

  it('sociedad privada y pública', () => {
    expect(esRucValido('1790012345001')).toBe(true)
    expect(esRucValido('1760001234001')).toBe(true)
    expect(esRucValido('1760001230000')).toBe(false)
  })

  it('consumidor final', () => {
    expect(esRucValido('9999999999999')).toBe(true)
  })
})

describe('validarIdentificacion', () => {
  it('devuelve mensajes claros', () => {
    expect(validarIdentificacion('')).toBe('Ingresa el RUC o la cédula')
    expect(validarIdentificacion('12345')).toMatch(/10 dígitos/)
    expect(validarIdentificacion('1710034065')).toBeNull()
    expect(validarIdentificacion('1710034065001')).toBeNull()
  })
})

describe('validarCliente', () => {
  it('pide nombre, dirección e identificación', () => {
    const errores = validarCliente({ nombre: ' ', direccion: '', identificacion: '' })
    expect(Object.keys(errores).sort()).toEqual(['direccion', 'identificacion', 'nombre'])
    expect(validarCliente({ nombre: 'Ana', direccion: 'Quito', identificacion: '1710034065' })).toEqual({})
  })
})
