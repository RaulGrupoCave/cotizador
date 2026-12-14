import { resolve } from 'node:path'
import type { Ejecutivo } from '@cotizador/nucleo/domain/tipos'
import { CARPETA_PUBLICA } from '@cotizador/nucleo/disco'
import type { ConfigIA } from './ia'

// Configuración del servidor desde variables de entorno (bot/.env en local).
// Nunca escribir claves en el código: ver bot/.env.example.

try {
  process.loadEnvFile(resolve(import.meta.dirname, '.env'))
} catch {
  // sin archivo .env: se usan las variables del entorno (Docker, hosting)
}

/** Canal Chatwoot (Agent Bot). Se activa si hay CHATWOOT_URL. */
export interface ConfigChatwoot {
  url: string
  cuentaId: string
  tokenBot: string
  /** Secreto para verificar X-Chatwoot-Signature (si tu Chatwoot firma los webhooks del bot). */
  secretoWebhook?: string
  /**
   * Clave larga y aleatoria que va al final de la URL del webhook: /webhooks/chatwoot/<clave>.
   * Para Chatwoot Cloud, cuyo formulario de bot no da secreto de firma.
   */
  claveRutaWebhook?: string
}

/** Canal directo con la API de WhatsApp Cloud de Meta. Se activa si hay WHATSAPP_TOKEN. */
export interface ConfigWhatsapp {
  token: string
  numeroId: string
  /** Secreto de la app de Meta: verifica X-Hub-Signature-256 de cada webhook. */
  secretoApp: string
  /** Texto que se escribe en Meta al registrar el webhook (verificación GET hub.verify_token). */
  tokenVerificacion: string
  versionApi: string
}

export interface Config {
  chatwoot?: ConfigChatwoot
  whatsapp?: ConfigWhatsapp
  /** IA que interpreta los mensajes. Sin ANTHROPIC_API_KEY queda desactivada. */
  ia?: ConfigIA
  puerto: number
  /** Historial para la página web (/api/cotizaciones). Sin CLAVE_HISTORIAL queda desactivado. */
  claveHistorial?: string
  /** Direcciones de la página web que pueden usar la API desde otro dominio (CORS), sin barra final. */
  origenesWeb: string[]
  /** Carpeta con la base SQLite (numeración, borradores, historial). */
  carpetaDatos: string
  /** Carpeta `nucleo/public/`, para leer los logos de las empresas. */
  carpetaPublica: string
  /** Asesor que firma las cotizaciones del bot (encabezado y pie del PDF). */
  ejecutivo: Ejecutivo
}

function opcional(nombre: string): string | undefined {
  return process.env[nombre]?.trim() || undefined
}

function obligatoria(nombre: string): string {
  const valor = opcional(nombre)
  if (!valor) throw new Error(`Falta la variable de entorno ${nombre} (ver bot/.env.example)`)
  return valor
}

function leerChatwoot(): ConfigChatwoot | undefined {
  if (!opcional('CHATWOOT_URL')) return undefined
  const secretoWebhook = opcional('CHATWOOT_WEBHOOK_SECRET')
  const claveRutaWebhook = opcional('CLAVE_RUTA_WEBHOOK')
  if (!secretoWebhook && !claveRutaWebhook) {
    throw new Error('Configura CHATWOOT_WEBHOOK_SECRET o CLAVE_RUTA_WEBHOOK (ver bot/.env.example)')
  }
  if (claveRutaWebhook && !/^[A-Za-z0-9_-]{32,}$/.test(claveRutaWebhook)) {
    throw new Error('CLAVE_RUTA_WEBHOOK debe tener al menos 32 caracteres (letras, números, - o _)')
  }
  return {
    url: obligatoria('CHATWOOT_URL').replace(/\/+$/, ''),
    cuentaId: obligatoria('CHATWOOT_ACCOUNT_ID'),
    tokenBot: obligatoria('CHATWOOT_BOT_TOKEN'),
    secretoWebhook,
    claveRutaWebhook,
  }
}

function leerWhatsapp(): ConfigWhatsapp | undefined {
  if (!opcional('WHATSAPP_TOKEN')) return undefined
  const tokenVerificacion = obligatoria('WHATSAPP_VERIFY_TOKEN')
  if (tokenVerificacion.length < 16) throw new Error('WHATSAPP_VERIFY_TOKEN debe tener al menos 16 caracteres')
  return {
    token: obligatoria('WHATSAPP_TOKEN'),
    numeroId: obligatoria('WHATSAPP_PHONE_NUMBER_ID'),
    secretoApp: obligatoria('WHATSAPP_APP_SECRET'),
    tokenVerificacion,
    versionApi: opcional('WHATSAPP_API_VERSION') ?? 'v23.0',
  }
}

function leerClaveHistorial(): string | undefined {
  const clave = opcional('CLAVE_HISTORIAL')
  if (clave && !/^[A-Za-z0-9_-]{16,}$/.test(clave)) {
    throw new Error('CLAVE_HISTORIAL debe tener al menos 16 caracteres (letras, números, - o _)')
  }
  return clave
}

export function leerIA(): ConfigIA | undefined {
  const clave = opcional('ANTHROPIC_API_KEY')
  return clave ? { clave, modelo: opcional('MODELO_IA') ?? 'claude-haiku-5-5' } : undefined
}

/** Datos del asesor desde EJECUTIVO_NOMBRE / EJECUTIVO_CORREO / EJECUTIVO_TELEFONO (opcionales). */
export function leerEjecutivo(): Ejecutivo {
  return {
    nombre: opcional('EJECUTIVO_NOMBRE') ?? '',
    correo: opcional('EJECUTIVO_CORREO') ?? '',
    telefono: opcional('EJECUTIVO_TELEFONO') ?? '',
  }
}

export function leerConfig(): Config {
  const chatwoot = leerChatwoot()
  const whatsapp = leerWhatsapp()
  if (!chatwoot && !whatsapp) {
    throw new Error('Configura al menos un canal: WHATSAPP_TOKEN (Meta directo) o CHATWOOT_URL (ver bot/.env.example)')
  }
  return {
    chatwoot,
    whatsapp,
    ia: leerIA(),
    puerto: Number(process.env.PUERTO) || 3001,
    claveHistorial: leerClaveHistorial(),
    origenesWeb: (opcional('ORIGEN_WEB') ?? '')
      .split(',')
      .map((o) => o.trim().replace(/\/+$/, ''))
      .filter(Boolean),
    carpetaDatos: process.env.CARPETA_DATOS || resolve(import.meta.dirname, 'datos'),
    carpetaPublica: CARPETA_PUBLICA,
    ejecutivo: leerEjecutivo(),
  }
}
