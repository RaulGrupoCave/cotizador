// Interfaz única del motor de respuesta: decide qué artículo aplica al mensaje del cliente.
// El resto del bot no sabe qué motor se usa (reglas, IA o ambos). Ver PLAN.md, Fase 4.
// Ningún motor responde fuera de la base de conocimiento: solo elige entre artículos publicados.

import type { Candidato } from '../conversacion/tipos.ts'

export type Eleccion =
  | { tipo: 'articulo'; articuloId: string }
  | { tipo: 'aclarar'; opciones: Candidato[] }
  | { tipo: 'ninguno' }

export interface Motor {
  // Se guarda en consultas.motor.
  nombre: string
  elegir(texto: string): Promise<{ eleccion: Eleccion; candidatos: Candidato[] }>
}
