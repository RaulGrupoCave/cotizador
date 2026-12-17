import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { leerPresentaciones, type PresentacionJson } from '@cotizador/nucleo/config/presentaciones/leerPresentaciones'
import { leerPresentacionesDeDisco } from '@cotizador/nucleo/disco'
import { responderConIA } from './agente'
import { abrirAlmacen } from './almacen'
import { procesarMensaje } from './bot'
import { NO_ENCONTRE_PRESENTACION, palabrasReservadas, responder, type Borrador, type Resultado } from './conversacion'
import type { Interprete } from './ia'
import type { Mensajero } from './mensajero'
import {
  cargarPresentaciones,
  confundibles,
  leerPedidoPresentacion,
  obtenerPresentaciones,
  presentacionPorId,
  usarPresentaciones,
} from './presentaciones'

const AHORA = new Date('2026-12-15T10:00:00-05:00')
const ASESOR = { nombre: 'Asesor Prueba', correo: 'asesor@prueba.ec' }

/** Id de la presentación enviada, o undefined si no mandó ninguna. */
const enviada = (r: Resultado) => r.acciones.find((a) => a.tipo === 'presentacion')?.presentacion.id
const textoDe = (r: Resultado) => r.acciones.map((a) => ('texto' in a ? a.texto : a.tipo)).join('\n')
const decir = (borrador: Borrador | null, mensaje: string) => responder(borrador, mensaje, ASESOR, AHORA)

const fila = (cambios: Partial<PresentacionJson> = {}): PresentacionJson => ({
  id: 1, titulo: 'Tótems Uno', categoria: null, ciudad: null, tipoMedio: null, descripcion: null,
  link: 'https://canva.link/x', estado: 'Activo', destacado: 'No', palabrasClave: null, alias: [], ...cambios,
})

/**
 * Presentaciones de prueba con los mismos títulos que el Excel y links inventados. Las pruebas de comportamiento
 * no usan presentaciones.json, porque el usuario corrige sus títulos y ciudades a mano.
 */
const FIJAS = leerPresentaciones(
  (
    [
      [1, 'Brochure general Duoprint sin Precios', 'Brochure', 'Todas', 'Si', 'brochure sin precios duoprint', ['brochure sin precios']],
      [2, 'Brochure general Duoprint con Precios', 'Brochure', 'Todas', 'Si', 'brochure con precios duoprint', ['brochure con precios']],
      [3, 'Temporada Playa', 'Presentacion', 'Salinas', 'Si', 'zona playa temporada', ['temporada playera']],
      [6, 'Brochure Techled con spec de cada producto + Casos de Exito', 'Brochure', null, 'No', 'pantallas techled', ['brochure techled']],
      [11, 'Tótems Village Plaza', 'Totems', 'Samborondon', 'No', 'totems village samborondon', ['totems village', 'totem village']],
      [12, 'Tótems Riocentro Sur', 'Totems', 'Guayaquil', 'No', 'totems riocentro sur', []],
      [13, 'Tótems Riocentro Norte', 'Totems', 'Guayaquil', 'No', 'totems riocentro norte', []],
      [16, 'Tótems P.S. Ambato', 'Totems', 'Ambato', 'No', 'totems ambato sierra', ['totems ambato']],
      [18, 'Tótems Riocentro Entre Ríos', 'Totems', 'Samborondon', 'No', 'totems riocentro samborondon', []],
      [19, 'Tótems Citymall', 'Totems', 'Guayaquil', 'No', 'totems citymall', []],
      [21, 'Tótems P.S. Manta', 'Totems', 'Manta', 'No', 'totems manta manabi', ['totems manta']],
      [23, 'Tótems Mall del Sur', 'Totems', 'Guayaquil', 'No', 'totems mall del sur', []],
      [30, 'Tótems Mall del Norte', 'Totems', 'Guayaquil', 'No', 'totems mall del norte', []],
      [43, 'Pantallas Mall del Sur', 'Pantallas', 'Guayaquil', 'No', 'mall del sur pantallas', ['pantallas mall sur']],
      [53, 'Catálogo Trade', 'Trade , Tradicional', 'Ecuador', 'No', 'trade marketing', ['trade']],
    ] as const
  ).map(([id, titulo, categoria, ciudad, destacado, palabrasClave, alias]) =>
    fila({
      id, titulo, categoria, ciudad, destacado, palabrasClave, alias: [...alias],
      descripcion: id === 11 ? 'Presentación tótems Village Plaza' : null,
      link: id === 3 ? ' https://canva.link/prueba-3' : `https://canva.link/prueba-${id}`,
    }),
  ),
)

const enProductos = (): Borrador => ({ paso: 'productos', empresaId: 'duoprint', items: [{ codigo: 'GD-002', cantidad: 2 }], cliente: {} })

