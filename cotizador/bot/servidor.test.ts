import { describe, expect, it, vi } from 'vitest'
import { buscarEmpresa, EMPRESAS } from '@cotizador/nucleo/config/empresas'
import { abrirAlmacen, VIGENCIA_BORRADOR_MS } from './almacen'
import { etiquetaConversacion, procesarEvento, procesarMensaje, type EventoChatwoot } from './bot'
import type { Mensajero } from './mensajero'
import { interpretarCliente, responder, type AsesorBot, type Borrador } from './conversacion'
import { numeroWhatsapp } from './cotizar'
import { calcularFirma, firmaValida, mismoTexto } from './firma'
import { createHmac } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { cargarCatalogos, leerListaProductos, obtenerProductos } from './catalogo'
import { cantidadDe, catalogoDe, interpretarPedidos } from './interpretar'
import { aFormatoWhatsApp, conversacionDeWhatsapp, firmaMetaValida, mensajesEntrantes, type EventoWhatsapp } from './whatsapp'
import { CARPETA_PUBLICA } from '@cotizador/nucleo/disco'

// Datos de prueba ficticios (nunca datos reales de clientes).
const RUC_PRUEBA = '1710034065001'
const catalogo = catalogoDe('duocell')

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

describe('listas de productos (CSV)', () => {
  it('lee las 4 listas: una por empresa, con los precios en centavos', () => {
    expect(cargarCatalogos()).toEqual(EMPRESAS.map((e) => ({ empresaId: e.id, productos: 92 })))
    const instalacion = obtenerProductos('techled').find((p) => p.codigo === 'GD-003')
    expect(instalacion).toEqual({ codigo: 'GD-003', nombre: 'Servicio de Instalación', unidad: 'unidad', precioCentavos: 25000, gravaIva: true })
  })

  it('acepta comillas, coma decimal, columnas extra y el ";" final de Excel', () => {
    const csv = 'id;codigo;nombre;precio;unidad;grava_iva;\r\n1;A-1;"Pantalla 55"" LG; exterior";1500,5;m²;no;\r\n2;A-2;Visita;$50;;;\r\n'
    expect(leerListaProductos(csv)).toEqual([
      { codigo: 'A-1', nombre: 'Pantalla 55" LG; exterior', unidad: 'm²', precioCentavos: 150050, gravaIva: false },
      { codigo: 'A-2', nombre: 'Visita', unidad: 'unidad', precioCentavos: 5000, gravaIva: true },
    ])
  })

  it('dice qué archivo y fila corregir', () => {
    expect(() => leerListaProductos('codigo;nombre\nA;B', 'x.csv')).toThrow('x.csv: falta la columna "precio"')
    expect(() => leerListaProductos('codigo;nombre;precio\nA;B;1.500,00', 'x.csv')).toThrow('x.csv, fila 2: precio no válido')
    expect(() => leerListaProductos('codigo;nombre;precio\nA;B;1\na;C;2', 'x.csv')).toThrow('fila 3: el código a está repetido')
    expect(() => leerListaProductos('codigo;nombre;precio\n', 'x.csv')).toThrow('no tiene productos')
  })
})

describe('interpretar pedidos (sin IA)', () => {
  const codigos = (texto: string) =>
    interpretarPedidos(texto, catalogo).map((p) => ({ cantidad: p.cantidad, codigos: p.candidatos.map((c) => c.producto.codigo) }))

  it('entiende productos y cantidades en una frase', () => {
    expect(codigos('dame la cotización de 2 servicios de instalación para Ferretería López')).toEqual([{ cantidad: 2, codigos: ['GD-003'] }])
    expect(codigos('3 visitas técnicas y un letrero híbrido')).toEqual([
      { cantidad: 3, codigos: ['GD-013'] },
      { cantidad: 1, codigos: ['GD-005'] },
    ])
    expect(codigos('dos licencias anuales tekus')).toEqual([{ cantidad: 2, codigos: ['GD-032'] }])
  })

  it('acepta el código del producto', () => {
    expect(codigos('GD-005 x 4')).toEqual([{ cantidad: 4, codigos: ['GD-005'] }])
    expect(codigos('gd-100')).toEqual([{ cantidad: 1, codigos: ['GD-100'] }])
  })

  it('el tamaño escrito elige la pantalla y no se confunde con la cantidad', () => {
    expect(codigos('2 pantallas lg 55 uh7n')).toEqual([{ cantidad: 2, codigos: ['GD-015'] }])
    expect(codigos('pantalla lg 65 uh7n')).toEqual([{ cantidad: 1, codigos: ['GD-031'] }])
    const pantalla55 = catalogo.filter((c) => c.producto.codigo === 'GD-015')
    expect(cantidadDe('pantallas lg 55 uh7n x 3', pantalla55)).toBe(3)
  })

  it('nunca inventa productos', () => {
    expect(codigos('quiero una pizza')).toEqual([{ cantidad: 1, codigos: [] }])
  })
})

const ASESOR_PRUEBA = { nombre: 'Asesor Prueba', correo: 'asesor@prueba.ec' }

/** Envía varios mensajes seguidos (con un asesor ya guardado) y devuelve el último resultado. */
function conversar(...mensajes: string[]) {
  return conversarComo(ASESOR_PRUEBA, ...mensajes)
}

function conversarComo(asesor: AsesorBot | null, ...mensajes: string[]) {
  let borrador: Borrador | null = null
  let resultado = responder(null, '', asesor)
  for (const m of mensajes) {
    resultado = responder(borrador, m, asesor)
    borrador = resultado.borrador
  }
  return resultado
}

