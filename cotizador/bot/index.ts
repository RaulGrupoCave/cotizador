import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { abrirAlmacen } from './almacen'
import { crearCola, etiquetaConversacion, procesarEvento, procesarMensaje, type EventoChatwoot } from './bot'
import { crearClienteChatwoot } from './chatwoot'
import { cargarCatalogos } from './catalogo'
import { leerConfig } from './config'
import { firmaValida, mismoTexto } from './firma'
import { atenderHistorial, RUTA_HISTORIAL } from './historial'
import { crearInterpreteIA } from './ia'
import { cargarPresentaciones } from './presentaciones'
import { palabrasReservadas } from './conversacion'
import { crearClienteWhatsapp, firmaMetaValida, mensajesEntrantes, type EventoWhatsapp } from './whatsapp'

// Servidor del bot de cotizaciones por WhatsApp. Ver PLAN_CHATWOOT.md.
//   GET/POST /webhooks/whatsapp                      → WhatsApp Cloud API de Meta (directo)
//   POST     /webhooks/chatwoot[/<CLAVE_RUTA_WEBHOOK>] → Agent Bot de Chatwoot
//   GET/POST /api/cotizaciones[/<id>]                → historial para la página web (CLAVE_HISTORIAL)
//   GET      /salud                                  → monitoreo

const LIMITE_CUERPO = 1024 * 1024

// Si una lista de productos está mal, el bot no arranca y dice qué archivo y fila corregir.
for (const { empresaId, productos } of cargarCatalogos()) console.log(`[bot] Lista de ${empresaId}: ${productos} productos`)
// Igual con las presentaciones: si un título o alias está repetido o choca con un producto o una palabra del bot, no arranca.
console.log(`[bot] Presentaciones activas: ${cargarPresentaciones(palabrasReservadas())}`)

const config = leerConfig()
const almacen = abrirAlmacen(config.carpetaDatos)
const registrarError = (mensaje: string) => console.error(`[bot] ${mensaje}`)

const interprete = config.ia && crearInterpreteIA(config.ia)

const chatwoot = config.chatwoot && {
  config: config.chatwoot,
  mensajero: crearClienteChatwoot({ url: config.chatwoot.url, cuentaId: config.chatwoot.cuentaId, token: config.chatwoot.tokenBot }),
  encolar: crearCola(),
}
const whatsapp = config.whatsapp && {
  config: config.whatsapp,
  mensajero: crearClienteWhatsapp(config.whatsapp),
  encolar: crearCola(),
}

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

function leerJson<T>(cuerpo: Buffer): T | null {
  try {
    return JSON.parse(cuerpo.toString('utf8')) as T
  } catch {
    return null
  }
}

async function atenderWhatsapp(req: IncomingMessage, res: ServerResponse, url: URL) {
  if (!whatsapp) return responderJson(res, 404, { error: 'no encontrado' })

  // Verificación al registrar el webhook en Meta: devolver hub.challenge si el token coincide.
  if (req.method === 'GET') {
    const token = url.searchParams.get('hub.verify_token') ?? ''
    const reto = url.searchParams.get('hub.challenge') ?? ''
    if (url.searchParams.get('hub.mode') === 'subscribe' && mismoTexto(token, whatsapp.config.tokenVerificacion)) {
      res.writeHead(200, { 'Content-Type': 'text/plain' }).end(reto)
      return
    }
    return responderJson(res, 403, { error: 'token de verificación inválido' })
  }
  if (req.method !== 'POST') return responderJson(res, 405, { error: 'método no permitido' })

  const cuerpo = await leerCuerpo(req).catch(() => null)
  if (cuerpo === null) return responderJson(res, 413, { error: 'cuerpo inválido o muy grande' })
  if (!firmaMetaValida(whatsapp.config.secretoApp, cuerpo, cabecera(req, 'x-hub-signature-256'))) {
    return responderJson(res, 401, { error: 'firma inválida' })
  }
  const evento = leerJson<EventoWhatsapp>(cuerpo)
  if (!evento) return responderJson(res, 400, { error: 'JSON inválido' })

  // Responder de inmediato y procesar en segundo plano (Meta reintenta si tardamos).
  responderJson(res, 200, { ok: true })
  for (const mensaje of mensajesEntrantes(evento, whatsapp.config.numeroId)) {
    console.log(`[bot] WhatsApp: mensaje recibido de ${etiquetaConversacion(mensaje.conversacionId)}`)
    whatsapp.encolar(mensaje.conversacionId, () =>
      procesarMensaje(mensaje, { almacen, mensajero: whatsapp.mensajero, carpetaPublica: config.carpetaPublica, ejecutivo: config.ejecutivo, interprete, registrarError }),
    )
  }
}

