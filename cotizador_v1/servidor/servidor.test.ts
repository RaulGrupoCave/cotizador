import { describe, expect, it, vi } from 'vitest'
import { EMPRESAS } from '../src/config/empresas'
import { abrirAlmacen, VIGENCIA_BORRADOR_MS } from './almacen'
import { etiquetaConversacion, procesarEvento, procesarMensaje, type EventoChatwoot } from './bot'
import type { Mensajero } from './mensajero'
import { responder, type Borrador } from './conversacion'
import { numeroWhatsapp } from './cotizar'
import { calcularFirma, firmaValida, mismoTexto } from './firma'
import { createHmac } from 'node:crypto'
import { cantidadDe, interpretarPedidos, todosLosProductos } from './interpretar'
import { conversacionDeWhatsapp, firmaMetaValida, mensajesEntrantes, type EventoWhatsapp } from './whatsapp'

// Datos de prueba ficticios (nunca datos reales de clientes).
const RUC_PRUEBA = '1710034065001'
const catalogo = todosLosProductos()

describe('firma del webhook', () => {
  const secreto = 'secreto-de-prueba'
  const cuerpo = '{"event":"message_created"}'
  const ahora = 1_800_000_000

  it('acepta la firma correcta', () => {
    const firma = calcularFirma(secreto, String(ahora), cuerpo)
    expect(firmaValida(secreto, cuerpo, firma, String(ahora), ahora)).toBe(true)
  })

  it('rechaza cuerpo alterado, firma ausente y timestamp viejo', () => {
    const firma = calcularFirma(secreto, String(ahora), cuerpo)
    expect(firmaValida(secreto, cuerpo + ' ', firma, String(ahora), ahora)).toBe(false)
    expect(firmaValida(secreto, cuerpo, undefined, String(ahora), ahora)).toBe(false)
    expect(firmaValida(secreto, cuerpo, firma, String(ahora), ahora + 301)).toBe(false)
    expect(firmaValida('otro', cuerpo, firma, String(ahora), ahora)).toBe(false)
  })

  it('compara la clave de la URL exactamente', () => {
    expect(mismoTexto('abc123', 'abc123')).toBe(true)
    expect(mismoTexto('abc12', 'abc123')).toBe(false)
    expect(mismoTexto('', 'abc123')).toBe(false)
  })
})

describe('interpretar pedidos (sin IA)', () => {
  const codigos = (texto: string) =>
    interpretarPedidos(texto, catalogo).map((p) => ({ cantidad: p.cantidad, codigos: p.candidatos.map((c) => c.producto.codigo) }))

  it('entiende productos y cantidades en una frase', () => {
    expect(codigos('dame la cotización de 2 roll-ups para Ferretería López')).toEqual([{ cantidad: 2, codigos: ['DP-005'] }])
    expect(codigos('2,5 m2 de lona y 3 viniles')).toEqual([
      { cantidad: 2.5, codigos: ['DP-003'] },
      { cantidad: 3, codigos: ['DP-004'] },
    ])
    expect(codigos('dos tarjetas')).toEqual([{ cantidad: 2, codigos: ['DP-001'] }])
  })

  it('acepta el código del producto y no confunde números del nombre con la cantidad', () => {
    expect(codigos('DP-005 x 4')).toEqual([{ cantidad: 4, codigos: ['DP-005'] }])
    const rollup = catalogo.filter((c) => c.producto.codigo === 'DP-005')
    expect(cantidadDe('roll-up 80 x 200', rollup)).toBe(1)
  })

  it('nunca inventa productos', () => {
    expect(codigos('quiero una pizza')).toEqual([{ cantidad: 1, codigos: [] }])
  })
})

/** Envía varios mensajes seguidos y devuelve el último resultado. */
function conversar(...mensajes: string[]) {
  let borrador: Borrador | null = null
  let resultado = responder(null, '')
  for (const m of mensajes) {
    resultado = responder(borrador, m)
    borrador = resultado.borrador
  }
  return resultado
}

const textoDe = (r: ReturnType<typeof responder>) => r.acciones.map((a) => ('texto' in a ? a.texto : a.tipo)).join('\n')