const textoDe = (r: ReturnType<typeof responder>) => r.acciones.map((a) => ('texto' in a ? a.texto : a.tipo)).join('\n')

describe('datos del cliente en un solo mensaje', () => {
  const esperado = { nombre: 'Comercial de Prueba S.A.', identificacion: RUC_PRUEBA, direccion: 'Quito, Av. Amazonas y Colón' }
  it('uno por línea, con o sin etiquetas y en cualquier orden si las lleva', () => {
    expect(interpretarCliente(`Comercial de Prueba S.A.\n${RUC_PRUEBA}\nQuito, Av. Amazonas y Colón`)).toEqual(esperado)
    expect(interpretarCliente(`Dirección: Quito, Av. Amazonas y Colón\nRUC: ${RUC_PRUEBA}\nNombre: Comercial de Prueba S.A.`)).toEqual(esperado)
    expect(interpretarCliente(`Comercial de Prueba S.A.\nRUC 1710-034065-001\nQuito, Av. Amazonas y Colón`)).toEqual(esperado)
  })
  it('en una sola línea separada por comas, o con la identificación primero', () => {
    expect(interpretarCliente(`Comercial de Prueba S.A., ${RUC_PRUEBA}, Quito, Av. Amazonas y Colón`)).toEqual(esperado)
    expect(interpretarCliente(`${RUC_PRUEBA}\nComercial de Prueba S.A.\nQuito, Av. Amazonas y Colón`)).toEqual(esperado)
    expect(interpretarCliente(`Comercial de Prueba S.A. ${RUC_PRUEBA}\nQuito, Av. Amazonas y Colón`)).toEqual(esperado)
  })
  it('consumidor final y nombres que empiezan como una etiqueta', () => {
    expect(interpretarCliente('Rucalinda Cía. Ltda.\nConsumidor final\nCiudadela Kennedy')).toEqual({
      nombre: 'Rucalinda Cía. Ltda.',
      identificacion: '9999999999999',
      direccion: 'Ciudadela Kennedy',
    })
    expect(interpretarCliente('Juan Prueba')).toEqual({ nombre: 'Juan Prueba' })
  })
  it('reconoce el correo en cualquier línea, con etiqueta o sin correo', () => {
    expect(interpretarCliente(`compras@prueba.ec\nComercial de Prueba S.A.\n${RUC_PRUEBA}\nQuito, Av. Amazonas y Colón`)).toEqual({
      ...esperado,
      correo: 'compras@prueba.ec',
    })
    expect(interpretarCliente(`Comercial de Prueba S.A., ${RUC_PRUEBA}, Quito, Av. Amazonas y Colón, compras@prueba.ec`).correo).toBe('compras@prueba.ec')
    expect(interpretarCliente(`Comercial de Prueba S.A.\n${RUC_PRUEBA}\nQuito, Av. Amazonas y Colón\nCorreo: compras@prueba.ec`).correo).toBe('compras@prueba.ec')
    expect(interpretarCliente(`Comercial de Prueba S.A.\n${RUC_PRUEBA}\nQuito, Av. Amazonas y Colón\nno tiene correo`)).toEqual({ ...esperado, correo: '' })
  })

  // Un celular y una cédula tienen 10 dígitos. Cédula ficticia que pasa la validación.
  const CEDULA = '1710034065'
  const CELULAR = '0991234567'
  const conTelefono = { nombre: 'Juan Prueba', identificacion: CEDULA, direccion: 'Quito', telefono: CELULAR }
  it.each([
    ['cédula y luego celular', `Juan Prueba\n${CEDULA}\nQuito\n${CELULAR}`],
    ['celular y luego cédula', `Juan Prueba\n${CELULAR}\n${CEDULA}\nQuito`],
    ['celular al empezar', `${CELULAR}\n${CEDULA}\nJuan Prueba\nQuito`],
    ['con etiqueta', `Juan Prueba\n${CEDULA}\nQuito\nTeléfono: ${CELULAR}`],
    ['con etiqueta, antes de la cédula', `Juan Prueba\nCel: ${CELULAR}\nCédula: ${CEDULA}\nQuito`],
    ['etiqueta sin dos puntos', `Juan Prueba\n${CEDULA}\nQuito\nTelf. ${CELULAR}`],
    ['etiqueta al final de otra línea', `Juan Prueba\n${CEDULA}\nQuito Tel: ${CELULAR}`],
    ['separado por comas', `Juan Prueba, ${CEDULA}, Quito, ${CELULAR}`],
    ['todo en una frase', `Juan Prueba ${CEDULA} ${CELULAR}\nQuito`],
  ])('teléfono del cliente: %s', (_caso, mensaje) => {
    expect(interpretarCliente(mensaje)).toEqual(conTelefono)
  })

  it('teléfono: la etiqueta manda, y los números cortos o con "+" no son parte de la dirección', () => {
    const telefono = (linea: string) => interpretarCliente(`Juan Prueba\n${CEDULA}\nQuito\n${linea}`)
    for (const t of ['042345678', '04 234-5678', '2345678', '+593 99 123 4567', '(04) 234-5678', '593991234567']) {
      expect(telefono(t)).toEqual({ ...conTelefono, telefono: t })
    }
    // Dos números que pasan como cédula: el primero es la identificación, salvo que haya etiqueta.
    expect(telefono('0102030400')).toMatchObject({ identificacion: CEDULA, telefono: '0102030400' })
    expect(interpretarCliente(`Juan Prueba\nTel: ${CEDULA}\n1710034065001\nQuito`)).toMatchObject({ identificacion: RUC_PRUEBA, telefono: CEDULA })
    expect(interpretarCliente(`Juan Prueba\n${CELULAR}\nconsumidor final\nQuito`)).toMatchObject({ identificacion: '9999999999999', telefono: CELULAR })
    expect(interpretarCliente(`Juan Prueba\n${CELULAR}\nQuito`)).toEqual({ nombre: 'Juan Prueba', identificacion: CELULAR, direccion: 'Quito' })
    for (const t of ['Teléfono: no tiene', 'sin teléfono', 'Tel:']) expect(telefono(t)).toEqual({ ...conTelefono, telefono: '' })
    expect(interpretarCliente(`Celular Express S.A.\n${CEDULA}\nQuito`)).toEqual({ nombre: 'Celular Express S.A.', identificacion: CEDULA, direccion: 'Quito' })
  })
})

