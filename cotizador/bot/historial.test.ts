import { describe, expect, it } from 'vitest'
import { buscarEmpresa } from '@cotizador/nucleo/config/empresas'
import { armarCotizacion } from '@cotizador/nucleo/domain/cotizacion'
import {
  abrirGuardada,
  guardarComo,
  leerCotizacionWeb,
  type CotizacionGuardada,
  type ResumenCotizacion,
} from '@cotizador/nucleo/domain/historial'
import { abrirAlmacen } from './almacen'
import { atenderHistorial, RUTA_HISTORIAL } from './historial'

// Datos de prueba ficticios (nunca datos reales de clientes).
const CLAVE = 'clave-de-prueba-123456'
const ID = 'a'.repeat(32)

const lista = (numero: string, fecha: string) =>
  armarCotizacion({
    numero,
    fecha: new Date(fecha),
    fechaEmision: new Date('2026-12-10T17:00:00Z'),
    empresa: buscarEmpresa('duoprint')!,
    cliente: { nombre: 'Cliente Prueba', identificacion: '1710034065001', direccion: 'Quito', telefono: '0991234567' },
    items: [
      { producto: { codigo: 'A', nombre: 'Letrero', unidad: 'm²', precioCentavos: 10000, gravaIva: true }, cantidad: 2.5, descripcion: 'Rojo' },
      { producto: { codigo: 'B', nombre: 'Libro', unidad: 'unidad', precioCentavos: 1000, gravaIva: false }, cantidad: 1 },
    ],
    ivaPorcentaje: 15,
    precioEspecialCentavos: 20000,
    ejecutivo: { nombre: 'Asesor Prueba', correo: 'asesor@prueba.ec', telefono: '0999999999' },
    formaPago: '50 % anticipo',
    observacion: 'Entrega en 5 días',
    terminos: 'Garantía de 1 año',
  })

const web = (cambios: Partial<CotizacionGuardada> = {}): CotizacionGuardada => ({
  ...guardarComo('web', ID, lista('DP-000001', '2026-12-14T15:00:00Z')),
  ...cambios,
})

function preparar() {
  const almacen = abrirAlmacen(':memory:')
  const pedir = (metodo: string, ruta = '', dato?: unknown, autorizacion = `Bearer ${CLAVE}`) =>
    atenderHistorial(
      { metodo, ruta: RUTA_HISTORIAL + ruta, autorizacion, leerCuerpo: async () => Buffer.from(JSON.stringify(dato)) },
      { almacen, clave: CLAVE, chatwoot: { url: 'https://chat.prueba.ec', cuentaId: '1' } },
    )
  return { almacen, pedir }
}

describe('historial común (bot y web)', () => {
  it('exige la clave, y sin clave configurada queda desactivado', async () => {
    const { almacen, pedir } = preparar()
    expect((await pedir('GET', '', undefined, 'Bearer otra')).estado).toBe(401)
    expect((await pedir('POST', '', web(), '')).estado).toBe(401)
    expect(almacen.listarCotizaciones()).toEqual([])
    const r = await atenderHistorial(
      { metodo: 'GET', ruta: RUTA_HISTORIAL, autorizacion: 'Bearer ', leerCuerpo: async () => null },
      { almacen, clave: undefined },
    )
    expect(r.estado).toBe(503)
  })

  it('lista juntas las del bot y las de la web, la más nueva primero', async () => {
    const { almacen, pedir } = preparar()
    almacen.registrarCotizacion(lista('DP-B-000001', '2026-12-14T14:00:00Z'), { conversacionId: 77, contacto: 'cw:9' })
    almacen.registrarCotizacion(lista('DP-B-000002', '2026-12-14T16:00:00Z'), { conversacionId: 78, contacto: 'cw:9' })
    expect((await pedir('POST', '', web())).estado).toBe(200)
    // Otro dispositivo con el mismo número: no se pisan.
    expect((await pedir('POST', '', web({ id: 'b'.repeat(32), fecha: '2026-12-14T13:00:00.000Z' }))).estado).toBe(200)

    const { cotizaciones } = (await pedir('GET')).cuerpo as { cotizaciones: ResumenCotizacion[] }
    expect(cotizaciones.map((c) => [c.numero, c.origen])).toEqual([
      ['DP-B-000002', 'bot'],
      ['DP-000001', 'web'],
      ['DP-B-000001', 'bot'],
      ['DP-000001', 'web'],
    ])
    expect(cotizaciones[0]).toMatchObject({ cliente: 'Cliente Prueba', vendedor: 'Asesor Prueba', totalCentavos: web().totalCentavos })
  })

  it('el detalle permite volver a armar la misma hoja, también en las del bot', async () => {
    const { almacen, pedir } = preparar()
    const original = lista('DP-B-000001', '2026-12-14T14:00:00Z')
    almacen.registrarCotizacion(original, { conversacionId: 77, contacto: 'cw:9' })
    almacen.registrarCotizacion(lista('DP-B-000002', '2026-12-14T14:00:00Z'), { conversacionId: 593999999999, contacto: 'wa:593999999999' })
    await pedir('POST', '', web())

    const delBot = (await pedir('GET', '/DP-B-000001')).cuerpo as { cotizacion: CotizacionGuardada; enlaceConversacion: string }
    expect(delBot.enlaceConversacion).toBe('https://chat.prueba.ec/app/accounts/1/conversations/77')
    const abierta = abrirGuardada(delBot.cotizacion)!
    expect(abierta).toEqual({ ...original, totales: abierta.totales })
    expect(original.totales).toMatchObject(abierta.totales)

    // Por Meta directo el id de la conversación es el teléfono: no sale del servidor.
    expect(JSON.stringify((await pedir('GET', '/DP-B-000002')).cuerpo)).not.toContain('593999999999')
    expect((await pedir('GET', `/${ID}`)).cuerpo).toEqual({ cotizacion: web(), enlaceConversacion: null })
    expect((await pedir('GET', '/NO-EXISTE')).estado).toBe(404)
  })

  it('al editar y volver a generar muestra la última versión, y un reintento no duplica', async () => {
    const { almacen, pedir } = preparar()
    await pedir('POST', '', web())
    await pedir('POST', '', web())
    await pedir('POST', '', web({ observacion: 'Corregida' }))
    expect(almacen.listarCotizaciones()).toHaveLength(1)
    expect(almacen.leerCotizacion(ID)?.observacion).toBe('Corregida')
  })

  it('rechaza cotizaciones de la web mal formadas y descarta campos desconocidos', async () => {
    const { pedir } = preparar()
    const malas = [
      null,
      [],
      {},
      web({ id: 'DP-B-000001' }),
      web({ numero: 'DP-B-000009' }),
      web({ totalCentavos: 1 }),
      web({ productos: [] }),
      web({ fecha: 'ayer' }),
      web({ cliente: null }),
    ]
    for (const mala of malas) expect((await pedir('POST', '', mala)).estado).toBe(400)
    expect(leerCotizacionWeb({ ...web(), origen: 'bot', extra: 1 })).toEqual(web())
  })

  it('una cotización antigua sin datos guardados no se puede volver a armar', () => {
    expect(abrirGuardada({ ...web(), cliente: null, productos: [] })).toBeNull()
  })
})
