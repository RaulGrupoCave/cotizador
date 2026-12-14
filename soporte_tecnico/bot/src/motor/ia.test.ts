import { describe, expect, it } from 'vitest'
import type { ArticuloCompleto } from '../conversacion/tipos.ts'
import { acuseSeguro, armarLectura, sinDatosPersonales } from './ia.ts'

const paso = (orden: number) => ({ orden, instruccion: `Paso ${orden}`, verificacion: null })
const articulo = (codigo: string, pasos: number): ArticuloCompleto => ({
  id: `id-${codigo}`,
  codigo,
  titulo: codigo,
  categoriaId: 'c',
  ambito: 'pantalla',
  respuestaCorta: null,
  nivel: 'cliente',
  datosAPedir: [],
  pasos: Array.from({ length: pasos }, (_, i) => paso(i + 1)),
  problema: '',
  cuandoAplica: null,
})
const ARTICULOS = [articulo('EJ-1', 3), articulo('EJ-2', 1)]
const base = { intencion: 'sigue_igual' as const, articulos: [], pasos_hechos: [], molesto: false, acuse: '' }

describe('armarLectura', () => {
  it('descarta artículos y pasos que no existen', () => {
    const lectura = armarLectura({ ...base, articulos: ['EJ-1', 'INVENTADO', 'EJ-1'], pasos_hechos: [1, 3, 3, 9] }, ARTICULOS)
    expect(lectura).toMatchObject({ articuloIds: ['id-EJ-1'], pasosHechos: [1, 3] })
  })
  it('sin artículo en la respuesta, los pasos son del que está en curso', () => {
    expect(armarLectura({ ...base, pasos_hechos: [1, 2] }, ARTICULOS, 'EJ-2').pasosHechos).toEqual([1])
    expect(armarLectura({ ...base, pasos_hechos: [1, 2] }, ARTICULOS).pasosHechos).toEqual([])
  })
})

describe('acuseSeguro', () => {
  it('acepta una frase corta y le pone el punto', () => {
    expect(acuseSeguro(' Gracias por revisar\n todo ')).toBe('Gracias por revisar todo.')
  })
  it('no usa frases con preguntas, enlaces o muy largas', () => {
    expect(acuseSeguro('¿Ya revisaste el cable?')).toBe('')
    expect(acuseSeguro('Mira https://ejemplo.com')).toBe('')
    expect(acuseSeguro('a'.repeat(200))).toBe('')
  })
})

describe('sinDatosPersonales', () => {
  it('quita teléfonos, cédulas y correos, pero no códigos ni medidas', () => {
    expect(sinDatosPersonales('soy +593 99 123 4567, ana@ejemplo.com')).toBe('soy [número], [correo]')
    expect(sinDatosPersonales('pantalla PAN-123 de 1920x1080')).toBe('pantalla PAN-123 de 1920x1080')
  })
})
