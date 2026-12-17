import { FORMA_PAGO_OTRA, LARGO_MAXIMO_FORMA_PAGO } from '@cotizador/nucleo/config/condiciones'
import {
  LARGO_MAXIMO_DESCRIPCION_PRODUCTO,
  LARGO_MAXIMO_OBSERVACION,
  LARGO_MAXIMO_TERMINOS,
  limpiarTexto,
} from '@cotizador/nucleo/domain/cotizacion'
import { formatearCantidad } from '@cotizador/nucleo/domain/formato'
import { esCorreoValido, esTelefonoValido, validarIdentificacion } from '@cotizador/nucleo/domain/validaciones'
import {
  agregarItem,
  borradorSinPresentaciones,
  comoIdentificacion,
  conMayusculaInicial,
  enviarPresentacion,
  empresaElegida,
  esRespuestaDirecta,
  esSoloEmpresa,
  faltanDelCliente,
  fechasDelBorrador,
  formaPagoElegida,
  limpio,
  listaProductos,
  nombreEmpresa,
  NO_ENCONTRE_PRESENTACION,
  nuevoBorrador,
  ofrecerPresentaciones,
  partirMensaje,
  pedidoDePresentacion,
  pasoDesde,
  pasoFinal,
  preguntaSiguiente,
  producto,
  quitarPrimerasPalabras,
  responder,
  seguirTrasElegir,
  type Accion,
  type AsesorBot,
  type Borrador,
  type Paso,
  type PedidoPendiente,
  type Resultado,
} from './conversacion'
import type { ConsultaIA, Interprete, Lectura } from './ia'
import { confundibles, presentacionPorId } from './presentaciones'

// Une la IA con la conversación: decide cuándo consultarla y aplica lo que entendió.
// La IA solo propone: aquí se valida cada dato (códigos de la lista, cédula, correo, fechas, textos que sí
// están en el mensaje) y nunca genera el PDF: eso solo pasa con el SÍ del vendedor, que leen las reglas.

const CANTIDAD_MAXIMA = 100_000

const PASOS_DE_TEXTO: Paso[] = ['observacion', 'terminos', 'formaPagoOtra', 'descripciones']

/** En los pasos de texto libre solo se tocan los productos si el mensaje lo pide ("incluye instalación" no agrega una). */
const PIDE_CAMBIO = /\b(agreg|anad|aument|sum[ae]|pon|falt|olvid|cambi|quit|borr|elimin|correg|corrig|cotiz|mejor|sean)/

/** Todas las palabras del texto están en el mensaje: la IA lo copió, no lo inventó. */
function salioDelMensaje(valor: string, mensaje: string): boolean {
  const escritas = new Set(limpio(mensaje).split(' '))
  return limpio(valor).split(' ').every((p) => escritas.has(p))
}

function textos(mensaje: string): Accion[] {
  return partirMensaje(mensaje.split('\n')).map((texto) => ({ tipo: 'texto', texto }))
}

/** La lectura solo trae la respuesta a la pregunta de texto libre: se guarda el mensaje tal cual, no la copia de la IA. */
function soloRespondeTexto({ paso, items }: Borrador, lectura: Lectura): boolean {
  if (!PASOS_DE_TEXTO.includes(paso) || (paso === 'descripciones' && items.length !== 1)) return false
  return (
    (lectura.accion === 'datos' || lectura.accion === 'nada') &&
    Object.values(lectura.cliente).every((v) => !v) &&
    lectura.productos.every((p) => p.operacion === 'describir') &&
    (!lectura.forma_pago || paso === 'formaPagoOtra') &&
    !lectura.fecha_emision &&
    !lectura.valida_hasta &&
    lectura.borrar.length === 0
  )
}

