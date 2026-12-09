import { describe, expect, it } from 'vitest'
import { compararArticulo, describirCambios, hayCambios, type ArticuloActual } from './comparar.ts'
import type { ArticuloDeArchivo } from './leer-articulo.ts'

const archivo: ArticuloDeArchivo = {
  codigo: 'PAN-900',
  titulo: 'La pantalla parpadea',
  categoria: 'pantalla-en-negro',
  nivel: 'cliente',
  datosAPedir: ['codigo_pantalla', 'ciudad'],
  problema: 'La imagen parpadea.',
  cuandoAplica: null,
  respuestaCorta: 'Suele ser el cable de video.',
  frases: ['la pantalla parpadea', 'la imagen se va y vuelve'],
  pasos: [
    { orden: 1, instruccion: 'Apaga y enciende la pantalla.', verificacion: '¿Ya dejó de parpadear?' },
    { orden: 2, instruccion: 'Revisa el cable de video.', verificacion: null },
  ],
}

function enBase(cambios: Partial<ArticuloActual> = {}): ArticuloActual {
  return {
    id: 'a1',
    estado: 'publicado',
    categoria: archivo.categoria,
    titulo: archivo.titulo,
    problema: archivo.problema,
    cuandoAplica: archivo.cuandoAplica,
    respuestaCorta: archivo.respuestaCorta,
    nivel: archivo.nivel,
    datosAPedir: [...archivo.datosAPedir],
    frases: archivo.frases.map((frase, i) => ({ id: `f${i + 1}`, frase, origen: 'manual' })),
    pasos: archivo.pasos.map((paso) => ({ ...paso })),
    ...cambios,
  }
}

describe('compararArticulo', () => {
  it('no encuentra cambios si el archivo y la base dicen lo mismo', () => {
    const cambios = compararArticulo(archivo, enBase())
    expect(hayCambios(cambios)).toBe(false)
    expect(describirCambios(cambios)).toEqual([])
  })

  it('trata igual una frase con o sin tildes y mayúsculas', () => {
    const actual = enBase({
      frases: [
        { id: 'f1', frase: 'La Pantalla Parpadéa', origen: 'manual' },
        { id: 'f2', frase: 'la imagen se va y vuelve', origen: 'manual' },
      ],
    })
    expect(hayCambios(compararArticulo(archivo, actual))).toBe(false)
  })

  it('detecta los campos que cambian', () => {
    const actual = enBase({ titulo: 'Otro título', categoria: 'otra', datosAPedir: ['ciudad'], cuandoAplica: 'Siempre' })
    expect(compararArticulo(archivo, actual).campos).toEqual([
      'categoria_id',
      'titulo',
      'cuando_aplica',
      'datos_a_pedir',
    ])
  })

  it('agrega las frases nuevas y quita solo las manuales que ya no están', () => {
    const actual = enBase({
      frases: [
        { id: 'f1', frase: 'la pantalla parpadea', origen: 'manual' },
        { id: 'f2', frase: 'la pantalla titila', origen: 'manual' },
        { id: 'f3', frase: 'la tele hace luces', origen: 'conversacion' },
      ],
    })
    const cambios = compararArticulo(archivo, actual)
    expect(cambios.frasesNuevas).toEqual(['la imagen se va y vuelve'])
    expect(cambios.frasesSobrantes).toEqual([{ id: 'f2', frase: 'la pantalla titila' }])
  })

  it('guarda los pasos nuevos o distintos y quita los que sobran', () => {
    const actual = enBase({
      pasos: [
        { orden: 1, instruccion: 'Apaga y enciende la pantalla.', verificacion: '¿Ya dejó de parpadear?' },
        { orden: 2, instruccion: 'Revisa el cable de video.', verificacion: '¿Funcionó?' },
        { orden: 3, instruccion: 'Paso que ya no va.', verificacion: null },
      ],
    })
    const cambios = compararArticulo(archivo, actual)
    expect(cambios.pasosAGuardar.map((p) => p.orden)).toEqual([2])
    expect(cambios.pasosSobrantes).toEqual([3])
    expect(describirCambios(cambios)).toEqual(['paso 2: nuevo o con otro texto', 'se quita el paso 3'])
  })
})
