import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CARPETA_PUBLICA } from '@cotizador/nucleo/disco'
import { responderConIA } from './agente'
import { abrirAlmacen } from './almacen'
import { procesarMensaje } from './bot'
import { responder, type Borrador, type Resultado } from './conversacion'
import { crearInterpreteIA, taparDatos, type Interprete, type Lectura } from './ia'

// Datos de prueba ficticios (nunca datos reales de clientes).
const RUC = '1710034065001'
const ASESOR = { nombre: 'Asesor Prueba', correo: 'asesor@prueba.ec' }
const AHORA = new Date('2026-12-14T15:00:00-05:00')

type Parcial = Partial<Omit<Lectura, 'cliente' | 'productos'>> & {
  cliente?: Partial<Lectura['cliente']>
  productos?: Partial<Lectura['productos'][number]>[]
}

function lectura({ cliente, productos, ...resto }: Parcial = {}): Lectura {
  return {
    accion: 'datos',
    forma_pago: '',
    observacion: '',
    terminos: '',
    fecha_emision: '',
    valida_hasta: '',
    borrar: [],
    ...resto,
    cliente: { nombre: '', identificacion: '', direccion: '', telefono: '', correo: '', ...cliente },
    productos: (productos ?? []).map((p) => ({ operacion: 'agregar', texto: '', codigos: [], cantidad: 0, descripcion: '', ...p })),
  }
}

/** IA simulada: contesta siempre lo mismo. `null` = la IA falló. */
function ia(respuesta: Parcial | null) {
  const leer = vi.fn<Interprete['leer']>(async (borrador) => {
    const l = respuesta && lectura(respuesta)
    return { lectura: l, consulta: { modelo: 'prueba', paso: borrador.paso, milisegundos: 1, lectura: l, error: l ? undefined : 'caída' } }
  })
  return { leer }
}

const decir = (borrador: Borrador | null, mensaje: string, interprete: Interprete) =>
  responderConIA(borrador, mensaje, ASESOR, interprete, undefined, AHORA)
const textoDe = (r: Resultado) => r.acciones.map((a) => ('texto' in a ? a.texto : a.tipo)).join('\n')

const base = (cambios: Partial<Borrador> = {}): Borrador => ({ paso: 'productos', empresaId: 'duocell', items: [], cliente: {}, ...cambios })
const CLIENTE = { nombre: 'Juan Prueba', identificacion: '9999999999999', direccion: 'Quito' }
const enResumen = () => base({ paso: 'confirmar', cliente: CLIENTE, items: [{ codigo: 'GD-003', cantidad: 2 }, { codigo: 'GD-013', cantidad: 1 }] })