/** Aplica lo que entendió la IA. `null` = no trajo nada útil: se sigue con las reglas. */
export function aplicarLectura(anterior: Borrador, original: Lectura, mensaje: string, ahora: Date): Resultado | null {
  const borrador = structuredClone(anterior)
  const empresaId = borrador.empresaId!
  const sinCambiosDeProductos = PASOS_DE_TEXTO.includes(borrador.paso) && !PIDE_CAMBIO.test(limpio(mensaje))
  const lectura: Lectura = {
    ...original,
    productos: original.productos.filter((p) => !sinCambiosDeProductos || p.operacion === 'describir'),
  }
  if (soloRespondeTexto(borrador, lectura)) return null

  const avisar = (aviso: string): Resultado => ({ borrador, acciones: textos(`${aviso}\n\n${preguntaSiguiente(borrador, ahora)}`) })
  switch (lectura.accion) {
    case 'persona':
      return {
        borrador: anterior,
        acciones: [{ tipo: 'humano', texto: 'Te comunico con un supervisor. En breve te responde una persona.', motivo: 'El vendedor pidió ayuda de una persona.' }],
      }
    // Lo que borra la cotización solo se hace con la palabra exacta, nunca por una interpretación.
    case 'cancelar':
      return avisar('Para cancelar toda la cotización escribe **CANCELAR**.')
    case 'nueva':
      return avisar('Para dejar esta cotización y empezar otra escribe **NUEVA**.')
    case 'cambiar_empresa':
      return avisar(`Esta cotización es de **${nombreEmpresa(empresaId)}**. Para hacerla con otra empresa escribe **NUEVA**.`)
    case 'ver_productos':
      return { borrador, acciones: listaProductos(empresaId).map((texto) => ({ tipo: 'texto', texto })) }
    // Normalmente la atiende presentacionConIA(); aquí solo si la IA no pudo escoger.
    case 'presentacion':
      return avisar(NO_ENCONTRE_PRESENTACION)
  }

  const agregados: string[] = []
  const cambios: string[] = []
  const avisos: string[] = []
  const ambiguos: PedidoPendiente[] = []
  const nombreDe = (codigo: string) => producto(empresaId, codigo)?.nombre ?? codigo

  for (const p of lectura.productos) {
    const cantidad = Math.round(p.cantidad * 100) / 100
    if (p.cantidad !== 0 && !(cantidad > 0 && cantidad <= CANTIDAD_MAXIMA)) {
      avisos.push(`Revisa la cantidad de: "${p.texto}".`)
      continue
    }
    let descripcion: string | undefined
    if (p.descripcion.length > LARGO_MAXIMO_DESCRIPCION_PRODUCTO) {
      avisos.push(`La descripción de "${p.texto.slice(0, 40)}" es muy larga (máximo ${LARGO_MAXIMO_DESCRIPCION_PRODUCTO} caracteres).`)
    } else if (p.descripcion && salioDelMensaje(p.descripcion, mensaje)) {
      descripcion = limpiarTexto(p.descripcion, LARGO_MAXIMO_DESCRIPCION_PRODUCTO) || undefined
    }
    // Solo códigos que existen en la lista de la empresa.
    const codigos = [...new Set(p.codigos)].filter((c) => producto(empresaId, c))

    if (p.operacion === 'agregar') {
      // Responde con palabras a "¿cuál de estos quieres?": "la de exterior".
      const pendiente = borrador.pendiente
      const opciones = pendiente?.opciones.filter((o) => codigos.includes(o.codigo)) ?? []
      if (pendiente && opciones.length > 0) {
        if (cantidad > 0) pendiente.cantidad = cantidad
        if (descripcion) pendiente.descripcion = descripcion
        pendiente.opciones = opciones
        if (opciones.length > 1) continue
        agregarItem(borrador, empresaId, opciones[0].codigo, pendiente.cantidad, pendiente.descripcion)
        agregados.push(`• ${formatearCantidad(pendiente.cantidad)} × ${nombreDe(opciones[0].codigo)}`)
        seguirTrasElegir(borrador)
      } else if (codigos.length === 0) {
        avisos.push(`No encontré "${p.texto}" en la lista. Escribe **PRODUCTOS** para verla.`)
      } else if (codigos.length === 1) {
        agregarItem(borrador, empresaId, codigos[0], cantidad || 1, descripcion)
        agregados.push(`• ${formatearCantidad(cantidad || 1)} × ${nombreDe(codigos[0])}`)
      } else {
        ambiguos.push({
          cantidad: cantidad || 1,
          opciones: codigos.slice(0, 9).map((codigo) => ({ empresaId, codigo })),
          texto: p.texto,
          descripcion,
        })
      }
      continue
    }

    // Correcciones: solo sobre productos que ya están en la cotización.
    const enCotizacion = borrador.items.filter((i) => codigos.includes(i.codigo))
    if (enCotizacion.length !== 1) {
      avisos.push(
        enCotizacion.length === 0
          ? `"${p.texto}" no está en la cotización.`
          : `¿A cuál te refieres con "${p.texto}"? Escríbelo con el nombre completo: ${enCotizacion.map((i) => `**${nombreDe(i.codigo)}**`).join(' o ')}.`,
      )
      continue
    }
    const [item] = enCotizacion
    const nombre = nombreDe(item.codigo)
    if (p.operacion === 'quitar') {
      borrador.items = borrador.items.filter((i) => i !== item)
      cambios.push(`Quité **${nombre}**.`)
    } else if (p.operacion === 'cambiar_cantidad') {
      if (cantidad === 0) {
        avisos.push(`¿Qué cantidad de **${nombre}**?`)
        continue
      }
      item.cantidad = cantidad
      if (descripcion) item.descripcion = descripcion
      cambios.push(`Ahora son ${formatearCantidad(cantidad)} × **${nombre}**.`)
    } else if (descripcion) {
      item.descripcion = descripcion
      cambios.push(`Agregué la descripción a **${nombre}**.`)
    } else {
      avisos.push(`No entendí la descripción de **${nombre}**. Escríbela otra vez.`)
    }
  }

  if (ambiguos.length > 0) {
    const [primero, ...resto] = [...(borrador.pendiente ? [borrador.pendiente] : []), ...(borrador.enEspera ?? []), ...ambiguos]
    borrador.pendiente = primero
    borrador.enEspera = resto.length > 0 ? resto : undefined
  }

  // Datos del cliente: se guarda lo válido y se pide de nuevo solo lo que está mal.
  const anotado: string[] = []
  const { cliente } = lectura
  if (cliente.nombre) {
    if (cliente.nombre.length < 3 || cliente.nombre.length > 120 || !salioDelMensaje(cliente.nombre, mensaje)) {
      avisos.push('No entendí bien el nombre del cliente. Escríbelo otra vez.')
    } else {
      borrador.cliente.nombre = cliente.nombre.replace(/\s+/g, ' ')
      anotado.push(`Cliente: ${borrador.cliente.nombre}`)
    }
  }
  if (cliente.identificacion) {
    const id = comoIdentificacion(cliente.identificacion) ?? cliente.identificacion.replace(/[\s.-]/g, '')
    const error = validarIdentificacion(id)
    // Tiene que estar en el mensaje (seguida o con separadores), o decir que es consumidor final.
    const escrita = mensaje.replace(/[\s.-]/g, '').includes(id) || limpio(mensaje).includes('consumidor')
    if (error || !escrita) {
      avisos.push(`RUC o cédula del cliente: ${(error ?? 'no lo entendí').toLowerCase()}. Escríbelo otra vez.`)
    } else {
      borrador.cliente.identificacion = id
      anotado.push('RUC o cédula')
    }
  }
  if (cliente.direccion) {
    if (cliente.direccion.length < 3 || cliente.direccion.length > 200 || !salioDelMensaje(cliente.direccion, mensaje)) {
      avisos.push('No entendí bien la dirección del cliente. Escríbela otra vez.')
    } else {
      borrador.cliente.direccion = cliente.direccion.replace(/\s+/g, ' ')
      anotado.push(`Dirección: ${borrador.cliente.direccion}`)
    }
  }
  if (cliente.telefono) {
    if (!esTelefonoValido(cliente.telefono) || !mensaje.includes(cliente.telefono)) {
      avisos.push('Ese teléfono no parece válido (de 7 a 15 números).')
    } else {
      borrador.cliente.telefono = cliente.telefono
      anotado.push('Teléfono')
    }
  }
  if (cliente.correo) {
    if (!esCorreoValido(cliente.correo) || !mensaje.includes(cliente.correo)) {
      avisos.push('Ese correo no parece válido.')
    } else {
      borrador.cliente.correo = cliente.correo
      anotado.push('Correo')
    }
  }

  if (lectura.forma_pago) {
    const elegida = formaPagoElegida(limpio(lectura.forma_pago))
    if (elegida && elegida !== FORMA_PAGO_OTRA) {
      borrador.formaPago = elegida
      anotado.push(`Forma de pago: ${elegida}`)
    } else if (lectura.forma_pago.length <= LARGO_MAXIMO_FORMA_PAGO && salioDelMensaje(lectura.forma_pago, mensaje)) {
      borrador.formaPago = lectura.forma_pago.replace(/\s+/g, ' ')
      anotado.push(`Forma de pago: ${borrador.formaPago}`)
    } else {
      avisos.push('No entendí bien la forma de pago. Escríbela otra vez.')
    }
  }

  for (const [campo, nombre, etiqueta, maximo] of [
    ['observacion', 'la observación', 'Observación', LARGO_MAXIMO_OBSERVACION],
    ['terminos', 'los términos y condiciones', 'Términos y condiciones', LARGO_MAXIMO_TERMINOS],
  ] as const) {
    if (lectura.borrar.includes(campo)) {
      borrador[campo] = undefined
      cambios.push(`Quité ${nombre}.`)
    } else if (lectura[campo].length > maximo) {
      avisos.push(`Escribe más corto ${nombre} (máximo ${maximo} caracteres).`)
    } else if (lectura[campo] && !salioDelMensaje(lectura[campo], mensaje)) {
      avisos.push(`No entendí bien ${nombre}. Escribe otra vez esa parte.`)
    } else if (lectura[campo]) {
      const textoLimpio = limpiarTexto(lectura[campo], maximo)
      borrador[campo] = campo === 'observacion' ? conMayusculaInicial(textoLimpio) : textoLimpio
      anotado.push(`${etiqueta}: ${borrador[campo]}`)
    }
  }
  for (const [campo, nombre] of [['telefono', 'el teléfono'], ['correo', 'el correo']] as const) {
    if (!lectura.borrar.includes(campo)) continue
    borrador.cliente[campo] = undefined
    cambios.push(`Quité ${nombre} del cliente.`)
  }

  if (lectura.fecha_emision || lectura.valida_hasta) {
    const fechas = { ...borrador.fechas }
    if (lectura.fecha_emision) fechas.emision = lectura.fecha_emision
    if (lectura.valida_hasta) fechas.validaHasta = lectura.valida_hasta
    const { errores } = fechasDelBorrador({ ...borrador, fechas }, ahora)
    const error = errores.emision ?? errores.validaHasta
    if (error) {
      avisos.push(`Fechas: ${error.toLowerCase()}. Escríbelas como día/mes/año.`)
    } else {
      borrador.fechas = fechas
      anotado.push('Fechas')
    }
  }

  const cambioOpciones = JSON.stringify(borrador.pendiente) !== JSON.stringify(anterior.pendiente)
  if (agregados.length + cambios.length + anotado.length + avisos.length === 0 && !cambioOpciones) return null

  // Siguiente pregunta: solo lo que falta.
  const { paso } = borrador
  if (borrador.pendiente) borrador.paso = 'elegir'
  else if (borrador.items.length === 0) borrador.paso = 'productos'
  else if (faltanDelCliente(borrador.cliente).length === 0) borrador.paso = pasoFinal(borrador)
  else if (paso === 'elegir' || paso === 'confirmar' || paso === 'fechas') borrador.paso = 'productos'
  else if (paso === 'formaPagoOtra' && borrador.formaPago) borrador.paso = pasoDesde(borrador, 'cliente')
  else if (paso === 'observacion' || paso === 'terminos' || paso === 'formaPago' || paso === 'cliente') {
    borrador.paso = pasoDesde(borrador, paso)
  }

  // El resumen ya muestra todo lo anotado: ahí solo van los avisos y las correcciones.
  const conResumen = borrador.paso === 'confirmar'
  const partes = [
    !conResumen && agregados.length > 0 && `Agregué:\n${agregados.join('\n')}`,
    cambios.join('\n'),
    !conResumen && anotado.length > 0 && `Anoté:\n${anotado.map((a) => `• ${a}`).join('\n')}`,
    avisos.join('\n'),
    preguntaSiguiente(borrador, ahora),
  ]
  return { borrador, acciones: textos(partes.filter(Boolean).join('\n\n')) }
}

