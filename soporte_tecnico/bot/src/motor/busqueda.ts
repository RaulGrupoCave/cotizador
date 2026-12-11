// Motor "busqueda": usa el puntaje de soporte.buscar_articulos.
// - Si el mejor no llega al mínimo, no hay artículo (el bot no adivina).
// - Si el segundo queda muy cerca del primero, pregunta cuál de los dos es.
// Los umbrales salen de las pruebas con los 5 artículos (MEMORY.md) y se ajustan en la Fase 4.

import type { Candidato, Conocimiento } from '../conversacion/tipos.ts'
import type { Eleccion, Motor } from './motor.ts'

export interface OpcionesBusqueda {
  puntajeMinimo: number
  margenDuda: number
  maxOpciones: number
}

export const OPCIONES_POR_DEFECTO: OpcionesBusqueda = { puntajeMinimo: 0.6, margenDuda: 0.1, maxOpciones: 3 }

// Candidatos ordenados de mayor a menor puntaje.
export function elegirPorPuntaje(candidatos: Candidato[], opciones = OPCIONES_POR_DEFECTO): Eleccion {
  const buenos = candidatos.filter((c) => c.puntaje >= opciones.puntajeMinimo)
  const [mejor] = buenos
  if (!mejor) return { tipo: 'ninguno' }
  const cercanos = buenos.filter((c) => mejor.puntaje - c.puntaje < opciones.margenDuda)
  if (cercanos.length > 1) return { tipo: 'aclarar', opciones: cercanos.slice(0, opciones.maxOpciones) }
  return { tipo: 'articulo', articuloId: mejor.articuloId }
}

export function crearMotorBusqueda(conocimiento: Conocimiento, opciones = OPCIONES_POR_DEFECTO): Motor {
  return {
    nombre: 'busqueda',
    async elegir(texto) {
      const candidatos = await conocimiento.buscar(texto)
      return { eleccion: elegirPorPuntaje(candidatos, opciones), candidatos }
    },
  }
}
