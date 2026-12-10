import type { Ejecutivo } from '../src/domain/tipos'
import type { Almacen } from './almacen'
import { responder } from './conversacion'
import { generarCotizacion } from './cotizar'
import type { MensajeEntrante, Mensajero } from './mensajero'

// Procesa los mensajes del cliente, lleguen por Chatwoot (Agent Bot) o directo por WhatsApp (Meta).

/** Lo que usamos del payload de Chatwoot (event = message_created). */
export interface EventoChatwoot {
  event?: string
  id?: number
  content?: string | null
  message_type?: string | number
  private?: boolean
  attachments?: unknown[]
  conversation?: { id?: number; status?: string }
}

export interface Dependencias {
  almacen: Almacen
  mensajero: Mensajero
  carpetaPublica: string
  /** Asesor que firma las cotizaciones del bot. Sin él, se usan los datos de la empresa. */
  ejecutivo?: Ejecutivo
  registrarError?: (mensaje: string) => void
}

/** Solo mensajes entrantes del cliente, públicos, en conversaciones que atiende el bot ("pending"). */
export function debeProcesarse(evento: EventoChatwoot): evento is EventoChatwoot & { id: number; conversation: { id: number } } {
  return (
    evento.event === 'message_created' &&
    (evento.message_type === 'incoming' || evento.message_type === 0) &&
    !evento.private &&
    typeof evento.id === 'number' &&
    typeof evento.conversation?.id === 'number' &&
    (evento.conversation.status === undefined || evento.conversation.status === 'pending')
  )
}

async function conReintento(tarea: () => Promise<void>) {
  try {
    await tarea()
  } catch {
    await tarea()
  }
}

/** En los registros: ids largos (teléfonos de WhatsApp) solo con los últimos 4 dígitos. */
export function etiquetaConversacion(conversacionId: number): string {
  const texto = String(conversacionId)
  return texto.length > 6 ? `…${texto.slice(-4)}` : texto
}

/** Adaptador de Chatwoot: filtra el evento y lo procesa como mensaje. */
export async function procesarEvento(evento: EventoChatwoot, deps: Dependencias): Promise<void> {
  if (!debeProcesarse(evento)) return
  await procesarMensaje({ id: `cw:${evento.id}`, conversacionId: evento.conversation.id, texto: evento.content ?? '' }, deps)
}

export async function procesarMensaje(mensaje: MensajeEntrante, deps: Dependencias): Promise<void> {
  const { almacen, mensajero } = deps
  if (!almacen.marcarProcesado(mensaje.id)) return // el canal reintentó un mensaje ya atendido

  const conversacionId = mensaje.conversacionId
  const texto = mensaje.texto.trim()
  if (!texto) {
    await mensajero.enviarTexto(conversacionId, 'Por ahora solo entiendo mensajes de texto. Escríbeme los productos y cantidades.')
    return
  }

  try {
    const { borrador, acciones } = responder(almacen.leerBorrador(conversacionId), texto)
    if (borrador) almacen.guardarBorrador(conversacionId, borrador)
    else almacen.borrarBorrador(conversacionId)

    for (const accion of acciones) {
      if (accion.tipo === 'texto') {
        await mensajero.enviarTexto(conversacionId, accion.texto)
      } else if (accion.tipo === 'humano') {
        await mensajero.enviarTexto(conversacionId, accion.texto)
        await mensajero.pasarAHumano(conversacionId, accion.motivo)
      } else if (borrador) {
        const generada = await generarCotizacion(borrador, almacen, deps.carpetaPublica, deps.ejecutivo)
        await conReintento(() => mensajero.enviarPdf(conversacionId, generada.pie, generada.pdf, generada.nombreArchivo))
        const { totales } = generada.cotizacion
        almacen.registrarCotizacion({
          numero: generada.cotizacion.numero,
          fecha: generada.cotizacion.fecha,
          empresaId: generada.cotizacion.empresa.id,
          subtotalCentavos: totales.subtotalCentavos,
          descuentoCentavos: totales.descuentoCentavos,
          ivaCentavos: totales.ivaCentavos,
          totalCentavos: totales.totalCentavos,
          conversacionId,
        })
        almacen.borrarBorrador(conversacionId)
      }
    }
  } catch (error) {
    // Sin datos del cliente en el registro: solo el tipo de error.
    deps.registrarError?.(`Conversación ${etiquetaConversacion(conversacionId)}: ${error instanceof Error ? error.message : 'error desconocido'}`)
    try {
      await mensajero.enviarTexto(conversacionId, 'Tuve un problema al preparar tu cotización. Te comunico con un asesor.')
      await mensajero.pasarAHumano(conversacionId, 'Error del bot al procesar el mensaje; revisar los registros del servidor.')
    } catch {
      deps.registrarError?.(`Conversación ${etiquetaConversacion(conversacionId)}: tampoco se pudo pasar a humano`)
    }
  }
}

/** Procesa los eventos de una misma conversación en orden, uno a la vez (cola en memoria). */
export function crearCola() {
  const colas = new Map<number, Promise<void>>()
  return (conversacionId: number, tarea: () => Promise<void>) => {
    const anterior = colas.get(conversacionId) ?? Promise.resolve()
    const siguiente = anterior.then(tarea, tarea).catch(() => {})
    colas.set(conversacionId, siguiente)
    void siguiente.then(() => {
      if (colas.get(conversacionId) === siguiente) colas.delete(conversacionId)
    })
  }
}
