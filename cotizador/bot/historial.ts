import { leerCotizacionWeb, type CotizacionGuardada, type DetalleCotizacion } from '@cotizador/nucleo/domain/historial'
import type { Almacen, CotizacionRegistrada } from './almacen'
import type { ConfigChatwoot } from './config'
import { mismoTexto } from './firma'

// API del historial para la página web: lista y detalle de todas las cotizaciones, y registro de las
// que se hacen en la web. Siempre con la clave (CLAVE_HISTORIAL): trae datos de clientes.

export const RUTA_HISTORIAL = '/api/cotizaciones'

export interface PeticionHistorial {
  metodo: string
  ruta: string
  /** Cabecera Authorization: "Bearer <clave>". */
  autorizacion: string | undefined
  /** Solo se llama si la clave es correcta. `null` = inválido o muy grande. */
  leerCuerpo: () => Promise<Buffer | null>
}

interface Dependencias {
  almacen: Almacen
  clave: string | undefined
  chatwoot?: Pick<ConfigChatwoot, 'url' | 'cuentaId'>
}

interface Respuesta {
  estado: number
  cuerpo: object
}

/** Enlace a la conversación, solo si entró por Chatwoot (en Meta directo el id es el teléfono). */
function enlaceConversacion(c: CotizacionRegistrada, chatwoot: Dependencias['chatwoot']): string | null {
  if (!chatwoot || c.conversacionId === null || !c.contacto || c.contacto.startsWith('wa:')) return null
  return `${chatwoot.url}/app/accounts/${chatwoot.cuentaId}/conversations/${c.conversacionId}`
}

/** El contacto y el id de conversación pueden ser un teléfono: no salen del servidor. */
function sinContacto(registro: CotizacionRegistrada): CotizacionGuardada {
  const copia: Partial<CotizacionRegistrada> = { ...registro }
  delete copia.contacto
  delete copia.conversacionId
  return copia as CotizacionGuardada
}

export async function atenderHistorial(peticion: PeticionHistorial, { almacen, clave, chatwoot }: Dependencias): Promise<Respuesta> {
  if (!clave) return { estado: 503, cuerpo: { error: 'historial desactivado' } }
  if (!mismoTexto(peticion.autorizacion ?? '', `Bearer ${clave}`)) return { estado: 401, cuerpo: { error: 'clave incorrecta' } }

  const id = peticion.ruta.slice(RUTA_HISTORIAL.length + 1)

  if (peticion.metodo === 'GET') {
    if (!id) return { estado: 200, cuerpo: { cotizaciones: almacen.listarCotizaciones() } }
    const registro = almacen.leerCotizacion(id)
    if (!registro) return { estado: 404, cuerpo: { error: 'no encontrada' } }
    const detalle: DetalleCotizacion = { cotizacion: sinContacto(registro), enlaceConversacion: enlaceConversacion(registro, chatwoot) }
    return { estado: 200, cuerpo: detalle }
  }

  if (peticion.metodo === 'POST' && !id) {
    const cuerpo = await peticion.leerCuerpo()
    if (cuerpo === null) return { estado: 413, cuerpo: { error: 'cuerpo inválido o muy grande' } }
    let dato: unknown
    try {
      dato = JSON.parse(cuerpo.toString('utf8'))
    } catch {
      return { estado: 400, cuerpo: { error: 'JSON inválido' } }
    }
    const cotizacion = leerCotizacionWeb(dato)
    if (!cotizacion) return { estado: 400, cuerpo: { error: 'cotización inválida' } }
    almacen.registrarCotizacionWeb(cotizacion)
    return { estado: 200, cuerpo: { registrada: cotizacion.id } }
  }

  return { estado: 405, cuerpo: { error: 'método no permitido' } }
}
