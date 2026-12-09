// Cliente mínimo de la API de Chatwoot, con el token del Agent Bot "Soporte".
// Basado en servidor/chatwoot.ts de la v1 (rama docs/plan-chatwoot).

import type { ConfigChatwoot } from '../config.ts'
import type { Mensajero } from '../conversacion/tipos.ts'

export function crearClienteChatwoot({ url, cuentaId, tokenBot }: ConfigChatwoot): Mensajero {
  const base = `${url}/api/v1/accounts/${cuentaId}/conversations`

  async function llamar(ruta: string, cuerpo: object) {
    const respuesta = await fetch(`${base}${ruta}`, {
      method: 'POST',
      headers: { api_access_token: tokenBot, 'Content-Type': 'application/json' },
      body: JSON.stringify(cuerpo),
      signal: AbortSignal.timeout(20_000),
    })
    if (!respuesta.ok) {
      // Solo el estado HTTP: la respuesta podría traer datos del cliente.
      throw new Error(`Chatwoot respondió ${respuesta.status} en ${ruta.replace(/\d+/g, ':id')}`)
    }
  }

  const mensaje = (conversacionId: number, contenido: string, privado: boolean) =>
    llamar(`/${conversacionId}/messages`, { content: contenido, message_type: 'outgoing', private: privado })

  return {
    enviarTexto: (conversacionId, texto) => mensaje(conversacionId, texto, false),
    notaPrivada: (conversacionId, texto) => mensaje(conversacionId, texto, true),
    cambiarEstado: (conversacionId, estado) => llamar(`/${conversacionId}/toggle_status`, { status: estado }),
  }
}
