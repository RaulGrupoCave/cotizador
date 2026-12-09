// Lo que el bot usa de los webhooks que Chatwoot envía al Agent Bot.

import type { MensajeEntrante } from '../conversacion/tipos.ts'

export interface EventoChatwoot {
  event?: string
  // message_created: id del mensaje. Eventos de conversación: id de la conversación.
  id?: number
  status?: string
  content?: string | null
  message_type?: string | number
  private?: boolean
  attachments?: unknown[]
  inbox?: { id?: number }
  inbox_id?: number
  conversation?: { id?: number; status?: string; inbox_id?: number }
}

// Mensaje público del cliente en una conversación que atiende el bot ("pending").
// Se ignoran los salientes, las notas privadas, los del propio bot y las conversaciones
// que tiene un asesor ("open").
export function mensajeDelCliente(evento: EventoChatwoot): MensajeEntrante | null {
  if (evento.event !== 'message_created') return null
  if (evento.message_type !== 'incoming' && evento.message_type !== 0) return null
  if (evento.private) return null
  const conversacion = evento.conversation
  if (typeof evento.id !== 'number' || typeof conversacion?.id !== 'number') return null
  if (conversacion.status !== undefined && conversacion.status !== 'pending') return null
  const inboxId = evento.inbox?.id ?? conversacion.inbox_id
  if (typeof inboxId !== 'number') return null
  return {
    id: evento.id,
    conversacionId: conversacion.id,
    inboxId,
    texto: evento.content ?? '',
    adjuntos: Array.isArray(evento.attachments) ? evento.attachments.length : 0,
  }
}

// Cambio de estado de una conversación (por ejemplo, un asesor la resolvió).
export function cambioDeEstado(evento: EventoChatwoot): { conversacionId: number; estado: string } | null {
  if (evento.event !== 'conversation_status_changed' && evento.event !== 'conversation_resolved') return null
  if (typeof evento.id !== 'number' || typeof evento.status !== 'string') return null
  return { conversacionId: evento.id, estado: evento.status }
}

// Conversación a la que pertenece el evento (para la cola).
export function conversacionDelEvento(evento: EventoChatwoot): number | null {
  if (evento.event === 'message_created') return evento.conversation?.id ?? null
  return cambioDeEstado(evento)?.conversacionId ?? null
}