describe('conversación paso a paso', () => {
  it('saluda por el nombre sin la lista de empresas, y la pregunta al seguir', () => {
    const t = textoDe(conversar('hola'))
    expect(t).toContain('¡Hola, Asesor! 👋 ¿En qué te puedo ayudar?')
    expect(t).toContain('**AYUDA**')
    expect(t).not.toContain('1) Duocell')
    expect(textoDe(responder(null, 'hola', null))).toContain('¡Hola! 👋')
    expect(conversar('hola').borrador?.paso).toBe('empresa')
    expect(textoDe(conversar('hola', 'qué tal'))).toContain('1) Duocell\n2) DuoPrint\n3) Positronics\n4) TechLed')
  })

  it('AYUDA o SUPERVISOR a secas pasan a una persona; dentro de una frase, no', () => {
    expect(conversar('1', 'ayuda').acciones[0]).toMatchObject({ tipo: 'humano', texto: expect.stringContaining('supervisor') })
    expect(conversar('supervisor').acciones[0].tipo).toBe('humano')
    expect(conversar('1', '2 servicio de instalación', 'sin descripción', 'Ayuda con la instalación').acciones[0].tipo).toBe('texto')
  })

  it('el resumen muestra el precio unitario y la observación empieza con mayúscula', () => {
    const r = conversar('1', '2 servicio de instalación', 'sin descripción', 'el trabajo se hará en 24 horas', 'no', '1', 'Juan Prueba\nconsumidor final\nQuito')
    expect(textoDe(r)).toContain('• Servicio de Instalación: 2 × $250,00 = $500,00')
    expect(textoDe(r)).toContain('Observación: El trabajo se hará en 24 horas')
  })

  it('elige la empresa por número o por nombre', () => {
    expect(conversar('3').borrador?.empresaId).toBe('positronics')
    expect(conversar('es para tech led').borrador?.empresaId).toBe('techled')
    expect(conversar('duocell').borrador?.paso).toBe('productos')
    expect(conversar('9').borrador?.empresaId).toBeUndefined()
  })

  it('completa una cotización y pide confirmación antes de generar', () => {
    const r = conversar('1', '2 servicio de instalación', 'listo', 'no', 'no', 'no', '1', `Comercial de Prueba S.A.\n${RUC_PRUEBA}\nAv. Siempre Viva 123, Quito\ncompras@prueba.ec`)
    expect(r.borrador?.paso).toBe('confirmar')
    expect(textoDe(r)).toContain('Asesor: Asesor Prueba (asesor@prueba.ec)')
    // Datos del cliente sin etiquetas: nombre en negrita, RUC, dirección y correo, uno por línea.
    expect(textoDe(r)).toContain(`**Comercial de Prueba S.A.**\n${RUC_PRUEBA}\nAv. Siempre Viva 123, Quito\ncompras@prueba.ec\n`)
    expect(textoDe(r)).toContain('Resumen de la cotización — Duocell')
    expect(textoDe(r)).toContain('$575,00') // 2 × $250,00 + IVA 15 %
    const final = responder(r.borrador, 'Sí')
    expect(final.acciones).toEqual([{ tipo: 'generar' }])
  })

  it('si escribe productos antes de elegir la empresa, los agrega al elegirla', () => {
    const antes = conversar('2 servicios de instalación')
    expect(antes.borrador?.paso).toBe('empresa')
    expect(textoDe(antes)).toContain('enseguida agrego esos productos')
    const r = responder(antes.borrador, '4')
    expect(r.borrador?.empresaId).toBe('techled')
    expect(r.borrador?.items).toEqual([{ codigo: 'GD-003', cantidad: 2 }])
    expect(textoDe(r)).toContain('Cotización de **TechLed**')
  })

  it('el correo va en el mismo mensaje: es opcional y se valida si se escribe', () => {
    const base = conversar('1', '1 visita técnica', 'listo', 'no', 'no', 'no', '1')
    expect(textoDe(base)).toContain('Correo (si no tiene, no lo escribas)')
    const con = responder(base.borrador, 'Juan Prueba\nconsumidor final\nQuito\njuan@prueba.ec', ASESOR_PRUEBA)
    expect(con.borrador?.cliente.correo).toBe('juan@prueba.ec')
    expect(con.borrador?.paso).toBe('confirmar')
    const malo = responder(base.borrador, 'Juan Prueba\nconsumidor final\nQuito\njuan@', ASESOR_PRUEBA)
    expect(malo.borrador?.paso).toBe('cliente')
    expect(textoDe(malo)).toContain('no parece válido')
    const sinCorreo = responder(base.borrador, 'Juan Prueba\nconsumidor final\nQuito', ASESOR_PRUEBA)
    expect(sinCorreo.borrador?.cliente.correo).toBeUndefined()
    expect(textoDe(sinCorreo)).toContain('**Juan Prueba**\nConsumidor final\nQuito\nsin correo\n')
  })

  it('pide una observación opcional y la muestra en el resumen', () => {
    const base = conversar('1', '1 visita técnica', 'listo', 'no')
    expect(base.borrador?.paso).toBe('observacion')
    expect(textoDe(base)).toContain('observación')
    const con = responder(base.borrador, 'Entrega en 5 días.\n\n\n\nUna persona del equipo instala.', ASESOR_PRUEBA)
    expect(con.acciones[0].tipo).toBe('texto') // "persona" aquí no pide un humano
    expect(con.borrador?.paso).toBe('terminos')
    expect(con.borrador?.observacion).toBe('Entrega en 5 días.\n\nUna persona del equipo instala.')
    const conPago = responder(responder(con.borrador, 'no').borrador, '1', ASESOR_PRUEBA)
    expect(textoDe(responder(conPago.borrador, 'Juan Prueba\nconsumidor final\nQuito', ASESOR_PRUEBA))).toContain('Observación: Entrega en 5 días.')
    const sin = responder(base.borrador, 'No', ASESOR_PRUEBA)
    expect(sin.borrador?.observacion).toBeUndefined()
    const sinPago = responder(responder(sin.borrador, 'no').borrador, '1', ASESOR_PRUEBA)
    expect(textoDe(responder(sinPago.borrador, 'Juan Prueba\nconsumidor final\nQuito', ASESOR_PRUEBA))).not.toContain('Observación:')
    expect(textoDe(responder(base.borrador, 'x'.repeat(700), ASESOR_PRUEBA))).toContain('muy larga')
  })

  it('el teléfono es opcional: se valida si se escribe y sale en el resumen', () => {
    const base = conversar('1', '1 visita técnica', 'listo', 'no', 'no', 'no', '1')
    expect(textoDe(base)).toContain('Teléfono (si no tiene, no lo escribas)')
    const con = responder(base.borrador, 'Juan Prueba\n1710034065\nQuito\n0991234567', ASESOR_PRUEBA)
    expect(textoDe(con)).toContain('Quito\nTel: 0991234567\nsin correo')
    const malo = responder(base.borrador, 'Juan Prueba\n1710034065\nQuito\nTel: 12345', ASESOR_PRUEBA)
    expect(malo.borrador?.paso).toBe('cliente')
    expect(textoDe(malo)).toContain('teléfono no parece válido')
    // Un celular solo no se acepta como cédula.
    expect(textoDe(responder(base.borrador, 'Juan Prueba\n0991234567\nQuito', ASESOR_PRUEBA))).toContain('Cédula no válida')
    expect(textoDe(responder(base.borrador, 'Juan Prueba\n1710034065\nQuito', ASESOR_PRUEBA))).not.toContain('Tel:')
  })

  it('pide los términos y condiciones (opcionales) después de la observación', () => {
    const base = conversar('1', '1 visita técnica', 'listo', 'no', 'no')
    expect(base.borrador?.paso).toBe('terminos')
    expect(textoDe(base)).toContain('**términos y condiciones**')
    const con = responder(base.borrador, 'Garantía de 1 año.\n\n\nUna persona recibe el trabajo.', ASESOR_PRUEBA)
    expect(con.borrador).toMatchObject({ paso: 'formaPago', terminos: 'Garantía de 1 año.\n\nUna persona recibe el trabajo.' })
    const cliente = 'Juan Prueba\nconsumidor final\nQuito'
    expect(textoDe(responder(responder(con.borrador, '1').borrador, cliente, ASESOR_PRUEBA))).toContain('Términos y condiciones: Garantía de 1 año.')
    for (const m of ['No', 'sin términos', 'sin condiciones']) {
      const sin = responder(base.borrador, m)
      expect(sin.borrador?.paso).toBe('formaPago')
      expect(sin.borrador?.terminos).toBeUndefined()
    }
    const sin = conversar('1', '1 visita técnica', 'listo', 'no', 'no', 'no', '1', cliente)
    expect(textoDe(sin)).not.toContain('Términos')
    const largos = responder(base.borrador, 'x'.repeat(1501))
    expect(largos.borrador?.paso).toBe('terminos')
    expect(textoDe(largos)).toContain('máximo 1500')
  })

  it('un resumen muy largo se parte en varios mensajes', () => {
    const b = conversar('1', '1 visita técnica', 'listo', 'no', 'no', 'no', '1').borrador!
    const items = obtenerProductos('duocell').slice(0, 12).map((p) => ({ codigo: p.codigo, cantidad: 1, descripcion: 'd'.repeat(250) }))
    const r = responder({ ...b, items, observacion: 'o'.repeat(600), terminos: 't'.repeat(1500) }, 'Juan Prueba\nconsumidor final\nQuito', ASESOR_PRUEBA)
    expect(r.acciones.length).toBeGreaterThan(1)
    for (const a of r.acciones) expect('texto' in a && a.texto.length).toBeLessThanOrEqual(4096)
    expect(textoDe(r)).toContain('t'.repeat(1500))
  })

  it('FECHAS cambia la emisión o la validez desde el resumen', () => {
    const AHORA = new Date('2026-12-15T04:30:00Z') // 23:30 del 14/12/2026 en Ecuador
    const decir = (b: Borrador | null, m: string, ahora = AHORA) => responder(b, m, ASESOR_PRUEBA, ahora)
    const listo = conversar('1', '1 visita técnica', 'listo', 'no', 'no', 'no', '1', 'Juan Prueba\nconsumidor final\nQuito').borrador
    const pide = decir(listo, 'fechas')
    expect(pide.borrador?.paso).toBe('fechas')
    expect(textoDe(pide)).toContain('Emisión: 14/12/2026\nVálida hasta: 13/01/2027')

    const cambiar = (m: string) => decir(pide.borrador, m)
    const ambas = cambiar('Emisión: 20/12/2026\nVálida hasta: 05/01/2027')
    expect(ambas.borrador?.paso).toBe('confirmar')
    expect(textoDe(ambas)).toContain('Fecha de emisión: 20/12/2026\nVálida hasta: 05/01/2027')
    expect(cambiar('20/12/2026 05/01/2027').borrador?.fechas).toEqual(ambas.borrador?.fechas)
    expect(cambiar('válida hasta 05/01/2027, emisión 20/12/2026').borrador?.fechas).toEqual(ambas.borrador?.fechas)
    // Una sola sin etiqueta es la validez; si solo cambia la emisión, la validez la sigue.
    expect(textoDe(cambiar('5/1/2027'))).toContain('Fecha de emisión: 14/12/2026\nVálida hasta: 05/01/2027')
    expect(textoDe(cambiar('emisión 20/12/2026'))).toContain('Fecha de emisión: 20/12/2026\nVálida hasta: 19/01/2027')
    expect(cambiar('no').borrador).toEqual(listo)

    for (const [m, aviso] of [['13/12/2026', 'antes de la fecha de emisión'], ['31/02/2027', 'fecha válida'], ['mañana', 'No entendí'], ['1/1/2027 2/1/2027 3/1/2027', 'No entendí']]) {
      expect(cambiar(m).borrador?.paso).toBe('fechas')
      expect(cambiar(m).borrador?.fechas).toBeUndefined()
      expect(textoDe(cambiar(m))).toContain(aviso)
    }

    // Validez de hoy confirmada al día siguiente: ya pasó, así que no genera el PDF.
    const deHoy = cambiar('14/12/2026').borrador
    expect(decir(deHoy, 'sí').acciones).toEqual([{ tipo: 'generar' }])
    const tarde = decir(deHoy, 'sí', new Date('2026-12-15T15:00:00Z'))
    expect(tarde.borrador?.paso).toBe('fechas')
    expect(textoDe(tarde)).toContain('ya pasó')
  })

  it('sigue un borrador guardado antes de pedir teléfono, términos y fechas', () => {
    const viejo: Borrador = {
      paso: 'formaPago',
      empresaId: 'duocell',
      items: [{ codigo: 'GD-003', cantidad: 1 }],
      cliente: {},
      observacion: 'Entrega en 5 días',
    }
    const cliente = responder(viejo, '1', ASESOR_PRUEBA)
    const fin = responder(cliente.borrador, 'Juan Prueba\nconsumidor final\nQuito', ASESOR_PRUEBA)
    expect(fin.borrador?.paso).toBe('confirmar')
    expect(responder(fin.borrador, 'sí', ASESOR_PRUEBA).acciones).toEqual([{ tipo: 'generar' }])
  })

  it('pregunta la forma de pago con opciones numeradas y la muestra en el resumen', () => {
    const base = conversar('1', '1 visita técnica', 'listo', 'no', 'no', 'no')
    expect(base.borrador?.paso).toBe('formaPago')
    expect(textoDe(base)).toContain('1) Contado\n2) 30% anticipo, 70% contra entrega\n3) 50% anticipo, 50% contra entrega')
    expect(textoDe(base)).toContain('7) Transferencia bancaria\n8) Otra (escribir)')
    const elegir = (m: string) => responder(base.borrador, m, ASESOR_PRUEBA).borrador
    expect(elegir('3')).toMatchObject({ paso: 'cliente', formaPago: '50% anticipo, 50% contra entrega' })
    expect(elegir('30% Anticipo, 70% Contra Entrega')?.formaPago).toBe('30% anticipo, 70% contra entrega')
    expect(elegir('credito 60')?.formaPago).toBe('Crédito 60 días')
    expect(elegir('transferencia')?.formaPago).toBe('Transferencia bancaria')
    // Fuera de la lista o con varias coincidencias: vuelve a preguntar.
    for (const m of ['0', '9', 'crédito', 'anticipo', 'crédito 3', '👍']) {
      expect(elegir(m)).toMatchObject({ paso: 'formaPago' })
      expect(elegir(m)?.formaPago).toBeUndefined()
    }
    const resumen = responder(elegir('4'), 'Juan Prueba\nconsumidor final\nQuito', ASESOR_PRUEBA)
    expect(textoDe(resumen)).toContain('Forma de pago: Crédito 30 días')
  })

  it('forma de pago "Otra": la escribe la persona', () => {
    const otra = conversar('1', '1 visita técnica', 'listo', 'no', 'no', 'no', '8')
    expect(otra.borrador?.paso).toBe('formaPagoOtra')
    expect(textoDe(responder(otra.borrador, 'x'.repeat(81), ASESOR_PRUEBA))).toContain('muy larga')
    const escrita = responder(otra.borrador, 'Cheque a nombre de la persona encargada', ASESOR_PRUEBA)
    expect(escrita.acciones[0].tipo).toBe('texto') // "persona" aquí no pide un humano
    expect(escrita.borrador).toMatchObject({ paso: 'cliente', formaPago: 'Cheque a nombre de la persona encargada' })
  })

  it('después de LISTO ofrece una descripción por producto (opcional)', () => {
    const agregados = conversar('1', '2 servicio de instalación, 1 visita técnica')
    expect(textoDe(agregados)).toContain('**DESCRIBIR** para agregar una descripción a cada producto')
    expect(textoDe(agregados)).toContain('**SIN DESCRIPCIÓN** para seguir directo a la observación')
    // SIN DESCRIPCIÓN salta las descripciones y va directo a la observación.
    const sinDescripcion = responder(agregados.borrador, 'Sin descripción', ASESOR_PRUEBA)
    expect(sinDescripcion.borrador?.paso).toBe('observacion')
    expect(textoDe(sinDescripcion)).toContain('**observación**')
    expect(sinDescripcion.borrador?.items.every((i) => !i.descripcion)).toBe(true)
    expect(responder(agregados.borrador, 'Describir', ASESOR_PRUEBA).borrador?.paso).toBe('descripciones')
    expect(responder(agregados.borrador, 'descripción', ASESOR_PRUEBA).borrador?.paso).toBe('descripciones')
    const base = conversar('1', '2 servicio de instalación, 1 visita técnica', 'listo') // LISTO sigue funcionando
    expect(base.borrador?.paso).toBe('descripciones')
    expect(textoDe(base)).toContain('1) ')
    const una = responder(base.borrador, '2 en horario nocturno', ASESOR_PRUEBA)
    expect(una.borrador?.paso).toBe('descripciones')
    expect(una.borrador?.items[1].descripcion).toBe('en horario nocturno')
    expect(una.borrador?.items[0].descripcion).toBeUndefined()
    expect(textoDe(responder(base.borrador, '7 algo', ASESOR_PRUEBA))).toContain('No hay un producto 7')
    expect(textoDe(responder(base.borrador, 'sin número', ASESOR_PRUEBA))).toContain('número del producto')
    const fin = conversar('1', '2 servicio de instalación, 1 visita técnica', 'listo', '2 en horario nocturno', 'listo',
      'no', 'no', '1', 'Juan Prueba\nconsumidor final\nQuito')
    expect(fin.borrador?.paso).toBe('confirmar')
    expect(textoDe(fin)).toContain('   en horario nocturno')

    // Varias descripciones en un mismo mensaje, una por línea (caso real de la prueba en Chatwoot).
    const varias = responder(base.borrador, '1 servicio incluye instalación, spliter y personal de instalación \n2 letrero de neón', ASESOR_PRUEBA)
    expect(varias.borrador?.items[0].descripcion).toBe('servicio incluye instalación, spliter y personal de instalación')
    expect(varias.borrador?.items[1].descripcion).toBe('letrero de neón')
    expect(textoDe(varias)).toContain('**Servicio de Instalación** y **Visita Técnica**')
    const conPunto = responder(base.borrador, '1. Servicio incluye instalación estructura, spliter\n2. Con luces neón', ASESOR_PRUEBA)
    expect(conPunto.borrador?.items[0].descripcion).toBe('Servicio incluye instalación estructura, spliter')
    expect(conPunto.borrador?.items[1].descripcion).toBe('Con luces neón')
    // Las líneas sin número siguen la descripción anterior; un número repetido o que no es un producto es texto.
    const largas = responder(base.borrador, '1 incluye estructura\nen la terraza\n2 de 3 metros\n1 sola cara', ASESOR_PRUEBA)
    expect(largas.borrador?.items[0].descripcion).toBe('incluye estructura\nen la terraza')
    expect(largas.borrador?.items[1].descripcion).toBe('de 3 metros\n1 sola cara')
    const borrar = responder(varias.borrador, '1 borrar\n2 de noche', ASESOR_PRUEBA)
    expect(borrar.borrador?.items[0].descripcion).toBeUndefined()
    expect(borrar.borrador?.items[1].descripcion).toBe('de noche')
    // Si una es muy larga no se guarda ninguna.
    const muyLarga = responder(base.borrador, `1 corta\n2 ${'x'.repeat(300)}`, ASESOR_PRUEBA)
    expect(textoDe(muyLarga)).toContain('muy larga')
    expect(muyLarga.borrador?.items[0].descripcion).toBeUndefined()

    // Con un solo producto no hace falta el número y sigue directo a la observación.
    const solo = conversar('1', '1 visita técnica', 'listo', 'revisar 2 pantallas')
    expect(solo.borrador?.items[0].descripcion).toBe('revisar 2 pantallas')
    expect(solo.borrador?.paso).toBe('observacion')
  })

  it('pide nombre, RUC/cédula y dirección en un solo mensaje', () => {
    const base = conversar('1', '1 visita técnica', 'listo', 'no', 'no', 'no', '1')
    expect(base.borrador?.paso).toBe('cliente')
    expect(textoDe(base)).toContain('**uno por línea**')
    const datos = responder(base.borrador, `Comercial de Prueba S.A.\n${RUC_PRUEBA}\nAv. Siempre Viva 123, Quito`, ASESOR_PRUEBA)
    expect(datos.borrador?.paso).toBe('confirmar')
    expect(datos.borrador?.cliente).toMatchObject({
      nombre: 'Comercial de Prueba S.A.',
      identificacion: RUC_PRUEBA,
      direccion: 'Av. Siempre Viva 123, Quito',
    })
    const falta = responder(base.borrador, 'Juan Prueba', ASESOR_PRUEBA)
    expect(falta.borrador?.paso).toBe('cliente')
    expect(textoDe(falta)).toContain('Me falta el RUC o la cédula y la dirección')
  })

  it('sin asesor guardado pide nombre y correo una vez y los devuelve para guardarlos', () => {
    const base = conversarComo(null, '1', '1 visita técnica', 'listo', 'no', 'no', 'no', '1', 'Juan Prueba\nconsumidor final\nQuito')
    expect(base.borrador?.paso).toBe('asesorNombre')
    const nombre = responder(base.borrador, 'Agente María Pérez')
    expect(nombre.acciones[0].tipo).toBe('texto') // "agente" en su nombre no pide un humano
    expect(nombre.borrador?.paso).toBe('asesorCorreo')
    expect(textoDe(responder(nombre.borrador, 'maria@'))).toContain('no parece válido')
    const correo = responder(nombre.borrador, 'maria@prueba.ec')
    expect(correo.asesorNuevo).toEqual({ nombre: 'Agente María Pérez', correo: 'maria@prueba.ec' })
    expect(correo.borrador?.paso).toBe('confirmar')
    expect(textoDe(correo)).toContain('Asesor: Agente María Pérez (maria@prueba.ec)')
  })

  it('MIS DATOS cambia el asesor y vuelve al paso en que estaba', () => {
    const r = conversar('1', '1 visita técnica', 'mis datos')
    expect(r.borrador?.paso).toBe('asesorNombre')
    const fin = conversarComo(ASESOR_PRUEBA, '1', '1 visita técnica', 'mis datos', 'Otro Asesor', 'otro@prueba.ec')
    expect(fin.asesorNuevo).toEqual({ nombre: 'Otro Asesor', correo: 'otro@prueba.ec' })
    expect(fin.borrador?.paso).toBe('productos')
    expect(fin.borrador?.items).toEqual([{ codigo: expect.any(String), cantidad: 1 }])
    expect(textoDe(fin)).toContain('¿Algo más?')
  })

  it('rechaza una cédula inválida y acepta consumidor final', () => {
    const malo = conversar('1', '1 visita técnica', 'listo', 'no', 'no', 'no', '1', 'Juan Prueba\n1234567890\nQuito')
    expect(malo.borrador?.paso).toBe('cliente')
    expect(textoDe(malo)).toContain('Cédula no válida')
    const bueno = responder(malo.borrador, 'Juan Prueba\nconsumidor final\nQuito')
    expect(bueno.borrador?.cliente.identificacion).toBe('9999999999999')
  })

  it('pregunta con opciones numeradas si el producto es ambiguo', () => {
    const r = conversar('2', '3 pauta publicitaria')
    expect(r.borrador?.paso).toBe('elegir')
    expect(textoDe(r)).toContain('1) Pauta Publicitaria en Tótems — $250,00')
    const elegido = responder(r.borrador, '1')
    expect(elegido.borrador?.items).toEqual([{ codigo: 'GD-001', cantidad: 3 }])
  })

  it('palabras clave: asesor, cancelar y nueva', () => {
    expect(conversar('1', '1 visita técnica', 'quiero un asesor').acciones[0].tipo).toBe('humano')
    expect(conversar('1', '1 visita técnica', 'cancelar').borrador).toBeNull()
    const nueva = conversar('1', '1 visita técnica', 'nueva')
    expect(nueva.borrador?.items).toEqual([])
    expect(nueva.borrador?.paso).toBe('empresa')
  })

  it('NUEVA seguida de productos pregunta la empresa y luego los agrega', () => {
    const r = conversar('1', '1 visita técnica', 'nueva 2 servicio de instalación y 3 visitas técnicas', '2')
    expect(r.borrador?.empresaId).toBe('duoprint')
    expect(r.borrador?.items).toEqual([
      { codigo: 'GD-003', cantidad: 2 },
      { codigo: 'GD-013', cantidad: 3 },
    ])
    expect(textoDe(r)).not.toContain('No encontré')
  })

  it('PRODUCTOS: pide la empresa primero y luego manda la lista en varios mensajes cortos', () => {
    expect(textoDe(conversar('Productos'))).toContain('Primero elige la empresa')
    const r = conversar('1', 'ver productos')
    expect(r.acciones.length).toBeGreaterThan(1)
    for (const a of r.acciones) expect('texto' in a && a.texto.length).toBeLessThanOrEqual(4096)
    expect(textoDe(r)).toContain('Productos de Duocell')
    expect(textoDe(r)).toContain('(GD-100)')
    expect(textoDe(r)).toContain('Precios sin IVA')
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
    expect(numeroWhatsapp(buscarEmpresa('duoprint')!, 2)).toBe('DP-B-000002')
    expect(numeroWhatsapp(buscarEmpresa('duocell')!, 1)).toBe('DC-B-000001')

    almacen.guardarBorrador(5, { paso: 'productos', items: [], cliente: {} })
    expect(almacen.leerBorrador(5)).not.toBeNull()
    reloj += VIGENCIA_BORRADOR_MS + 1
    expect(almacen.leerBorrador(5)).toBeNull()
    almacen.cerrar()
  })

  it('amplía una base anterior sin perder sus cotizaciones', () => {
    const carpeta = mkdtempSync(join(tmpdir(), 'cotizador-'))
    try {
      const vieja = new DatabaseSync(join(carpeta, 'cotizador.db'))
      vieja.exec(`
        CREATE TABLE cotizaciones (
          numero TEXT PRIMARY KEY, fecha TEXT NOT NULL, empresa TEXT NOT NULL,
          subtotal INTEGER NOT NULL, descuento INTEGER NOT NULL, iva INTEGER NOT NULL, total INTEGER NOT NULL,
          conversacion INTEGER NOT NULL
        );
        INSERT INTO cotizaciones VALUES ('DP-W-000001', '2026-12-10T15:00:00.000Z', 'duoprint', 1000, 0, 150, 1150, 7);
      `)
      vieja.close()

      abrirAlmacen(carpeta).cerrar()
      const almacen = abrirAlmacen(carpeta) // abrir otra vez no vuelve a agregar las columnas
      expect(almacen.leerCotizacion('DP-W-000001')).toMatchObject({
        empresaId: 'duoprint',
        conversacionId: 7,
        totalCentavos: 1150,
        vendedor: null,
        cliente: null,
        productos: [],
      })
      almacen.cerrar()
    } finally {
      rmSync(carpeta, { recursive: true, force: true })
    }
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
    const ejecutivo = { nombre: 'Asesor Prueba', correo: 'asesor@prueba.ec', telefono: '' }
    const deps = { almacen, mensajero, carpetaPublica: CARPETA_PUBLICA, ejecutivo }
    const mensajes = ['2', '2 servicio de instalación', 'listo', 'Incluye materiales', 'Entrega en 5 días', 'Garantía de 1 año', '2', `Comercial de Prueba S.A.\n${RUC_PRUEBA}\nQuito\n0991234567\ncompras@prueba.ec`, 'María Asesora', 'maria@prueba.ec', 'si']
    const deContacto = { sender: { id: 9, type: 'contact' } }
    for (const [i, m] of mensajes.entries()) await procesarEvento(evento(i + 1, m, deContacto), deps)

    expect(almacen.leerAsesor('cw:9')).toEqual({ nombre: 'María Asesora', correo: 'maria@prueba.ec' })
    expect(mensajero.enviarPdf).toHaveBeenCalledTimes(1)
    const [conversacion, pie, pdf, nombre] = mensajero.enviarPdf.mock.calls[0]
    expect(conversacion).toBe(77)
    expect(pie).toContain('DP-B-000001')
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe('%PDF-')
    expect(nombre).toBe('Cotizacion-DuoPrint-DP-B-000001-Comercial-de-Prueba-S-A.pdf')
    expect(almacen.leerBorrador(77)).toBeNull()

    // Historial: qué se cotizó, quién y para quién.
    const registro = almacen.leerCotizacion('DP-B-000001')!
    expect(registro).toMatchObject({
      empresaId: 'duoprint',
      conversacionId: 77,
      contacto: 'cw:9',
      vendedor: { nombre: 'María Asesora', correo: 'maria@prueba.ec' },
      cliente: { nombre: 'Comercial de Prueba S.A.', identificacion: RUC_PRUEBA, direccion: 'Quito', telefono: '0991234567', correo: 'compras@prueba.ec' },
      observacion: 'Entrega en 5 días',
      terminos: 'Garantía de 1 año',
      formaPago: '30% anticipo, 70% contra entrega',
    })
    expect(registro.productos).toHaveLength(1)
    const [producto] = registro.productos
    expect(producto).toMatchObject({ cantidad: 2, descripcion: 'Incluye materiales' })
    expect(producto.nombre).toMatch(/instalaci[oó]n/i)
    expect(producto.subtotalCentavos).toBe(producto.precioUnitarioCentavos * 2)
    expect(registro.subtotalCentavos).toBe(producto.subtotalCentavos)

    // Otra conversación del mismo contacto: ya no pregunta los datos del asesor.
    const otra = ['1', '1 visita técnica', 'listo', 'no', 'no', 'no', '1', 'Cliente Prueba\nconsumidor final\nQuito']
    const conv78 = { ...deContacto, conversation: { id: 78, status: 'pending' } }
    for (const [i, m] of otra.entries()) await procesarEvento(evento(100 + i, m, conv78), deps)
    expect(almacen.leerBorrador(78)?.paso).toBe('confirmar')
    almacen.cerrar()
  })

  it('ignora reintentos, mensajes salientes, notas privadas y conversaciones abiertas', async () => {
    const almacen = abrirAlmacen(':memory:')
    const mensajero = crearMensajero()
    const deps = { almacen, mensajero, carpetaPublica: CARPETA_PUBLICA }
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
    const deps = { almacen, mensajero, carpetaPublica: CARPETA_PUBLICA }
    almacen.guardarAsesor('conv:77', { nombre: 'Asesor Prueba', correo: 'asesor@prueba.ec' })
    const mensajes = ['1', '1 visita técnica', 'listo', 'no', 'no', 'no', '1', 'Cliente Prueba\nconsumidor final\nQuito', 'si']
    for (const [i, m] of mensajes.entries()) await procesarEvento(evento(i + 1, m), deps)
    expect(mensajero.enviarPdf).toHaveBeenCalledTimes(2) // un reintento
    expect(mensajero.pasarAHumano).toHaveBeenCalledTimes(1)
    expect(almacen.leerBorrador(77)?.paso).toBe('confirmar')
    expect(almacen.leerCotizacion('DC-B-000001')).toBeNull() // no se envió: no queda en el historial
    almacen.cerrar()
  })
})

describe('WhatsApp directo (Meta)', () => {
  it('pasa la negrita **X** (la que Chatwoot convierte) al formato de WhatsApp *X*', () => {
    expect(aFormatoWhatsApp('Escribe **LISTO** o **MIS DATOS**.\n• 2 × Letrero')).toBe('Escribe *LISTO* o *MIS DATOS*.\n• 2 × Letrero')
  })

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
    const deps = { almacen, mensajero, carpetaPublica: CARPETA_PUBLICA }
    const textos = ['Dame una cotización de 2 servicios de instalación', '3', 'listo', 'no', 'no', 'no', '1', 'Comercial de Prueba S.A.\nconsumidor final\nQuito', 'Asesor Prueba', 'asesor@prueba.ec', 'sí']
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
