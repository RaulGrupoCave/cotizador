// Manejo común de las respuestas de supabase-js.

export class ErrorDeSupabase extends Error {}

interface Respuesta<T> {
  data: T | null
  error: { code?: string; message: string } | null
}

export function datosDe<T>(respuesta: Respuesta<T>, accion: string): T {
  if (respuesta.error) {
    if (respuesta.error.code === 'PGRST106') {
      throw new ErrorDeSupabase(
        'El esquema "soporte" no está expuesto en la API de Supabase (Project Settings → Data API → Exposed schemas).',
      )
    }
    throw new ErrorDeSupabase(`No se pudo ${accion}: ${respuesta.error.message}`)
  }
  return respuesta.data as T
}
