// Lo que el bot necesita de un canal de mensajería (Chatwoot o WhatsApp directo con Meta).

export interface Mensajero {
  enviarTexto(conversacionId: number, texto: string): Promise<void>
  enviarPdf(conversacionId: number, texto: string, pdf: Uint8Array, nombreArchivo: string): Promise<void>
  /** Avisa que la conversación necesita un asesor (en Chatwoot: estado "open" + nota privada con el motivo). */
  pasarAHumano(conversacionId: number, motivo: string): Promise<void>
}

/** Un mensaje de texto del cliente, ya sin los detalles del canal. */
export interface MensajeEntrante {
  /** Id único del mensaje en el canal, con prefijo del canal ("cw:123", "wa:wamid…"), para no procesarlo dos veces. */
  id: string
  conversacionId: number
  /**
   * Quién escribe, para recordar sus datos de asesor entre conversaciones ("cw:<contacto>" en Chatwoot).
   * Sin él se usa la conversación (en WhatsApp directo la conversación ya es el número).
   */
  contactoId?: string
  /** Texto del mensaje; vacío si el cliente mandó otra cosa (foto, audio, ubicación…). */
  texto: string
}
