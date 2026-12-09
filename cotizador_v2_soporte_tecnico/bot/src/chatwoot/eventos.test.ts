import { describe, expect, it } from 'vitest'
import { cambioDeEstado, mensajeDelCliente } from './eventos.ts'
import { calcularFirma, firmaValida } from './firma.ts'

const base = {
  event: 'message_created',
  id: 10,
  content: 'la pantalla no prende',
  message_type: 'incoming',
  private: false,
  attachments: [],
  inbox: { id: 4 },
  conversation: { id: 7, status: 'pending' },
}

describe('mensajeDelCliente', () => {
  it('toma los mensajes entrantes de conversaciones que atiende el bot', () => {
    expect(mensajeDelCliente(base)).toEqual({ id: 10, conversacionId: 7, inboxId: 4, texto: 'la pantalla no prende', adjuntos: 0 })
  })
  it('ignora salientes, notas privadas y conversaciones de un asesor', () => {
    expect(mensajeDelCliente({ ...base, message_type: 'outgoing' })).toBeNull()
    expect(mensajeDelCliente({ ...base, private: true })).toBeNull()
    expect(mensajeDelCliente({ ...base, conversation: { id: 7, status: 'open' } })).toBeNull()
    expect(mensajeDelCliente({ ...base, event: 'message_updated' })).toBeNull()
  })
  it('cuenta los adjuntos', () => {
    expect(mensajeDelCliente({ ...base, content: null, attachments: [{}, {}] })?.adjuntos).toBe(2)
  })
})

describe('cambioDeEstado', () => {
  it('lee la conversación y su estado nuevo', () => {
    expect(cambioDeEstado({ event: 'conversation_status_changed', id: 7, status: 'resolved' })).toEqual({
      conversacionId: 7,
      estado: 'resolved',
    })
    expect(cambioDeEstado(base)).toBeNull()
  })
})

describe('firma del webhook', () => {
  const secreto = 'secreto-de-prueba'
  const cuerpo = '{"event":"message_created"}'
  const ahora = 1_800_000_000
  it('acepta la firma correcta y rechaza cambios o timestamps viejos', () => {
    const firma = calcularFirma(secreto, String(ahora), cuerpo)
    expect(firmaValida(secreto, cuerpo, firma, String(ahora), ahora)).toBe(true)
    expect(firmaValida(secreto, cuerpo + ' ', firma, String(ahora), ahora)).toBe(false)
    expect(firmaValida(secreto, cuerpo, firma, String(ahora), ahora + 600)).toBe(false)
  })
})