describe('conversación paso a paso', () => {
  it('saluda si no entiende el primer mensaje', () => {
    expect(textoDe(conversar('hola'))).toContain('asistente de cotizaciones')
  })

  it('completa una cotización y pide confirmación antes de generar', () => {
    const r = conversar('2 roll-up', 'listo', 'Comercial de Prueba S.A.', RUC_PRUEBA, 'Av. Siempre Viva 123, Quito')
    expect(r.borrador?.paso).toBe('confirmar')
    expect(textoDe(r)).toContain('Responde *SÍ*')
    expect(textoDe(r)).toContain('$149,50') // 2 × $65,00 + IVA 15 %
    const final = responder(r.borrador, 'Sí')
    expect(final.acciones).toEqual([{ tipo: 'generar' }])
  })

  it('rechaza una cédula inválida y acepta consumidor final', () => {
    const malo = conversar('1 lona', 'listo', 'Juan Prueba', '1234567890')
    expect(malo.borrador?.paso).toBe('identificacion')
    expect(textoDe(malo)).toContain('Cédula no válida')
    const bueno = responder(malo.borrador, 'consumidor final')
    expect(bueno.borrador?.cliente.identificacion).toBe('9999999999999')
  })

  it('no mezcla empresas en una cotización', () => {
    const otro = catalogo.find((c) => c.empresaId !== 'duoprint')!
    const r = conversar('1 lona', `1 ${otro.producto.codigo}`)
    expect(r.borrador?.items).toEqual([{ codigo: 'DP-003', cantidad: 1 }])
    expect(textoDe(r)).toContain('una sola empresa')
  })

  it('pregunta con opciones numeradas si el producto es ambiguo', () => {
    const r = conversar('3 impreso')
    if (r.borrador?.paso === 'elegir') {
      const elegido = responder(r.borrador, '1')
      expect(elegido.borrador?.items[0]?.cantidad).toBe(3)
    } else {
      expect(r.borrador?.items[0]?.cantidad).toBe(3)
    }
  })

  it('palabras clave: asesor, cancelar y nueva', () => {
    expect(conversar('1 lona', 'quiero un asesor').acciones[0].tipo).toBe('humano')
    expect(conversar('1 lona', 'cancelar').borrador).toBeNull()
    expect(conversar('1 lona', 'nueva').borrador?.items).toEqual([])
  })
})

describe('almacén', () => {
  it('idempotencia, numeración consecutiva y vencimiento del borrador', () => {
    let reloj = 1_000_000
    const almacen = abrirAlmacen(':memory:', () => reloj)
    expect(almacen.marcarProcesado('cw:10')).toBe(true)
    expect(almacen.marcarProcesado('cw:10')).toBe(false)
    expect(almacen.marcarProcesado('wa:wamid.HBgM10')).toBe(true)
    expect(almacen.siguienteConsecutivo('duoprint')).toBe(1)
    expect(almacen.siguienteConsecutivo('duoprint')).toBe(2)
    expect(almacen.siguienteConsecutivo('techled')).toBe(1)
    expect(numeroWhatsapp(EMPRESAS[0], 2)).toBe('DP-W-000002')

    almacen.guardarBorrador(5, { paso: 'productos', items: [], cliente: {} })
    expect(almacen.leerBorrador(5)).not.toBeNull()
    reloj += VIGENCIA_BORRADOR_MS + 1
    expect(almacen.leerBorrador(5)).toBeNull()
    almacen.cerrar()
  })
})

describe('procesarEvento (Chatwoot simulado)', () => {
  function crearMensajero() {
    return {
      enviarTexto: vi.fn<Mensajero['enviarTexto']>(async () => {}),
      enviarPdf: vi.fn<Mensajero['enviarPdf']>(async () => {}),
      pasarAHumano: vi.fn<Mensajero['pasarAHumano']>(async () => {}),
    }
  }

  const evento = (id: number, content: string, extra: Partial<EventoChatwoot> = {}): EventoChatwoot => ({
    event: 'message_created',
    id,
    content,
    message_type: 'incoming',
    private: false,
    conversation: { id: 77, status: 'pending' },
    ...extra,
  })

  it('de punta a punta: genera y envía el PDF en un solo mensaje', async () => {
    const almacen = abrirAlmacen(':memory:')
    const mensajero = crearMensajero()
    const deps = { almacen, mensajero, carpetaPublica: 'public' }
    const mensajes = ['2 roll-up', 'listo', 'Comercial de Prueba S.A.', RUC_PRUEBA, 'Quito', 'si']
    for (const [i, m] of mensajes.entries()) await procesarEvento(evento(i + 1, m), deps)

    expect(mensajero.enviarPdf).toHaveBeenCalledTimes(1)
    const [conversacion, pie, pdf, nombre] = mensajero.enviarPdf.mock.calls[0]
    expect(conversacion).toBe(77)
    expect(pie).toContain('DP-W-000001')
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-')
    expect(nombre).toBe('Cotizacion-DuoPrint-DP-W-000001-Comercial-de-Prueba-S-A.pdf')
    expect(almacen.leerBorrador(77)).toBeNull()
    almacen.cerrar()
  })

  it('ignora reintentos, mensajes salientes, notas privadas y conversaciones abiertas', async () => {
    const almacen = abrirAlmacen(':memory:')
    const mensajero = crearMensajero()
    const deps = { almacen, mensajero, carpetaPublica: 'public' }
    await procesarEvento(evento(1, 'hola'), deps)
    await procesarEvento(evento(1, 'hola'), deps)
    await procesarEvento(evento(2, 'hola', { message_type: 'outgoing' }), deps)
    await procesarEvento(evento(3, 'hola', { private: true }), deps)
    await procesarEvento(evento(4, 'hola', { conversation: { id: 77, status: 'open' } }), deps)
    expect(mensajero.enviarTexto).toHaveBeenCalledTimes(1)
    almacen.cerrar()
  })

  it('si falla el envío del PDF, pasa la conversación a un humano', async () => {
    const almacen = abrirAlmacen(':memory:')
    const mensajero = crearMensajero()
    mensajero.enviarPdf.mockRejectedValue(new Error('caído'))
    const deps = { almacen, mensajero, carpetaPublica: 'public' }
    const mensajes = ['1 lona', 'listo', 'Cliente Prueba', 'consumidor final', 'Quito', 'si']
    for (const [i, m] of mensajes.entries()) await procesarEvento(evento(i + 1, m), deps)
    expect(mensajero.enviarPdf).toHaveBeenCalledTimes(2) // un reintento
    expect(mensajero.pasarAHumano).toHaveBeenCalledTimes(1)
    expect(almacen.leerBorrador(77)?.paso).toBe('confirmar')
    almacen.cerrar()
  })
})