describe('presentaciones.json (el archivo real)', () => {
  beforeAll(() => {
    cargarPresentaciones(palabrasReservadas())
  })

  it('se carga, y ningún título ni alias choca con un producto o una palabra del bot', () => {
    expect(obtenerPresentaciones().length).toBeGreaterThan(0)
  })

  it('los links quedan sin espacios; los títulos y las ciudades, como están en el archivo', () => {
    const crudas = new Map(leerPresentacionesDeDisco().map((p) => [p.id, p]))
    for (const p of obtenerPresentaciones()) {
      expect(p.link).toMatch(/^https:\/\/\S+$/)
      expect(p.titulo).toBe(crudas.get(p.id)!.titulo)
      expect(p.ciudad).toBe(crudas.get(p.id)!.ciudad)
    }
    expect(FIJAS.find((p) => p.id === 3)!.link).toBe('https://canva.link/prueba-3')
  })

  it('cada título y cada alias manda su presentación', () => {
    for (const p of obtenerPresentaciones()) {
      for (const forma of [p.titulo, ...p.alias]) {
        const r = decir(null, forma)
        expect(enviada(r), forma).toBe(p.id)
      }
    }
  })

  it('no arranca con datos rotos', () => {
    expect(() => leerPresentaciones([fila(), fila({ id: 2, titulo: 'Otra', alias: ['totems uno'] })])).toThrow('id 2: "totems uno" ya es el título')
    expect(() => leerPresentaciones([fila({ link: 'canva.link/x' })])).toThrow('id 1: el link no es válido')
    expect(() => leerPresentaciones([fila(), fila()])).toThrow('el id está repetido')
    expect(leerPresentaciones([fila(), fila({ id: 2, titulo: 'Inactiva', link: '', estado: 'Inactivo' })])).toHaveLength(1)
    const primera = obtenerPresentaciones()[0]
    expect(() => cargarPresentaciones([primera.titulo.toUpperCase()])).toThrow(`id ${primera.id}`)
  })
})

describe('pedir una presentación (sin IA)', () => {
  beforeEach(() => usarPresentaciones(FIJAS))

  it('sin importar mayúsculas, tildes, signos ni palabras de cortesía', () => {
    expect(enviada(decir(null, 'TOTEMS VILLAGE PLAZA.'))).toBe(11)
    expect(enviada(decir(null, 'pásame la presentación de los tótems del village porfa'))).toBe(11)
    expect(enviada(decir(null, 'link del brochure con precios'))).toBe(2)
  })

  it('manda el título, la descripción y el link en su propia línea', () => {
    const r = decir(null, 'Tótems Village Plaza')
    expect(r.acciones[0]).toMatchObject({
      tipo: 'presentacion',
      texto: '**Tótems Village Plaza**\nPresentación tótems Village Plaza\nhttps://canva.link/prueba-11',
      como: 'exacto',
    })
    expect(r.borrador).toBeNull()
  })

  it('busca por otras palabras cuando hay una sola que encaja', () => {
    const r = decir(null, 'presentación ambato tótems')
    expect(enviada(r)).toBe(16)
    expect(r.acciones[0]).toMatchObject({ como: 'busqueda' })
  })

  it('"brochure" solo no adivina: pregunta cuál', () => {
    const r = decir(null, 'mandame el brochure')
    expect(enviada(r)).toBeUndefined()
    expect(r.borrador?.presentacionesPendientes).toEqual(expect.arrayContaining([1, 2]))
    expect(textoDe(r)).toContain('Responde con el **número**')
  })

  it('el número elige de la lista solo en el mensaje siguiente', () => {
    const lista = decir(null, 'presentacion mall del sur')
    const ids = lista.borrador!.presentacionesPendientes!
    expect(ids).toEqual(expect.arrayContaining([23, 43]))
    const elegida = decir(lista.borrador, '2')
    expect(enviada(elegida)).toBe(ids[1])
    expect(elegida.acciones[0]).toMatchObject({ como: 'lista' })
    // Ya respondió: otro número es la empresa de la cotización.
    const otra = decir({ ...nuevaConLista(), presentacionesPendientes: undefined }, '2')
    expect(enviada(otra)).toBeUndefined()
    expect(otra.borrador?.empresaId).toBe('duoprint')
  })

  it('PRESENTACIONES muestra todas, numeradas, con las destacadas primero', () => {
    const r = decir(null, 'PRESENTACIONES')
    const ids = r.borrador!.presentacionesPendientes!
    expect(ids).toHaveLength(FIJAS.length)
    expect(ids.slice(0, 3)).toEqual([1, 2, 3])
    expect(textoDe(r)).toContain('**Destacadas**')
    expect(enviada(decir(r.borrador, '10'))).toBe(ids[9])
  })

  it('si no la encuentra, lo dice', () => {
    expect(textoDe(decir(null, 'presentacion de helicopteros'))).toContain(NO_ENCONTRE_PRESENTACION)
  })

  it('no cambia la cotización a medias y recuerda en qué iba', () => {
    const antes = enProductos()
    const r = decir(antes, 'tótems village')
    expect(enviada(r)).toBe(11)
    expect(r.borrador).toMatchObject({ paso: 'productos', items: antes.items })
    expect(textoDe(r)).toContain('Seguimos con tu cotización')
  })

  it('en los pasos de texto libre, una palabra suelta es la respuesta, no una presentación', () => {
    const observacion: Borrador = { ...enProductos(), paso: 'observacion' }
    const r = decir(observacion, 'trade')
    expect(enviada(r)).toBeUndefined()
    expect(r.borrador?.observacion).toBe('Trade')
    expect(enviada(decir(observacion, 'Catálogo Trade'))).toBe(53)
    expect(enviada(decir(observacion, 'link de tótems manta'))).toBe(21)
  })

  it('los datos del cliente no se toman como pedido de presentación', () => {
    expect(leerPedidoPresentacion('Brochure Express\n1710034065001\nQuito')).toBeNull()
  })
})

