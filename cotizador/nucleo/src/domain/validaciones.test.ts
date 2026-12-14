import { describe, expect, it } from 'vitest'
import { esCedulaValida, esCorreoValido, esRucValido, validarCliente, validarDatosCotizacion, validarIdentificacion } from './validaciones'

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

describe('correo', () => {
  it('acepta correos normales y rechaza los incompletos', () => {
    expect(esCorreoValido('ventas@empresa.com.ec')).toBe(true)
    expect(esCorreoValido('ventas@empresa')).toBe(false)
    expect(esCorreoValido('ventas empresa@x.com')).toBe(false)
  })

  it('el correo del cliente es opcional, pero si se escribe debe ser válido', () => {
    const base = { nombre: 'Ana', direccion: 'Quito', identificacion: '1710034065' }
    expect(validarCliente({ ...base, correo: '' })).toEqual({})
    expect(validarCliente({ ...base, correo: 'ana@' })).toEqual({ correo: 'Correo no válido' })
  })

  it('el teléfono del cliente es opcional, pero si se escribe debe ser válido', () => {
    const base = { nombre: 'Ana', direccion: 'Quito', identificacion: '1710034065' }
    for (const telefono of ['', '04 601-8410', '+593 99 123 4567', '(02) 2345678']) {
      expect(validarCliente({ ...base, telefono })).toEqual({})
    }
    for (const telefono of ['123', 'no tiene', '099123456789012345']) {
      expect(validarCliente({ ...base, telefono })).toEqual({ telefono: 'Teléfono no válido' })
    }
  })

  it('el asesor necesita nombre y correo; la forma de pago no puede quedar vacía', () => {
    expect(validarDatosCotizacion({ nombre: '', correo: '', telefono: '' }, ' ')).toEqual({
      nombre: 'Ingresa tu nombre',
      correo: 'Ingresa tu correo',
      formaPago: 'Ingresa la forma de pago',
    })
    expect(validarDatosCotizacion({ nombre: 'Asesor Prueba', correo: 'asesor@prueba.ec', telefono: '' }, 'Contado')).toEqual({})
  })
})