describe('WhatsApp directo (Meta)', () => {
  // Número ficticio de prueba.
  const WA_PRUEBA = '593990000001'
  const NUMERO_ID = '1234567890'

  const webhook = (mensajes: object[], numeroId = NUMERO_ID): EventoWhatsapp => ({
    object: 'whatsapp_business_account',
    entry: [{ changes: [{ field: 'messages', value: { metadata: { phone_number_id: numeroId }, messages: mensajes } }] }],
  })

  it('verifica la firma X-Hub-Signature-256 sobre el cuerpo crudo', () => {
    const cuerpo = Buffer.from('{"object":"whatsapp_business_account"}')
    const firma = 'sha256=' + createHmac('sha256', 'secreto-app').update(cuerpo).digest('hex')
    expect(firmaMetaValida('secreto-app', cuerpo, firma)).toBe(true)
    expect(firmaMetaValida('otro', cuerpo, firma)).toBe(false)
    expect(firmaMetaValida('secreto-app', Buffer.from('{}'), firma)).toBe(false)
    expect(firmaMetaValida('secreto-app', cuerpo, undefined)).toBe(false)
  })

  it('extrae los mensajes de texto de nuestro número e ignora estados y otros números', () => {
    const evento = webhook([
      { id: 'wamid.1', from: WA_PRUEBA, type: 'text', text: { body: '2 roll-up' } },
      { id: 'wamid.2', from: WA_PRUEBA, type: 'image' },
    ])
    expect(mensajesEntrantes(evento, NUMERO_ID)).toEqual([
      { id: 'wa:wamid.1', conversacionId: Number(WA_PRUEBA), texto: '2 roll-up' },
      { id: 'wa:wamid.2', conversacionId: Number(WA_PRUEBA), texto: '' },
    ])
    expect(mensajesEntrantes(webhook([{ id: 'wamid.3', from: WA_PRUEBA, type: 'text', text: { body: 'x' } }], '999'), NUMERO_ID)).toEqual([])
    expect(mensajesEntrantes({ object: 'page' }, NUMERO_ID)).toEqual([])
    expect(conversacionDeWhatsapp('abc')).toBeNull()
    expect(etiquetaConversacion(Number(WA_PRUEBA))).toBe('…0001')
  })

  it('de punta a punta: el número de WhatsApp es la conversación y recibe el PDF', async () => {
    const almacen = abrirAlmacen(':memory:')
    const mensajero = {
      enviarTexto: vi.fn<Mensajero['enviarTexto']>(async () => {}),
      enviarPdf: vi.fn<Mensajero['enviarPdf']>(async () => {}),
      pasarAHumano: vi.fn<Mensajero['pasarAHumano']>(async () => {}),
    }
    const deps = { almacen, mensajero, carpetaPublica: 'public' }
    const textos = ['Dame una cotización de 2 roll-up', 'listo', 'Comercial de Prueba S.A.', 'consumidor final', 'Quito', 'sí']
    for (const [i, body] of textos.entries()) {
      for (const m of mensajesEntrantes(webhook([{ id: `wamid.${i}`, from: WA_PRUEBA, type: 'text', text: { body } }]), NUMERO_ID)) {
        await procesarMensaje(m, deps)
        await procesarMensaje(m, deps) // Meta reintenta: no se procesa dos veces
      }
    }
    expect(mensajero.enviarPdf).toHaveBeenCalledTimes(1)
    expect(mensajero.enviarPdf.mock.calls[0][0]).toBe(Number(WA_PRUEBA))
    almacen.cerrar()
  })
})