/**
 * La IA escoge la presentación que pide el vendedor. Solo devuelve números de la lista: el link sale del JSON.
 * Si no está segura, o lo que escribió no distingue entre dos parecidas, se pregunta con una lista numerada.
 * `null` = la IA no pudo o no encontró ninguna: siguen las reglas.
 */
async function presentacionConIA(
  anterior: Borrador | null,
  mensaje: string,
  interprete: Interprete,
  registrar: (consulta: ConsultaIA) => void,
  ahora: Date,
): Promise<Resultado | null> {
  if (!interprete.elegirPresentacion) return null
  const { eleccion, consulta } = await interprete.elegirPresentacion(mensaje, anterior?.paso ?? 'empresa')
  registrar(consulta)
  if (!eleccion) return null
  const elegidas = [...new Set(eleccion.ids)].flatMap((id) => presentacionPorId(id) ?? []).slice(0, 3)
  if (elegidas.length === 0) return null
  const borrador = borradorSinPresentaciones(anterior)
  if (elegidas.length === 1 && eleccion.segura) {
    const parecidas = confundibles(elegidas[0], mensaje)
    if (parecidas.length === 1) return enviarPresentacion(borrador, elegidas[0], 'ia', mensaje, ahora)
    return ofrecerPresentaciones(borrador, parecidas, '¿Cuál de estas presentaciones?')
  }
  return ofrecerPresentaciones(borrador, elegidas, '¿Cuál de estas presentaciones?')
}

