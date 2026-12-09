import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { leerArticulo, normalizar } from './leer-articulo.ts'

const COMPLETO = `# PAN-900 — La pantalla parpadea

- Categoría: pantalla-en-negro
- Nivel: cliente
- Datos a pedir: codigo_pantalla, Ciudad

<!-- nota para quien revisa: el bot no lee esto -->

## Problema

La imagen de la pantalla
parpadea.

## Cuándo aplica

Cuando hay imagen pero no es estable.

## Respuesta corta

Suele ser el cable de video.

## Frases

- la pantalla parpadea
- la imagen se va y vuelve

## Pasos

1. Apaga la pantalla y vuelve a encenderla.
   Pregunta: ¿Ya dejó de parpadear?
2. Revisa que el cable de video
   esté bien conectado.
   Pregunta: ¿Ya dejó
   de parpadear?
`

function errores(contenido: string): string[] {
  const lectura = leerArticulo(contenido)
  return lectura.ok ? [] : lectura.errores
}

describe('leerArticulo', () => {
  it('lee un artículo completo', () => {
    const lectura = leerArticulo(COMPLETO)
    expect(lectura).toEqual({
      ok: true,
      articulo: {
        codigo: 'PAN-900',
        titulo: 'La pantalla parpadea',
        categoria: 'pantalla-en-negro',
        nivel: 'cliente',
        datosAPedir: ['codigo_pantalla', 'ciudad'],
        problema: 'La imagen de la pantalla parpadea.',
        cuandoAplica: 'Cuando hay imagen pero no es estable.',
        respuestaCorta: 'Suele ser el cable de video.',
        frases: ['la pantalla parpadea', 'la imagen se va y vuelve'],
        pasos: [
          {
            orden: 1,
            instruccion: 'Apaga la pantalla y vuelve a encenderla.',
            verificacion: '¿Ya dejó de parpadear?',
          },
          {
            orden: 2,
            instruccion: 'Revisa que el cable de video esté bien conectado.',
            verificacion: '¿Ya dejó de parpadear?',
          },
        ],
      },
    })
  })

  it('acepta saltos de línea de Windows y títulos sin tilde', () => {
    const lectura = leerArticulo(COMPLETO.replace('## Cuándo aplica', '## Cuando aplica').replaceAll('\n', '\r\n'))
    expect(lectura.ok).toBe(true)
  })

  it('usa nivel "cliente" y ningún dato a pedir si no se escriben', () => {
    const lectura = leerArticulo(COMPLETO.replace(/- Nivel:.*\n/, '').replace(/- Datos a pedir:.*\n/, ''))
    expect(lectura.ok && lectura.articulo.nivel).toBe('cliente')
    expect(lectura.ok && lectura.articulo.datosAPedir).toEqual([])
  })

  it('numera los pasos por su posición, no por el número escrito', () => {
    const lectura = leerArticulo(COMPLETO.replace('2. Revisa', '7. Revisa'))
    expect(lectura.ok && lectura.articulo.pasos.map((p) => p.orden)).toEqual([1, 2])
  })

  it('acepta un artículo de nivel asesor sin pasos', () => {
    const sinPasos = COMPLETO.slice(0, COMPLETO.indexOf('## Pasos')).replace('Nivel: cliente', 'Nivel: asesor')
    const lectura = leerArticulo(sinPasos)
    expect(lectura.ok && lectura.articulo.pasos).toEqual([])
  })

  it('rechaza pasos en un artículo que no es de nivel cliente', () => {
    expect(errores(COMPLETO.replace('Nivel: cliente', 'Nivel: tecnico_en_sitio'))).toEqual([
      'Un artículo de nivel "tecnico_en_sitio" no lleva pasos: el bot pide los datos y pasa a un asesor.',
    ])
  })

  it('rechaza un artículo de nivel cliente sin pasos ni respuesta corta', () => {
    const sinSolucion = COMPLETO.slice(0, COMPLETO.indexOf('## Pasos')).replace(/## Respuesta corta\n\n.*\n/, '')
    expect(errores(sinSolucion)).toEqual(['Un artículo de nivel "cliente" necesita pasos o una respuesta corta.'])
  })

  it('rechaza frases de una sola palabra y frases repetidas', () => {
    const contenido = COMPLETO.replace('- la pantalla parpadea', '- pantalla\n- La imagen se va y vuelve')
    expect(errores(contenido)).toEqual([
      'La frase "pantalla" es una sola palabra. Deben ser frases completas.',
      'La frase "la imagen se va y vuelve" está repetida.',
    ])
  })

  it('avisa de todo lo que falta', () => {
    expect(errores('Un texto cualquiera')).toEqual([
      'Falta la primera línea con el código y el título: "# PAN-002 — Título".',
      'Falta la categoría: "- Categoría: identificador-de-la-categoria".',
      'Falta la parte "## Problema".',
      'Falta la parte "## Frases", con al menos una frase.',
      'Un artículo de nivel "cliente" necesita pasos o una respuesta corta.',
    ])
  })

  it('avisa de partes, niveles y datos que no existen', () => {
    const contenido = COMPLETO.replace('## Pasos', '## Solución')
      .replace('Nivel: cliente', 'Nivel: experto')
      .replace('Ciudad', 'telefono')
    expect(errores(contenido)).toEqual([
      'No se reconoce la parte "## Solución".',
      'El nivel "experto" no existe. Opciones: cliente, asesor, tecnico_en_sitio.',
      'No se reconoce "telefono" en "Datos a pedir". Opciones: codigo_pantalla, foto, ciudad, usuario_plataforma.',
    ])
  })
})

describe('normalizar', () => {
  it('quita tildes, eñes y mayúsculas', () => {
    expect(normalizar('  Subí un VIDEO, ¿cómo lo enseño? ')).toBe('subi un video, ¿como lo enseno?')
  })
})

describe('contenido/articulos', () => {
  const carpeta = new URL('../../../contenido/articulos/', import.meta.url)
  const archivos = readdirSync(carpeta).filter((nombre) => nombre.endsWith('.md'))

  it('tiene artículos', () => {
    expect(archivos.length).toBeGreaterThan(0)
  })

  it.each(archivos)('%s cumple el formato y se llama como su código', (nombre) => {
    const lectura = leerArticulo(readFileSync(new URL(nombre, carpeta), 'utf8'))
    expect(lectura.ok ? [] : lectura.errores).toEqual([])
    expect(lectura.ok && `${lectura.articulo.codigo}.md`).toBe(nombre)
  })
})
