// Interfaz única del motor de respuesta. El resto del bot no sabe qué motor se usa. Ver PLAN.md, Fase 4.
// Ningún motor responde fuera de la base de conocimiento: solo elige entre artículos publicados.
//
// - Motor: elige el artículo por el texto (búsqueda en la base). Siempre está.
// - Interprete (IA, opcional): lee la conversación completa y dice qué quiso decir el cliente.
//   No decide nada: con lo que devuelve, el flujo decide. Si falta o falla, se usa el Motor.

import type { ArticuloCompleto, Candidato, MensajeGuardado } from '../conversacion/tipos.ts'

export type Eleccion =
  | { tipo: 'articulo'; articuloId: string }
  | { tipo: 'aclarar'; opciones: Candidato[] }
  | { tipo: 'ninguno' }

export interface Motor {
  // Se guarda en consultas.motor.
  nombre: string
  elegir(texto: string): Promise<{ eleccion: Eleccion; candidatos: Candidato[] }>
}

export const INTENCIONES = [
  'resuelto',
  'sigue_igual',
  'revisando',
  'cuenta_problema',
  'necesita_ayuda',
  'pide_asesor',
  'saludo',
  'no_claro',
] as const
export type Intencion = (typeof INTENCIONES)[number]

// Lo que el intérprete necesita saber para entender el último mensaje.
export interface Situacion {
  // Todo lo que dijo el cliente; el último es el que hay que interpretar.
  mensajes: MensajeGuardado[]
  ultimoDelBot?: string
  // Código del artículo con el que se le está ayudando, si ya hay uno.
  codigoEnCurso?: string
}

export interface Lectura {
  intencion: Intencion
  // Artículos que aplican: uno, o varios si de verdad no se puede saber cuál.
  articuloIds: string[]
  // Pasos del artículo que el cliente ya hizo o descartó ("orden" de cada paso).
  pasosHechos: number[]
  molesto: boolean
  // Frase corta que reconoce lo que dijo el cliente. Vacía si no sirve.
  acuse: string
}

export interface Interprete {
  nombre: string
  // null = no se pudo interpretar (sin conexión, respuesta inválida…).
  leer(situacion: Situacion, articulos: ArticuloCompleto[]): Promise<Lectura | null>
}
