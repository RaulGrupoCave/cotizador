// Servidor del bot de soporte (Agent Bot "Soporte" de Chatwoot).
//   POST /webhooks/chatwoot[/<CLAVE_RUTA_WEBHOOK>]  → eventos del Agent Bot
//   GET  /salud                                      → monitoreo
// Responde 200 de inmediato y procesa después, en orden por conversación.

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { crearClienteChatwoot } from './chatwoot/cliente.ts'
import { cambioDeEstado, mensajeDelCliente, type EventoChatwoot } from './chatwoot/eventos.ts'
import { firmaValida, mismoTexto } from './chatwoot/firma.ts'
import { crearCola } from './cola.ts'
import { ErrorDeConfiguracion, leerConfigBot, leerConfigIA, type ConfigBot } from './config.ts'
import { crearConocimiento } from './conocimiento/conocimiento.ts'
import { crearRegistro, limpiarMensajesProcesados } from './conocimiento/registro.ts'
import { atenderCambioDeEstado, atenderMensaje, type Dependencias } from './conversacion/flujo.ts'
import { crearMotorBusqueda } from './motor/busqueda.ts'
import { crearInterpreteIA } from './motor/ia.ts'
import { crearClienteSupabase } from './supabase.ts'

const LIMITE_CUERPO = 1024 * 1024
const PREFIJO_WEBHOOK = '/webhooks/chatwoot'

let config: ConfigBot
try {
  config = leerConfigBot()
} catch (error) {
  if (error instanceof ErrorDeConfiguracion) {
    console.error(`[soporte] ${error.message}`)
    process.exit(1)
  }
  throw error
}

const registrarError = (mensaje: string) => console.error(`[soporte] ${mensaje}`)
const supabase = crearClienteSupabase(config.supabase)
const conocimiento = crearConocimiento(supabase)
const configIA = leerConfigIA()
const deps: Dependencias = {
  conocimiento,
  registro: crearRegistro(supabase),
  mensajero: crearClienteChatwoot(config.chatwoot),
  motor: crearMotorBusqueda(conocimiento),
  interprete: configIA ? crearInterpreteIA(configIA, registrarError) : undefined,
  registrarError,
}
const encolar = crearCola()

function leerCuerpo(req: IncomingMessage): Promise<Buffer | null> {
  return new Promise((resolve, reject) => {
    const partes: Buffer[] = []
    let total = 0
    req.on('data', (parte: Buffer) => {
      total += parte.length
      if (total > LIMITE_CUERPO) {
        resolve(null)
        req.destroy()
      } else partes.push(parte)
    })
    req.on('end', () => resolve(Buffer.concat(partes)))
    req.on('error', reject)
  })
}

function cabecera(req: IncomingMessage, nombre: string): string | undefined {
  const valor = req.headers[nombre]
  return Array.isArray(valor) ? valor[0] : valor
}

function responderJson(res: ServerResponse, estado: number, cuerpo: object) {
  res.writeHead(estado, { 'Content-Type': 'application/json' }).end(JSON.stringify(cuerpo))
}

async function atenderWebhook(req: IncomingMessage, res: ServerResponse, ruta: string) {
  if (req.method !== 'POST') return responderJson(res, 405, { error: 'método no permitido' })
  const cuerpo = await leerCuerpo(req).catch(() => null)
  if (cuerpo === null) return responderJson(res, 413, { error: 'cuerpo inválido o muy grande' })

  // Se acepta con la clave correcta en la URL o con una firma válida de Chatwoot.
  const { claveRutaWebhook, secretoWebhook } = config.chatwoot
  const claveEnRuta = ruta.startsWith(`${PREFIJO_WEBHOOK}/`) ? ruta.slice(PREFIJO_WEBHOOK.length + 1) : ''
  const autorizado =
    (claveRutaWebhook !== undefined && mismoTexto(claveEnRuta, claveRutaWebhook)) ||
    (secretoWebhook !== undefined &&
      firmaValida(secretoWebhook, cuerpo.toString('utf8'), cabecera(req, 'x-chatwoot-signature'), cabecera(req, 'x-chatwoot-timestamp')))
  if (!autorizado) return responderJson(res, 401, { error: 'no autorizado' })

  let evento: EventoChatwoot
  try {
    evento = JSON.parse(cuerpo.toString('utf8')) as EventoChatwoot
  } catch {
    return responderJson(res, 400, { error: 'JSON inválido' })
  }
  responderJson(res, 200, { ok: true })

  const mensaje = mensajeDelCliente(evento)
  if (mensaje) {
    console.log(`[soporte] Mensaje en la conversación ${mensaje.conversacionId}`)
    encolar(mensaje.conversacionId, () => atenderMensaje(mensaje, deps))
    return
  }
  const cambio = cambioDeEstado(evento)
  if (cambio) {
    encolar(cambio.conversacionId, () =>
      atenderCambioDeEstado(cambio.conversacionId, cambio.estado, deps).catch((error: unknown) =>
        registrarError(`Conversación ${cambio.conversacionId}: ${error instanceof Error ? error.message : 'error'}`),
      ),
    )
  }
}

const servidor = createServer((req, res) => {
  const ruta = new URL(req.url ?? '/', 'http://localhost').pathname
  if (req.method === 'GET' && ruta === '/salud') return responderJson(res, 200, { ok: true, ia: configIA?.modelo ?? null })
  if (ruta === PREFIJO_WEBHOOK || ruta.startsWith(`${PREFIJO_WEBHOOK}/`)) {
    atenderWebhook(req, res, ruta).catch((error: unknown) => {
      registrarError(`Webhook: ${error instanceof Error ? error.message : 'error'}`)
      if (!res.headersSent) responderJson(res, 500, { error: 'error interno' })
    })
    return
  }
  responderJson(res, 404, { error: 'no encontrado' })
})

function limpiar() {
  limpiarMensajesProcesados(supabase).catch((error: unknown) =>
    registrarError(error instanceof Error ? error.message : 'error al limpiar mensajes'),
  )
}

servidor.listen(config.puerto, () => {
  console.log(`[soporte] Escuchando en el puerto ${config.puerto}`)
  console.log(`[soporte] IA: ${configIA?.modelo ?? 'apagada (falta ANTHROPIC_API_KEY)'}`)
  limpiar()
  setInterval(limpiar, 24 * 60 * 60 * 1000).unref()
})

function apagar() {
  servidor.close(() => process.exit(0))
}
process.on('SIGTERM', apagar)
process.on('SIGINT', apagar)
