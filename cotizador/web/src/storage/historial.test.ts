import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CotizacionGuardada } from '@cotizador/nucleo/domain/historial'

const cotizacion = (id: string, observacion = '') => ({ id, observacion }) as CotizacionGuardada

const responder = (estado: number, cuerpo: object) => new Response(JSON.stringify(cuerpo), { status: estado })
/** Servidor de prueba que acepta todo. */
const aceptar = async (_url: string, opciones: RequestInit) =>
  responder(200, { registrada: (JSON.parse(String(opciones.body)) as CotizacionGuardada).id })

let guardado: Map<string, string>
const pendientes = () => JSON.parse(guardado.get('cotizador.historialPendiente') ?? '[]') as CotizacionGuardada[]

async function cargar(servidor: (url: string, opciones: RequestInit) => Promise<Response>) {
  const fetchFalso = vi.fn(servidor)
  vi.stubGlobal('fetch', fetchFalso)
  vi.resetModules()
  return { ...(await import('./historial')), fetchFalso }
}

beforeEach(() => {
  guardado = new Map()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => guardado.get(k) ?? null,
    setItem: (k: string, v: string) => void guardado.set(k, v),
  })
})

describe('cotizaciones pendientes de subir al historial', () => {
  it('sin clave quedan en el dispositivo y se suben al ponerla', async () => {
    const h = await cargar(aceptar)
    h.registrarEnHistorial(cotizacion('a'))
    h.registrarEnHistorial(cotizacion('b'))
    await vi.waitFor(() => expect(pendientes()).toHaveLength(2))
    expect(h.fetchFalso).not.toHaveBeenCalled()

    h.guardarClaveHistorial('clave-de-prueba-123')
    await h.subirPendientes()
    await vi.waitFor(() => expect(pendientes()).toEqual([]))
    expect(h.fetchFalso.mock.calls[0][1].headers).toMatchObject({ Authorization: 'Bearer clave-de-prueba-123' })
  })

  it('no se pierden si el servidor falla o si contesta otra cosa que no es la API', async () => {
    for (const servidor of [
      async () => Promise.reject(new TypeError('sin red')),
      async () => responder(500, { error: 'x' }),
      async () => responder(200, {}),
      async () => new Response('<!doctype html>', { status: 200 }),
    ]) {
      guardado.clear()
      const h = await cargar(servidor)
      h.guardarClaveHistorial('clave-de-prueba-123')
      h.registrarEnHistorial(cotizacion('a'))
      await vi.waitFor(() => expect(h.fetchFalso).toHaveBeenCalled())
      await new Promise((r) => setTimeout(r, 5))
      expect(pendientes()).toHaveLength(1)
    }
  })

  it('si se edita mientras se sube, también sube la versión nueva', async () => {
    let soltar = () => {}
    const h = await cargar(async (url, opciones) => {
      await new Promise<void>((r) => (soltar = r))
      return aceptar(url, opciones)
    })
    h.guardarClaveHistorial('clave-de-prueba-123')
    h.registrarEnHistorial(cotizacion('a', 'primera'))
    h.registrarEnHistorial(cotizacion('a', 'corregida'))
    soltar()
    await vi.waitFor(() => expect(h.fetchFalso).toHaveBeenCalledTimes(2))
    expect(pendientes()).toEqual([cotizacion('a', 'corregida')])
    soltar()
    await vi.waitFor(() => expect(pendientes()).toEqual([]))
    expect(JSON.parse(String(h.fetchFalso.mock.calls[1][1].body))).toEqual(cotizacion('a', 'corregida'))
  })

  it('una rechazada no impide subir las demás', async () => {
    const h = await cargar(async (url, opciones) =>
      String(opciones.body).includes('mala') ? responder(400, { error: 'inválida' }) : aceptar(url, opciones),
    )
    h.registrarEnHistorial(cotizacion('mala'))
    h.registrarEnHistorial(cotizacion('b'))
    h.guardarClaveHistorial('clave-de-prueba-123')
    await h.subirPendientes()
    await vi.waitFor(() => expect(pendientes()).toEqual([cotizacion('mala')]))
  })
})