describe('datos que no salen del servidor', () => {
  it('tapa cédulas, RUC, teléfonos y correos, y los repone', () => {
    const mensaje = `Comercial de Prueba ruc ${RUC}, cel 099 123 4567, +593 99 123 4567, ced 171003406-5, compras@prueba.ec.`
    const { tapado, reponer } = taparDatos(mensaje)
    expect(tapado).toBe('Comercial de Prueba ruc [RUC_1], cel [TELEFONO_1], [TELEFONO_2], ced [CEDULA_1], [CORREO_1].')
    expect(reponer(tapado)).toBe(mensaje)
    expect(reponer('x [RUC_9]')).toBe('x')
  })

  it('no toca cantidades, medidas, códigos ni fechas', () => {
    for (const m of ['2 pantallas 55 y 3 soportes', '100 100 200 300', 'GD-005 x 4', 'panel 0.96 x 0.96, 12', 'válida hasta 20/01/2027', '20-01-2027', '0991234567 2 pantallas']) {
      expect(taparDatos(m).tapado).toBe(m.replace('0991234567', '[TELEFONO_1]'))
    }
  })

  afterEach(() => vi.unstubAllGlobals())
  const apiFalsa = (respuesta: Lectura) =>
    vi.fn<typeof fetch>(async () =>
      Response.json({
        id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-haiku-5-5', stop_reason: 'end_turn', stop_sequence: null,
        content: [{ type: 'text', text: JSON.stringify(respuesta) }], usage: { input_tokens: 1, output_tokens: 1 },
      }),
    )

  it('si la IA copia la etiqueta junto a la marca, guarda solo el dato', async () => {
    vi.stubGlobal('fetch', apiFalsa(lectura({ cliente: { identificacion: 'ruc [RUC_1]', telefono: 'cel [TELEFONO_1]', correo: 'correo: [CORREO_1]' } })))
    const interprete = crearInterpreteIA({ clave: 'clave-de-prueba', modelo: 'claude-haiku-5-5' })
    const r = await decir(base(), `ruc ${RUC} cel 0991234567 correo: compras@prueba.ec`, interprete)
    expect(r.borrador?.cliente).toEqual({ identificacion: RUC, telefono: '0991234567', correo: 'compras@prueba.ec' })
  })

  it('la petición a la API lleva las marcas y la lista de productos, sin los datos ni los precios', async () => {
    const respuesta = lectura({ cliente: { nombre: 'Comercial de Prueba', identificacion: '[RUC_1]', correo: '[CORREO_1]' } })
    const fetchFalso = apiFalsa(respuesta)
    vi.stubGlobal('fetch', fetchFalso)
    const interprete = crearInterpreteIA({ clave: 'clave-de-prueba', modelo: 'claude-haiku-5-5' })
    const r = await interprete.leer(base(), `Para Comercial de Prueba ${RUC} compras@prueba.ec`, AHORA)

    const cuerpo = String(fetchFalso.mock.calls[0][1]?.body)
    expect(cuerpo).toContain('[RUC_1]')
    expect(cuerpo).toContain('GD-003 Servicio de Instalación')
    expect(cuerpo).not.toContain(RUC)
    expect(cuerpo).not.toContain('compras@')
    expect(cuerpo).not.toContain('250')
    expect(r.lectura?.cliente).toMatchObject({ identificacion: RUC, correo: 'compras@prueba.ec' })
    expect(JSON.stringify(r.consulta)).not.toContain(RUC) // lo que queda guardado va con las marcas
  })
})

