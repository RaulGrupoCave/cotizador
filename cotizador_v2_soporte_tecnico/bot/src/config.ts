// Lee y valida las variables de entorno. Es el único lugar que toca process.env.

export interface ConfigSupabase {
  url: string
  claveServidor: string
}

export class ErrorDeConfiguracion extends Error {}

function requerida(nombre: string): string {
  const valor = process.env[nombre]?.trim()
  if (!valor) {
    throw new ErrorDeConfiguracion(
      `Falta ${nombre}. Copia bot/.env.example a bot/.env y llena el valor.`,
    )
  }
  return valor
}

export function leerConfigSupabase(): ConfigSupabase {
  const url = requerida('SUPABASE_URL').replace(/\/+$/, '')
  if (!/^https?:\/\//.test(url) || url.includes('TU-PROYECTO')) {
    throw new ErrorDeConfiguracion(
      'SUPABASE_URL no es una dirección válida. Debe ser como https://abcd1234.supabase.co',
    )
  }
  return { url, claveServidor: requerida('SUPABASE_SERVICE_ROLE_KEY') }
}
