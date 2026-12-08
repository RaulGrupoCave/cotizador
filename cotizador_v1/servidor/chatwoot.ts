// Cliente mínimo de la API de Chatwoot, autenticado con el token del Agent Bot.

import type { Mensajero } from './mensajero'

export type { Mensajero }

interface OpcionesChatwoot {
  url: string
  cuentaId: string
  token: string
}

export function crearClienteChatwoot({ url, cuentaId, token }: OpcionesChatwoot): Mensajero {
  const base = `${url}/api/v1/accounts/${cuentaId}/conversations`

  async function llamar(ruta: string, cuerpo: BodyInit, json: boolean) {
    const respuesta = await fetch(`${base}${ruta}`, {
      method: 'POST',
      headers: { api_access_token: token, ...(json ? { 'Content-Type': 'application/json' } : {}) },
      body: cuerpo,
      signal: AbortSignal.timeout(20_000),
    })
    if (!respuesta.ok) {
      // Solo el estado HTTP: la respuesta podría traer datos del cliente.
      throw new Error(`Chatwoot respondió ${respuesta.status} en ${ruta.replace(/\d+/g, ':id')}`)
    }
  }

  function mensaje(conversacionId: number, contenido: string, privado: boolean) {
    return llamar(
      `/${conversacionId}/messages`,
      JSON.stringify({ content: contenido, message_type: 'outgoing', private: privado }),
      true,
    )
  }

  return {
    enviarTexto: (conversacionId, texto) => mensaje(conversacionId, texto, false),

    async enviarPdf(conversacionId, texto, pdf, nombreArchivo) {
      const formulario = new FormData()
      formulario.append('content', texto)
      formulario.append('message_type', 'outgoing')
      formulario.append('private', 'false')
      formulario.append('attachments[]', new Blob([pdf as BlobPart], { type: 'application/pdf' }), nombreArchivo)
      await llamar(`/${conversacionId}/messages`, formulario, false)
    },

    async pasarAHumano(conversacionId, motivo) {
      await llamar(`/${conversacionId}/toggle_status`, JSON.stringify({ status: 'open' }), true)
      await mensaje(conversacionId, `Bot: ${motivo}`, true)
    },
  }
}