describe('todo en un solo mensaje', () => {
  const MENSAJE = `duocell 2 instalaciones y una visita tecnica para Comercial de Prueba ruc ${RUC} quito av amazonas, credito 30 dias, entrega en 5 dias`
  const LECTURA: Parcial = {
    productos: [
      { texto: '2 instalaciones', codigos: ['GD-003'], cantidad: 2 },
      { texto: 'una visita tecnica', codigos: ['GD-013'], cantidad: 1 },
    ],
    cliente: { nombre: 'Comercial de Prueba', identificacion: RUC, direccion: 'quito av amazonas' },
    forma_pago: 'Crédito 30 días',
    observacion: 'entrega en 5 dias',
  }

  it('va directo al resumen y el SÍ genera el PDF sin consultar a la IA', async () => {
    const interprete = ia(LECTURA)
    const r = await decir(null, MENSAJE, interprete)
    expect(r.borrador).toMatchObject({
      paso: 'confirmar',
      empresaId: 'duocell',
      items: [{ codigo: 'GD-003', cantidad: 2 }, { codigo: 'GD-013', cantidad: 1 }],
      cliente: { nombre: 'Comercial de Prueba', identificacion: RUC, direccion: 'quito av amazonas' },
      formaPago: 'Crédito 30 días',
      observacion: 'entrega en 5 dias',
    })
    expect(textoDe(r)).toContain('$632,50') // (2 × 250 + 50) + IVA 15 %: lo calcula el código
    expect(await decir(r.borrador, 'Sí', interprete)).toMatchObject({ acciones: [{ tipo: 'generar' }] })
    expect(interprete.leer).toHaveBeenCalledTimes(1)
  })

  it('sin la empresa, guarda el mensaje y lo lee apenas se elige', async () => {
    const interprete = ia(LECTURA)
    const primero = await decir(null, MENSAJE.replace('duocell ', ''), interprete)
    expect(primero.borrador?.paso).toBe('empresa')
    expect(interprete.leer).not.toHaveBeenCalled()
    const segundo = await decir(primero.borrador, '2', interprete)
    expect(segundo.borrador).toMatchObject({ paso: 'confirmar', empresaId: 'duoprint' })
    expect(interprete.leer.mock.calls[0][1]).toBe(MENSAJE.replace('duocell ', ''))
  })

  it('después del asesor nuevo también llega al resumen', async () => {
    const r = await responderConIA(null, MENSAJE, null, ia(LECTURA), undefined, AHORA)
    expect(r.borrador?.paso).toBe('asesorNombre')
  })

  it('pide solo lo que falta del cliente y no repite lo ya contestado', async () => {
    const r = await decir(base(), '1 visita para Juan Prueba, pago de contado', ia({
      productos: [{ texto: '1 visita', codigos: ['GD-013'], cantidad: 1 }],
      cliente: { nombre: 'Juan Prueba' },
      forma_pago: 'Contado',
    }))
    expect(r.borrador?.paso).toBe('productos')
    expect(textoDe(r)).toContain('Cliente: Juan Prueba')
    let b = r.borrador
    for (const m of ['sin descripción', 'no', 'no']) b = (await decir(b, m, ia(null))).borrador
    expect(b?.paso).toBe('cliente') // la forma de pago ya estaba
    const falta = await decir(b, 'es consumidor final', ia({ cliente: { identificacion: 'CONSUMIDOR FINAL' } }))
    expect(textoDe(falta)).toContain('Del cliente me falta **la dirección**')
    // Con un solo dato pendiente las reglas bastan, aunque la IA falle.
    expect((await decir(falta.borrador, 'Quito, Av. Amazonas', ia(null))).borrador).toMatchObject({
      paso: 'confirmar',
      cliente: { nombre: 'Juan Prueba', identificacion: '9999999999999', direccion: 'Quito, Av. Amazonas' },
    })
  })
})

describe('productos que pueden ser varios', () => {
  it('pregunta uno por uno y entiende la respuesta con palabras', async () => {
    const r = await decir(base(), '2 pantallas 55 y 3 soportes fijos', ia({
      productos: [
        { texto: '2 pantallas 55', codigos: ['GD-015', 'GD-080'], cantidad: 2 },
        { texto: '3 soportes fijos', codigos: ['GD-043', 'GD-045'], cantidad: 3 },
      ],
    }))
    expect(r.borrador?.paso).toBe('elegir')
    expect(textoDe(r)).toContain('Para "2 pantallas 55"')
    const exterior = await decir(r.borrador, 'la de exterior', ia({ productos: [{ texto: 'la de exterior', codigos: ['GD-080'] }] }))
    expect(exterior.borrador).toMatchObject({ paso: 'elegir', items: [{ codigo: 'GD-080', cantidad: 2 }] })
    expect(textoDe(exterior)).toContain('Para "3 soportes fijos"')
    const fin = await decir(exterior.borrador, '1', ia(null))
    expect(fin.borrador).toMatchObject({ paso: 'productos', items: [{ codigo: 'GD-080', cantidad: 2 }, { codigo: 'GD-043', cantidad: 3 }] })
  })
})

