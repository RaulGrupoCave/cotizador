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

export interface ConfigChatwoot {
  url: string
  cuentaId: string
  tokenBot: string
  // Secreto del Agent Bot: verifica X-Chatwoot-Signature.
  secretoWebhook?: string
  // Clave aleatoria al final de la URL del webhook: /webhooks/chatwoot/<clave>.
  claveRutaWebhook?: string
}

export interface ConfigBot {
  supabase: ConfigSupabase
  chatwoot: ConfigChatwoot
  puerto: number
}

function opcional(nombre: string): string | undefined {
  return process.env[nombre]?.trim() || undefined
}

export function leerConfigChatwoot(): ConfigChatwoot {
  const secretoWebhook = opcional('CHATWOOT_WEBHOOK_SECRET')
  const claveRutaWebhook = opcional('CLAVE_RUTA_WEBHOOK')
  if (!secretoWebhook && !claveRutaWebhook) {
    throw new ErrorDeConfiguracion('Llena CHATWOOT_WEBHOOK_SECRET o CLAVE_RUTA_WEBHOOK en bot/.env.')
  }
  if (claveRutaWebhook && !/^[A-Za-z0-9_-]{32,}$/.test(claveRutaWebhook)) {
    throw new ErrorDeConfiguracion('CLAVE_RUTA_WEBHOOK debe tener 32 caracteres o más (letras, números, - o _).')
  }
  return {
    url: requerida('CHATWOOT_URL').replace(/\/+$/, ''),
    cuentaId: requerida('CHATWOOT_ACCOUNT_ID'),
    tokenBot: requerida('CHATWOOT_BOT_TOKEN'),
    secretoWebhook,
    claveRutaWebhook,
  }
}

// Opcional: sin ANTHROPIC_API_KEY el bot funciona solo con la búsqueda.
export function leerConfigIA(): { clave: string; modelo: string } | null {
  const clave = opcional('ANTHROPIC_API_KEY')
  return clave ? { clave, modelo: opcional('MODELO_IA') ?? 'claude-haiku-5-5' } : null
}

export function leerConfigBot(): ConfigBot {
  const puerto = Number(opcional('PUERTO') ?? 3002)
  if (!Number.isInteger(puerto) || puerto <= 0) throw new ErrorDeConfiguracion('PUERTO no es un número válido.')
  return { supabase: leerConfigSupabase(), chatwoot: leerConfigChatwoot(), puerto }
}