function nuevaConLista(): Borrador {
  return { paso: 'empresa', items: [], cliente: {} }
}

describe('parecidas: preguntar en vez de adivinar', () => {
  beforeEach(() => usarPresentaciones(FIJAS))

  it('con o sin precios, y el mismo lugar con otro medio', () => {
    const ids = (id: number, mensaje: string) => confundibles(presentacionPorId(id)!, mensaje).map((p) => p.id)
    expect(ids(2, 'brochure general duoprint')).toEqual([2, 1])
    expect(ids(2, 'brochure con precios')).toEqual([2])
    expect(ids(23, 'lo del mall del sur')).toEqual([23, 43])
    expect(ids(23, 'tótems del mall del sur')).toEqual([23])
  })
})

describe('pedir una presentación con IA', () => {
  beforeEach(() => usarPresentaciones(FIJAS))

  function ia(ids: number[] | null, segura = true) {
    const consulta = { modelo: 'prueba', paso: 'empresa' as const, milisegundos: 1, lectura: null }
    const leer = vi.fn<Interprete['leer']>(async () => ({ lectura: null, consulta }))
    const elegirPresentacion = vi.fn<NonNullable<Interprete['elegirPresentacion']>>(async () => ({
      eleccion: ids && { ids, segura },
      consulta,
    }))
    return { leer, elegirPresentacion }
  }
  const conIA = (interprete: Interprete, mensaje: string, borrador: Borrador | null = null) =>
    responderConIA(borrador, mensaje, ASESOR, interprete, undefined, AHORA)

  it('el título exacto no consulta la IA', async () => {
    const interprete = ia([1])
    expect(enviada(await conIA(interprete, 'Tótems Citymall'))).toBe(19)
    expect(interprete.elegirPresentacion).not.toHaveBeenCalled()
    expect(interprete.leer).not.toHaveBeenCalled()
  })

  it('con errores de escritura, la IA escoge y el link sale del JSON', async () => {
    const interprete = ia([11])
    const r = await conIA(interprete, 'link del vilage plasa')
    expect(enviada(r)).toBe(11)
    expect(r.acciones[0]).toMatchObject({ como: 'ia', texto: expect.stringContaining('https://canva.link/prueba-11') })
  })

  it('si la IA duda, o el mensaje no distingue con/sin precios, pregunta', async () => {
    const dudosa = await conIA(ia([12, 13], false), 'link de los totens del rio')
    expect(enviada(dudosa)).toBeUndefined()
    expect(dudosa.borrador?.presentacionesPendientes).toEqual([12, 13])

    const precios = await conIA(ia([2]), 'link del brochur jeneral')
    expect(enviada(precios)).toBeUndefined()
    expect(precios.borrador?.presentacionesPendientes).toEqual([2, 1])
  })

  it('un número que no está en la lista se descarta', async () => {
    expect(textoDe(await conIA(ia([999]), 'link de helicopteros'))).toContain(NO_ENCONTRE_PRESENTACION)
    expect(textoDe(await conIA(ia(null), 'link de helicopteros'))).toContain(NO_ENCONTRE_PRESENTACION)
  })
})

describe('historial de presentaciones enviadas', () => {
  beforeEach(() => usarPresentaciones(FIJAS))

  it('manda el link y registra quién lo pidió y cómo se encontró', async () => {
    const almacen = abrirAlmacen(':memory:')
    almacen.guardarAsesor('cw:7', ASESOR)
    const enviados: string[] = []
    const mensajero: Mensajero = {
      enviarTexto: async (_c, t) => void enviados.push(t),
      enviarPdf: async () => {},
      pasarAHumano: async () => {},
    }
    const deps = { almacen, mensajero, carpetaPublica: '' }
    await procesarMensaje({ id: 'cw:1', conversacionId: 5, contactoId: 'cw:7', texto: 'Tótems Mall del Norte' }, deps)
    expect(enviados[0]).toContain('https://canva.link/prueba-30')
    expect(almacen.listarPresentacionesEnviadas()).toEqual([
      expect.objectContaining({ conversacionId: 5, contacto: 'cw:7', vendedor: 'Asesor Prueba', presentacionId: 30, como: 'exacto', pedido: 'Tótems Mall del Norte' }),
    ])
    expect(almacen.leerBorrador(5)).toBeNull()
    almacen.cerrar()
  })
})
