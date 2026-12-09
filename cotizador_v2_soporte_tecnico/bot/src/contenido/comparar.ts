// Compara un artículo escrito en un archivo con lo que hay en la base de datos
// y dice qué habría que guardar. Funciones puras.

import { normalizar, type ArticuloDeArchivo, type PasoDeArchivo } from './leer-articulo.ts'

// Un artículo tal como está en la base de datos.
export interface ArticuloActual {
  id: string
  estado: string
  categoria: string
  titulo: string
  problema: string
  cuandoAplica: string | null
  respuestaCorta: string | null
  nivel: string
  datosAPedir: string[]
  frases: { id: string; frase: string; origen: string }[]
  pasos: PasoDeArchivo[]
}

export interface Cambios {
  // Nombres de las columnas de "articulos" que cambian.
  campos: string[]
  frasesNuevas: string[]
  // Frases escritas a mano que ya no están en el archivo. Las tomadas de conversaciones no se tocan.
  frasesSobrantes: { id: string; frase: string }[]
  // Pasos nuevos o con texto distinto.
  pasosAGuardar: PasoDeArchivo[]
  // "orden" de los pasos que ya no están en el archivo.
  pasosSobrantes: number[]
}

export function compararArticulo(archivo: ArticuloDeArchivo, actual: ArticuloActual): Cambios {
  const campos: string[] = []
  if (archivo.categoria !== actual.categoria) campos.push('categoria_id')
  if (archivo.titulo !== actual.titulo) campos.push('titulo')
  if (archivo.problema !== actual.problema) campos.push('problema')
  if (archivo.cuandoAplica !== actual.cuandoAplica) campos.push('cuando_aplica')
  if (archivo.respuestaCorta !== actual.respuestaCorta) campos.push('respuesta_corta')
  if (archivo.nivel !== actual.nivel) campos.push('nivel')
  if (archivo.datosAPedir.join(',') !== actual.datosAPedir.join(',')) campos.push('datos_a_pedir')

  const enArchivo = new Set(archivo.frases.map(normalizar))
  const enBase = new Set(actual.frases.map((f) => normalizar(f.frase)))
  const pasosActuales = new Map(actual.pasos.map((p) => [p.orden, p]))

  return {
    campos,
    frasesNuevas: archivo.frases.filter((f) => !enBase.has(normalizar(f))),
    frasesSobrantes: actual.frases
      .filter((f) => f.origen === 'manual' && !enArchivo.has(normalizar(f.frase)))
      .map(({ id, frase }) => ({ id, frase })),
    pasosAGuardar: archivo.pasos.filter((p) => {
      const anterior = pasosActuales.get(p.orden)
      return !anterior || anterior.instruccion !== p.instruccion || anterior.verificacion !== p.verificacion
    }),
    pasosSobrantes: actual.pasos
      .map((p) => p.orden)
      .filter((orden) => orden > archivo.pasos.length)
      .sort((a, b) => a - b),
  }
}

export function hayCambios(cambios: Cambios): boolean {
  return (
    cambios.campos.length > 0 ||
    cambios.frasesNuevas.length > 0 ||
    cambios.frasesSobrantes.length > 0 ||
    cambios.pasosAGuardar.length > 0 ||
    cambios.pasosSobrantes.length > 0
  )
}

// Los cambios en palabras, una línea por cada uno, para mostrarlos antes de guardar.
export function describirCambios(cambios: Cambios): string[] {
  return [
    ...cambios.campos.map((campo) => `cambia ${campo.replace(/_id$/, '')}`),
    ...cambios.frasesNuevas.map((frase) => `frase nueva: "${frase}"`),
    ...cambios.frasesSobrantes.map(({ frase }) => `se quita la frase: "${frase}"`),
    ...cambios.pasosAGuardar.map((paso) => `paso ${paso.orden}: nuevo o con otro texto`),
    ...cambios.pasosSobrantes.map((orden) => `se quita el paso ${orden}`),
  ]
}
