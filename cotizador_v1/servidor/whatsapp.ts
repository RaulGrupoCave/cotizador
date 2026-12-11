import { createHmac, timingSafeEqual } from 'node:crypto'
import type { MensajeEntrante, Mensajero } from './mensajero'

// Canal directo con la API de WhatsApp Cloud de Meta (sin Chatwoot).
// Recibe: webhook de la app de Meta (campo "messages"). Envía: Graph API /<numeroId>/messages.
// La conversación es el número de WhatsApp del cliente (wa_id), guardado como número.

/**
 * Los textos del bot marcan la negrita como Markdown (**LISTO**), que es lo que Chatwoot convierte a WhatsApp.
 * Meta directo manda el texto tal cual, así que aquí se pasa al formato de WhatsApp (*LISTO*).
 */
export function aFormatoWhatsApp(texto: string): string {
  return texto.replace(/\*\*([^*\n]+?)\*\*/g, '*$1*')
}

export interface OpcionesWhatsapp {
  token: string
  /** Phone number ID del número de WhatsApp Business (no es el teléfono). */
  numeroId: string
  versionApi: string
}

/** wa_id ("593987654321") → id de conversación. null si no parece un número de WhatsApp. */
export function conversacionDeWhatsapp(waId: string | undefined): number | null {
  return waId && /^\d{6,15}$/.test(waId) ? Number(waId) : null
}

/** Verifica X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(secreto de la app, cuerpo crudo). */
export function firmaMetaValida(secretoApp: string, cuerpo: Buffer, firma: string | undefined): boolean {
  if (!firma) return false
  const esperada = Buffer.from('sha256=' + createHmac('sha256', secretoApp).update(cuerpo).digest('hex'))
  const recibida = Buffer.from(firma)
  return esperada.length === recibida.length && timingSafeEqual(esperada, recibida)
}

/** Lo que usamos del webhook de Meta. */
export interface EventoWhatsapp {
  object?: string
  entry?: {
    changes?: {
      field?: string
      value?: {
        metadata?: { phone_number_id?: string }
        messages?: { id?: string; from?: string; type?: string; text?: { body?: string } }[]
      }
    }[]
  }[]
}

/** Mensajes de clientes dirigidos a nuestro número. Ignora estados (entregado, leído) y otros números. */
export function mensajesEntrantes(evento: EventoWhatsapp, numeroId: string): MensajeEntrante[] {
  if (evento.object !== 'whatsapp_business_account') return []
  const mensajes: MensajeEntrante[] = []
  for (const entrada of evento.entry ?? []) {
    for (const cambio of entrada.changes ?? []) {
      if (cambio.field !== 'messages' || cambio.value?.metadata?.phone_number_id !== numeroId) continue
      for (const m of cambio.value.messages ?? []) {
        const conversacionId = conversacionDeWhatsapp(m.from)
        if (!m.id || conversacionId === null) continue
        mensajes.push({ id: `wa:${m.id}`, conversacionId, texto: m.type === 'text' ? (m.text?.body ?? '') : '' })
      }
    }
  }
  return mensajes
}

export function crearClienteWhatsapp({ token, numeroId, versionApi }: OpcionesWhatsapp): Mensajero {
  const base = `https://graph.facebook.com/${versionApi}/${numeroId}`

  async function llamar(ruta: string, cuerpo: BodyInit, json: boolean): Promise<unknown> {
    const respuesta = await fetch(`${base}${ruta}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, ...(json ? { 'Content-Type': 'application/json' } : {}) },
      body: cuerpo,
      signal: AbortSignal.timeout(30_000),
    })
    const datos = (await respuesta.json().catch(() => ({}))) as { error?: { code?: number; message?: string } }
    if (!respuesta.ok) {
      // El mensaje de error de Meta no trae datos del cliente; sirve para diagnosticar (token, permisos, número).
      throw new Error(`Meta respondió ${respuesta.status} en ${ruta} (código ${datos.error?.code ?? '?'}: ${datos.error?.message ?? 'sin detalle'})`)
    }
    return datos
  }

  const enviar = (conversacionId: number, contenido: object) =>
    llamar('/messages', JSON.stringify({ messaging_product: 'whatsapp', to: String(conversacionId), ...contenido }), true)

  return {
    async enviarTexto(conversacionId, texto) {
      await enviar(conversacionId, { type: 'text', text: { body: aFormatoWhatsApp(texto), preview_url: false } })
    },

    async enviarPdf(conversacionId, texto, pdf, nombreArchivo) {
      // 1) Subir el PDF a Meta → id del archivo. 2) Enviarlo como documento con el texto de pie.
      const formulario = new FormData()
      formulario.append('messaging_product', 'whatsapp')
      formulario.append('type', 'application/pdf')
      formulario.append('file', new Blob([pdf as BlobPart], { type: 'application/pdf' }), nombreArchivo)
      const { id } = (await llamar('/media', formulario, false)) as { id?: string }
      if (!id) throw new Error('Meta no devolvió el id del PDF subido')
      await enviar(conversacionId, { type: 'document', document: { id, filename: nombreArchivo, caption: aFormatoWhatsApp(texto).slice(0, 1024) } })
    },

    async pasarAHumano(conversacionId, motivo) {
      // Sin Chatwoot no hay bandeja de asesores: se deja constancia en el registro (sin el teléfono completo).
      console.warn(`[bot] Conversación …${String(conversacionId).slice(-4)} pide asesor: ${motivo}`)
    },
  }
}