/**
 * Avanza la conversación con ayuda de la IA. Las respuestas cortas y las palabras clave las contestan las reglas,
 * sin consultarla; si la IA falla o no entiende, también siguen las reglas (responder()).
 */
export async function responderConIA(
  anterior: Borrador | null,
  mensaje: string,
  asesorGuardado: AsesorBot | null,
  interprete: Interprete,
  registrar: (consulta: ConsultaIA) => void = () => {},
  ahora = new Date(),
): Promise<Resultado> {
  const porReglas = () => responder(anterior, mensaje, asesorGuardado, ahora, true)

  // Presentaciones: las reglas atienden el título, los alias y las búsquedas claras; la IA, el resto.
  const presentacion = pedidoDePresentacion(anterior, mensaje)
  if (presentacion) {
    const conIA = presentacion.necesitaIA ? await presentacionConIA(anterior, mensaje, interprete, registrar, ahora) : null
    return conIA ?? porReglas()
  }
  let borrador: Borrador = anterior ? structuredClone(anterior) : nuevoBorrador()
  let texto = mensaje

  // "Nueva duocell 2 visitas": empieza otra y sigue con el resto del mensaje.
  const nueva = /^(nueva cotizacion|nueva|empezar|reiniciar) ./.exec(limpio(mensaje))
  if (nueva) {
    borrador = nuevoBorrador()
    texto = quitarPrimerasPalabras(mensaje, nueva[1].split(' ').length)
  }
  borrador.conIA = true
  if (asesorGuardado) borrador.asesor = asesorGuardado

  let encabezado = ''
  if (borrador.paso === 'empresa') {
    const m = limpio(texto)
    const empresaId = empresaElegida(m)
    const pendiente = borrador.textoPendiente
    if (!empresaId) {
      const r = porReglas()
      // Se guarda todo lo escrito (no solo lo que las reglas reconocen): la IA lo lee apenas se elija la empresa.
      if (!nueva && r.borrador?.paso === 'empresa' && !esRespuestaDirecta(borrador, texto)) {
        r.borrador.textoPendiente = [pendiente, texto].filter(Boolean).join('\n')
      }
      return r
    }
    texto = [pendiente, esSoloEmpresa(m) ? '' : texto].filter(Boolean).join('\n')
    if (!texto) return responder(borrador, m, asesorGuardado, ahora, true)
    borrador = { ...borrador, empresaId, paso: 'productos', textoPendiente: undefined }
    encabezado = `Cotización de **${nombreEmpresa(empresaId)}**.\n\n`
  } else if (!borrador.empresaId || esRespuestaDirecta(borrador, texto)) {
    return porReglas()
  }

  const { lectura, consulta } = await interprete.leer(borrador, texto, ahora)
  registrar(consulta)
  // Pidió una presentación sin las palabras que la reconocen ("lo de los tótems de riocentro samborondón").
  if (lectura?.accion === 'presentacion' && !encabezado) {
    const conIA = await presentacionConIA(anterior, texto, interprete, registrar, ahora)
    if (conIA) return conIA
  }
  // El nombre de la empresa que se acaba de elegir no es un pedido de cambiarla.
  if (encabezado && lectura?.accion === 'cambiar_empresa') lectura.accion = 'datos'

  let resultado = lectura && aplicarLectura(borrador, lectura, texto, ahora)
  if (!resultado) {
    const noEntendio = lectura && (borrador.paso === 'productos' || borrador.paso === 'elegir')
    resultado = noEntendio
      ? { borrador, acciones: textos((encabezado ? '' : 'No te entendí.\n\n') + preguntaSiguiente(borrador, ahora)) }
      : responder(borrador, texto, asesorGuardado, ahora, lectura !== null)
  }
  // La pregunta por los primeros productos y el resumen ya dicen de qué empresa es.
  const [primera, ...resto] = resultado.acciones
  if (encabezado && resultado.borrador?.paso !== 'confirmar' && primera?.tipo === 'texto' && !primera.texto.includes('Cotización de **')) {
    return { ...resultado, acciones: [{ ...primera, texto: encabezado + primera.texto }, ...resto] }
  }
  return resultado
}