async function atenderChatwoot(req: IncomingMessage, res: ServerResponse, ruta: string, prefijo: string) {
  if (!chatwoot || req.method !== 'POST') return responderJson(res, 404, { error: 'no encontrado' })
  const claveEnRuta = ruta.startsWith(`${prefijo}/`) ? ruta.slice(prefijo.length + 1) : ''

  const cuerpo = await leerCuerpo(req).catch(() => null)
  if (cuerpo === null) return responderJson(res, 413, { error: 'cuerpo inválido o muy grande' })

  // Se acepta si trae la clave correcta en la URL o una firma válida de Chatwoot.
  const { claveRutaWebhook, secretoWebhook } = chatwoot.config
  const autorizado =
    (claveRutaWebhook !== undefined && mismoTexto(claveEnRuta, claveRutaWebhook)) ||
    (secretoWebhook !== undefined &&
      firmaValida(secretoWebhook, cuerpo.toString('utf8'), cabecera(req, 'x-chatwoot-signature'), cabecera(req, 'x-chatwoot-timestamp')))
  if (!autorizado) return responderJson(res, 401, { error: 'no autorizado' })

  const evento = leerJson<EventoChatwoot>(cuerpo)
  if (!evento) return responderJson(res, 400, { error: 'JSON inválido' })

  responderJson(res, 200, { ok: true })
  const conversacionId = evento.conversation?.id
  if (typeof conversacionId === 'number') {
    chatwoot.encolar(conversacionId, () =>
      procesarEvento(evento, { almacen, mensajero: chatwoot.mensajero, carpetaPublica: config.carpetaPublica, ejecutivo: config.ejecutivo, interprete, registrarError }),
    )
  }
}

async function atenderApi(req: IncomingMessage, res: ServerResponse, ruta: string) {
  res.setHeader('Cache-Control', 'no-store')
  // La página web puede estar en otro dominio: solo se acepta a las direcciones de ORIGEN_WEB.
  const origen = cabecera(req, 'origin')
  res.setHeader('Vary', 'Origin')
  if (origen && config.origenesWeb.includes(origen)) {
    res.setHeader('Access-Control-Allow-Origin', origen)
    res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST')
  }
  if (req.method === 'OPTIONS') {
    res.writeHead(204).end()
    return
  }
  try {
    const { estado, cuerpo } = await atenderHistorial(
      {
        metodo: req.method ?? '',
        ruta,
        autorizacion: cabecera(req, 'authorization'),
        leerCuerpo: () => leerCuerpo(req).catch(() => null),
      },
      { almacen, clave: config.claveHistorial, chatwoot: config.chatwoot },
    )
    responderJson(res, estado, cuerpo)
  } catch (error) {
    registrarError(`Historial: ${error instanceof Error ? error.message : 'error desconocido'}`)
    responderJson(res, 500, { error: 'error interno' })
  }
}

const servidor = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const ruta = url.pathname
  if (req.method === 'GET' && ruta === '/salud') return responderJson(res, 200, { ok: true, ia: config.ia?.modelo ?? null })
  if (ruta === '/webhooks/whatsapp') return atenderWhatsapp(req, res, url)
  if (ruta === RUTA_HISTORIAL || ruta.startsWith(`${RUTA_HISTORIAL}/`)) return atenderApi(req, res, ruta)
  const prefijoChatwoot = '/webhooks/chatwoot'
  if (ruta === prefijoChatwoot || ruta.startsWith(`${prefijoChatwoot}/`)) return atenderChatwoot(req, res, ruta, prefijoChatwoot)
  return responderJson(res, 404, { error: 'no encontrado' })
})

servidor.listen(config.puerto, () => {
  const canales = [whatsapp && 'WhatsApp (Meta)', chatwoot && 'Chatwoot'].filter(Boolean).join(' y ')
  if (!config.claveHistorial) console.log('[bot] Historial de la página web desactivado: falta CLAVE_HISTORIAL en bot/.env')
  console.log(config.ia ? `[bot] IA: ${config.ia.modelo}` : '[bot] IA desactivada: falta ANTHROPIC_API_KEY en bot/.env')
  console.log(`[bot] Escuchando en el puerto ${config.puerto} — canales: ${canales}`)
})

function apagar() {
  servidor.close(() => {
    almacen.cerrar()
    process.exit(0)
  })
}
process.on('SIGTERM', apagar)
process.on('SIGINT', apagar)