describe('correcciones', () => {
  it('cambia cantidades y quita productos desde el resumen', async () => {
    const r = await decir(enResumen(), 'cambia la instalación a 5 y quita la visita', ia({
      productos: [
        { operacion: 'cambiar_cantidad', texto: 'la instalación a 5', codigos: ['GD-003'], cantidad: 5 },
        { operacion: 'quitar', texto: 'la visita', codigos: ['GD-013'] },
      ],
    }))
    expect(r.borrador).toMatchObject({ paso: 'confirmar', items: [{ codigo: 'GD-003', cantidad: 5 }] })
    expect(textoDe(r)).toContain('Ahora son 5 × **Servicio de Instalación**.')
    expect(textoDe(r)).toContain('Resumen de la cotización')
  })

  it('si se queda sin productos vuelve a pedirlos, sin perder el cliente', async () => {
    const b = { ...enResumen(), items: [{ codigo: 'GD-013', cantidad: 1 }] }
    const r = await decir(b, 'quita la visita', ia({ productos: [{ operacion: 'quitar', texto: 'la visita', codigos: ['GD-013'] }] }))
    expect(r.borrador).toMatchObject({ paso: 'productos', items: [], cliente: CLIENTE })
  })

  it('cambia la forma de pago, la validez y quita la observación', async () => {
    const r = await decir({ ...enResumen(), observacion: 'algo' }, 'pago a 60 días, válida 15 días y sin la observación de antes', ia({
      forma_pago: 'Crédito 60 días',
      valida_hasta: '2026-12-29',
      borrar: ['observacion'],
    }))
    expect(r.borrador).toMatchObject({ formaPago: 'Crédito 60 días', fechas: { validaHasta: '2026-12-29' } })
    expect(r.borrador?.observacion).toBeUndefined()
  })
})

describe('la IA propone y el código valida', () => {
  it('descarta códigos que no existen, cantidades absurdas y datos que no están en el mensaje', async () => {
    const r = await decir(base(), '1 pizza para Juan', ia({
      productos: [{ texto: '1 pizza', codigos: ['GD-999'], cantidad: 1 }, { texto: 'visita', codigos: ['GD-013'], cantidad: -3 }],
      cliente: { nombre: 'Juan Inventado', identificacion: RUC, correo: 'juan@inventado.ec' },
    }))
    expect(r.borrador).toMatchObject({ items: [], cliente: {} })
    expect(textoDe(r)).toContain('No encontré "1 pizza"')
  })

  it('avisa si la cédula o la fecha no son válidas, y conserva lo que había', async () => {
    const r = await decir(enResumen(), 'el ruc es 1234567890 y válida hasta el 1 de enero de 2020', ia({
      cliente: { identificacion: '1234567890' },
      valida_hasta: '2020-01-01',
    }))
    expect(textoDe(r)).toContain('cédula no válida')
    expect(textoDe(r)).toContain('Fechas:')
    expect(r.borrador).toMatchObject({ paso: 'confirmar', cliente: CLIENTE })
    expect(r.borrador?.fechas).toBeUndefined()
  })

  it('nunca genera, cancela ni reinicia por su cuenta', async () => {
    for (const accion of ['cancelar', 'nueva', 'cambiar_empresa', 'nada', 'datos'] as const) {
      const r = await decir(enResumen(), 'bota eso y hazme otra', ia({ accion }))
      expect(r.acciones.every((a) => a.tipo === 'texto')).toBe(true)
      expect(r.borrador).toMatchObject({ paso: 'confirmar', items: enResumen().items })
    }
  })

  it('pasa a una persona cuando la pide, y no por nombrar a un vendedor', async () => {
    expect((await decir(base(), 'me puede atender alguien', ia({ accion: 'persona' }))).acciones[0].tipo).toBe('humano')
    const r = await decir(base(), 'soy el vendedor nuevo', ia({ accion: 'nada' }))
    expect(r.acciones[0].tipo).toBe('texto')
  })
})

describe('texto libre', () => {
  it('guarda la observación tal como se escribió, aunque nombre productos', async () => {
    const b = base({ paso: 'observacion', items: [{ codigo: 'GD-003', cantidad: 1 }] })
    const mensaje = 'Incluye la visita técnica.\nEntrega en 5 días.'
    const r = await decir(b, mensaje, ia({ productos: [{ texto: 'visita técnica', codigos: ['GD-013'], cantidad: 1 }], observacion: 'Entrega' }))
    expect(r.borrador).toMatchObject({ paso: 'terminos', observacion: mensaje, items: b.items })
  })

  it('si pide agregar un producto en ese paso, lo agrega y repite la pregunta', async () => {
    const b = base({ paso: 'observacion', items: [{ codigo: 'GD-003', cantidad: 1 }] })
    const r = await decir(b, 'espera, agrega 2 visitas', ia({ productos: [{ texto: '2 visitas', codigos: ['GD-013'], cantidad: 2 }] }))
    expect(r.borrador).toMatchObject({ paso: 'observacion', items: [{ codigo: 'GD-003' }, { codigo: 'GD-013', cantidad: 2 }] })
    expect(r.borrador?.observacion).toBeUndefined()
  })
})

describe('sin la IA el bot sigue funcionando', () => {
  it('si falla, responde igual que las reglas', async () => {
    const r = await decir(base(), '2 servicios de instalación', ia(null))
    expect(r.borrador?.items).toEqual([{ codigo: 'GD-003', cantidad: 2 }])
    expect(textoDe(r)).toBe(textoDe(responder(base(), '2 servicios de instalación', ASESOR, AHORA)))
  })

  it('números, palabras clave y los datos como se pidieron no la consultan', async () => {
    const interprete = ia({})
    const items = [{ codigo: 'GD-003', cantidad: 1 }]
    await decir(base({ items }), 'listo', interprete)
    await decir(base({ items, paso: 'formaPago' }), 'transferencia', interprete)
    await decir(base({ items, paso: 'cliente' }), `Juan Prueba\n${RUC}\nQuito\n0991234567`, interprete)
    await decir(base({ items, paso: 'asesorNombre' }), 'María Prueba', interprete)
    await decir(enResumen(), 'nueva', interprete)
    expect(interprete.leer).not.toHaveBeenCalled()
    // Con algo de más ("crédito 30 días" no es la dirección) sí la consulta.
    await decir(base({ items, paso: 'cliente' }), 'Juan Prueba\nconsumidor final\nQuito\ncrédito 30 días', interprete)
    expect(interprete.leer).toHaveBeenCalledTimes(1)
  })

  it('NUEVA seguida del pedido empieza otra con la IA', async () => {
    const r = await decir(enResumen(), 'nueva techled 3 visitas', ia({ productos: [{ texto: '3 visitas', codigos: ['GD-013'], cantidad: 3 }] }))
    expect(r.borrador).toMatchObject({ empresaId: 'techled', items: [{ codigo: 'GD-013', cantidad: 3 }], cliente: {} })
  })
})

it('guarda en la base qué entendió la IA de cada mensaje', async () => {
  const carpeta = mkdtempSync(join(tmpdir(), 'cotizador-ia-'))
  try {
    const almacen = abrirAlmacen(carpeta)
    const mensajero = { enviarTexto: vi.fn(async () => {}), enviarPdf: vi.fn(async () => {}), pasarAHumano: vi.fn(async () => {}) }
    const interprete = ia({ productos: [{ texto: '2 visitas', codigos: ['GD-013'], cantidad: 2 }] })
    await procesarMensaje({ id: 'cw:5', conversacionId: 7, texto: 'duocell 2 visitas' }, { almacen, mensajero, carpetaPublica: CARPETA_PUBLICA, interprete })
    almacen.cerrar()
    const db = new DatabaseSync(join(carpeta, 'cotizador.db'))
    const fila = db.prepare('SELECT conversacion, mensaje, paso, lectura, error FROM consultas_ia').get()!
    db.close()
    expect(fila).toMatchObject({ conversacion: 7, mensaje: 'cw:5', paso: 'productos', error: null })
    expect(fila.lectura).toContain('GD-013')
  } finally {
    rmSync(carpeta, { recursive: true, force: true })
  }
})
