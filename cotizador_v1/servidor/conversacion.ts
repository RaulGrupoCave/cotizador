import { buscarEmpresa, EMPRESAS } from '../src/config/empresas'
import { IVA_PORCENTAJE } from '../src/config/impuestos'
import { calcularCotizacion } from '../src/domain/calculos'
import { LARGO_MAXIMO_DESCRIPCION, limpiarDescripcion } from '../src/domain/cotizacion'
import { formatearDolares } from '../src/domain/dinero'
import { formatearCantidad } from '../src/domain/formato'
import type { IdEmpresa, ItemCotizacion } from '../src/domain/tipos'
import { esCorreoValido, validarIdentificacion } from '../src/domain/validaciones'
import { normalizar } from '../src/features/items/buscar'
import { obtenerProductos } from './catalogo'
import { catalogoDe, interpretarPedidos, todosLosProductos } from './interpretar'

// Conversación paso a paso por WhatsApp. Función pura: recibe el borrador y el mensaje,
// devuelve el borrador nuevo y las acciones a ejecutar (enviar texto, pasar a humano, generar PDF).

export const CONSUMIDOR_FINAL = '9999999999999'

export type Paso =
  | 'empresa'
  | 'productos'
  | 'elegir'
  | 'nombre'
  | 'identificacion'
  | 'direccion'
  | 'correo'
  | 'descripcion'
  | 'asesorNombre'
  | 'asesorCorreo'
  | 'confirmar'

/** Asesor que arma la cotización por WhatsApp (sale en el PDF). Se recuerda por contacto. */
export interface AsesorBot {
  nombre: string
  correo: string
}

export interface Borrador {
  paso: Paso
  /** Empresa que emite la cotización; se elige al empezar (paso "empresa"). */
  empresaId?: IdEmpresa
  /** Productos escritos antes de elegir la empresa: se agregan apenas se elige. */
  textoPendiente?: string
  items: { codigo: string; cantidad: number }[]
  cliente: { nombre?: string; identificacion?: string; direccion?: string; correo?: string }
  /** Descripción u observaciones generales de la cotización (opcional). */
  descripcion?: string
  /** Asesor con el que se va a generar el PDF (el guardado del contacto o el que acaba de escribir). */
  asesor?: AsesorBot
  /** Nombre del asesor mientras se pide su correo. */
  asesorNombre?: string
  /** Paso al que se vuelve después de pedir los datos del asesor (MIS DATOS en medio de la cotización). */
  pasoTrasAsesor?: Paso
  /** Pedido ambiguo esperando que el cliente elija una opción numerada. */
  pendiente?: { cantidad: number; opciones: { empresaId: IdEmpresa; codigo: string }[] }
}

export type Accion =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'humano'; texto: string; motivo: string }
  /** Generar y enviar el PDF con los datos del borrador (paso "confirmar"). */
  | { tipo: 'generar' }

export interface Resultado {
  borrador: Borrador | null
  acciones: Accion[]
  /** Datos del asesor recién escritos: se guardan para las próximas cotizaciones de este contacto. */
  asesorNuevo?: AsesorBot
}

const PALABRAS_ASESOR = ['asesor', 'asesora', 'humano', 'persona', 'agente', 'vendedor', 'vendedora']
const PALABRAS_LISTO = ['listo', 'lista', 'ya', 'nada mas', 'eso es todo', 'eso seria todo', 'es todo', 'no', 'ninguno', 'continuar', 'siguiente', 'fin']
const PALABRAS_SI = ['si', 'sii', 's', 'ok', 'okay', 'dale', 'confirmo', 'confirmar', 'correcto', 'de acuerdo', 'generar', 'si generar']
const PALABRAS_SIN_CORREO = ['no', 'no tiene', 'no tengo', 'ninguno', 'ninguna', 'sin correo', 'omitir', 'saltar', 'n a', 'na']
const PALABRAS_SIN_DESCRIPCION = [...PALABRAS_SIN_CORREO, 'sin descripcion', 'nada', 'ninguna descripcion']
/** Cambiar los datos del asesor guardados. No lleva la palabra "asesor", que pasa la conversación a una persona. */
const PALABRAS_MIS_DATOS = ['mis datos', 'cambiar mis datos', 'cambiar datos', 'mis datos de asesor']
/** Pasos donde se escribe texto libre: ahí "persona", "agente"… no piden un humano. */
const PASOS_TEXTO_LIBRE: Paso[] = ['descripcion', 'asesorNombre', 'asesorCorreo']
const PALABRAS_LISTA = [
  'productos', 'producto', 'lista', 'catalogo', 'menu', 'precios', 'precio', 'lista de precios',
  'lista de productos', 'ver productos', 'ver lista', 'ver catalogo',
]

/** Límite de un mensaje de texto de WhatsApp (4096) con margen. */
const LARGO_MAXIMO_MENSAJE = 3500

function nuevoBorrador(): Borrador {
  return { paso: 'empresa', items: [], cliente: {} }
}

/** Minúsculas, sin tildes ni signos al final: "¡Sí!" → "si". */
function limpio(texto: string): string {
  return normalizar(texto).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
}

/**
 * Quita las primeras `n` palabras del mensaje original, conservando el resto tal cual
 * (comas y decimales como "3,5" se necesitan para separar los pedidos).
 */
function quitarPrimerasPalabras(mensaje: string, n: number): string {
  const palabra = String.raw`[^\s,;:.!?¡¿]+`
  return mensaje.replace(new RegExp(String.raw`^[\s¡¿!]*(?:${palabra}[\s,;:.!?]*){${n}}`, 'u'), '').trim()
}

function texto(t: string): Accion {
  return { tipo: 'texto', texto: t }
}

function nombreEmpresa(id: IdEmpresa): string {
  return buscarEmpresa(id)?.nombreComercial ?? id
}

function producto(empresaId: IdEmpresa, codigo: string) {
  return obtenerProductos(empresaId).find((p) => p.codigo === codigo)
}

function preguntaEmpresa(): string {
  return [
    '¿Para qué empresa es la cotización?',
    ...EMPRESAS.map((e, i) => `${i + 1}) ${e.nombreComercial}`),
    'Responde con el número.',
  ].join('\n')
}

function saludo(): string {
  return [
    '¡Hola! Soy el asistente de cotizaciones.',
    preguntaEmpresa(),
    'Escribe *ASESOR* en cualquier momento para hablar con una persona.',
  ].join('\n\n')
}

/** "2", "duocell", "para tech led" → la empresa; si no, undefined. */
function empresaElegida(m: string): IdEmpresa | undefined {
  if (/^\d+$/.test(m)) return EMPRESAS[Number(m) - 1]?.id
  const sinEspacios = m.replace(/ /g, '')
  const encontradas = EMPRESAS.filter((e) => sinEspacios.includes(normalizar(e.nombreComercial).replace(/[^a-z0-9]/g, '')))
  return encontradas.length === 1 ? encontradas[0].id : undefined
}

/** Ejemplo de pedido con dos productos de nombre corto de la lista: "2 servicio de instalación, 1 letrero híbrido". */
function ejemplo(empresaId: IdEmpresa): string {
  const elegidos: string[] = []
  for (const p of obtenerProductos(empresaId)) {
    const nombre = p.nombre.toLowerCase()
    if (nombre.length > 25 || elegidos.some((e) => e.split(' ')[0] === nombre.split(' ')[0])) continue
    elegidos.push(nombre)
    if (elegidos.length === 2) break
  }
  return elegidos.map((n, i) => `${2 - i} ${n}`).join(', ')
}

function pedirProductos(empresaId: IdEmpresa): string {
  return [
    `Cotización de *${nombreEmpresa(empresaId)}*.`,
    `Escríbeme los productos y cantidades, por ejemplo: *${ejemplo(empresaId)}*.`,
    'Escribe *PRODUCTOS* para ver la lista, o *NUEVA* para cambiar de empresa.',
  ].join('\n')
}

/** Lista de precios de la empresa, partida en varios mensajes si no cabe en uno. */
function listaProductos(empresaId: IdEmpresa): string[] {
  const lineas = [
    `*Productos de ${nombreEmpresa(empresaId)}*`,
    ...obtenerProductos(empresaId).map(
      (p) => `• ${p.nombre} — ${formatearDolares(p.precioCentavos)}${p.unidad === 'unidad' ? '' : ` / ${p.unidad}`} (${p.codigo})`,
    ),
    '',
    'Precios sin IVA. Escribe el producto y la cantidad, o el código.',
  ]
  const mensajes: string[] = []
  let actual = ''
  for (const linea of lineas) {
    if (actual && actual.length + linea.length + 1 > LARGO_MAXIMO_MENSAJE) {
      mensajes.push(actual)
      actual = ''
    }
    actual = actual ? `${actual}\n${linea}` : linea
  }
  if (actual) mensajes.push(actual)
  return mensajes
}

/** Ítems del borrador con su producto actual de la lista de precios. */
export function itemsDelBorrador(borrador: Borrador): ItemCotizacion[] {
  if (!borrador.empresaId) return []
  const empresaId = borrador.empresaId
  return borrador.items.flatMap((i) => {
    const p = producto(empresaId, i.codigo)
    return p ? [{ producto: p, cantidad: i.cantidad }] : []
  })
}

function lineasItems(borrador: Borrador): string[] {
  return itemsDelBorrador(borrador).map(
    (i) => `• ${formatearCantidad(i.cantidad)} × ${i.producto.nombre} — ${formatearDolares(i.cantidad * i.producto.precioCentavos)}`,
  )
}

function resumen(borrador: Borrador): string {
  const { totales } = calcularCotizacion(itemsDelBorrador(borrador), IVA_PORCENTAJE)
  const { nombre, identificacion, direccion, correo } = borrador.cliente
  return [
    `*Resumen de la cotización — ${nombreEmpresa(borrador.empresaId!)}*`,
    ...lineasItems(borrador),
    '',
    `Subtotal: ${formatearDolares(totales.subtotalCentavos)}`,
    `IVA ${IVA_PORCENTAJE} %: ${formatearDolares(totales.ivaCentavos)}`,
    `*Total: ${formatearDolares(totales.totalCentavos)}*`,
    '',
    `Cliente: ${nombre}`,
    `RUC / Cédula: ${identificacion === CONSUMIDOR_FINAL ? 'Consumidor final' : identificacion}`,
    `Dirección: ${direccion}`,
    `Correo: ${correo ?? 'sin correo'}`,
    ...(borrador.descripcion ? ['', `Descripción: ${borrador.descripcion}`] : []),
    '',
    `Asesor: ${borrador.asesor ? `${borrador.asesor.nombre} (${borrador.asesor.correo})` : 'sin datos'}`,
    '',
    'Responde *SÍ* para generar el PDF, o *CANCELAR*. Escribe *MIS DATOS* para cambiar los datos del asesor.',
  ].join('\n')
}

function preguntaSiguiente(borrador: Borrador): string {
  switch (borrador.paso) {
    case 'nombre':
      return '¿A nombre de quién va la cotización? (nombre o razón social)'
    case 'identificacion':
      return '¿Cuál es el RUC o la cédula? Si no tiene, responde *CONSUMIDOR FINAL*.'
    case 'direccion':
      return '¿Cuál es la dirección?'
    case 'correo':
      return '¿Cuál es el correo del cliente? Si no tiene, responde *NO*.'
    case 'descripcion':
      return [
        '¿Quieres agregar una descripción a la cotización? Por ejemplo: tiempo de entrega, medidas o detalles del trabajo.',
        'Escríbela en un solo mensaje, o responde *NO* para seguir sin descripción.',
      ].join('\n')
    case 'asesorNombre':
      return 'Ahora tus datos de asesor, para el PDF. ¿Cuál es tu nombre? (solo te lo pido una vez)'
    case 'asesorCorreo':
      return '¿Cuál es tu correo de asesor?'
    case 'empresa':
      return preguntaEmpresa()
    case 'productos':
      return borrador.items.length === 0 && borrador.empresaId
        ? pedirProductos(borrador.empresaId)
        : '¿Algo más? Escribe otro producto, o *LISTO* para continuar.'
    case 'confirmar':
      return resumen(borrador)
    default:
      return '¿Algo más? Escribe otro producto, o *LISTO* para continuar.'
  }
}

function agregarItem(borrador: Borrador, empresaId: IdEmpresa, codigo: string, cantidad: number) {
  borrador.empresaId = empresaId
  const existente = borrador.items.find((i) => i.codigo === codigo)
  if (existente) existente.cantidad = Math.round((existente.cantidad + cantidad) * 100) / 100
  else borrador.items.push({ codigo, cantidad })
}

function opcionesNumeradas(opciones: { empresaId: IdEmpresa; codigo: string }[]): string {
  return opciones
    .map((o, i) => {
      const p = producto(o.empresaId, o.codigo)
      return `${i + 1}) ${p?.nombre ?? o.codigo} — ${p ? formatearDolares(p.precioCentavos) : ''}`
    })
    .join('\n')
}

/** Busca los productos del mensaje en la lista de la empresa elegida. */
function procesarProductos(borrador: Borrador & { empresaId: IdEmpresa }, mensaje: string): Resultado {
  const pedidos = interpretarPedidos(mensaje, catalogoDe(borrador.empresaId))
  const agregados: string[] = []
  const noEncontrados: string[] = []
  const cantidadesInvalidas: string[] = []
  let ambiguo: Borrador['pendiente']

  for (const pedido of pedidos) {
    const candidatos = pedido.candidatos
    if (candidatos.length === 0) {
      noEncontrados.push(pedido.texto)
    } else if (pedido.cantidad <= 0) {
      cantidadesInvalidas.push(pedido.texto)
    } else if (candidatos.length === 1) {
      const [c] = candidatos
      agregarItem(borrador, c.empresaId, c.producto.codigo, pedido.cantidad)
      agregados.push(`${formatearCantidad(pedido.cantidad)} × ${c.producto.nombre}`)
    } else if (!ambiguo) {
      ambiguo = {
        cantidad: pedido.cantidad,
        opciones: candidatos.slice(0, 9).map((c) => ({ empresaId: c.empresaId, codigo: c.producto.codigo })),
      }
    } else {
      noEncontrados.push(pedido.texto)
    }
  }

  // No se reconoció nada: se recuerda cómo pedir (aún sin productos) o se ofrece la lista.
  if (agregados.length === 0 && !ambiguo && cantidadesInvalidas.length === 0) {
    if (borrador.items.length === 0) {
      return { borrador, acciones: [texto(`No encontré ese producto.\n\n${pedirProductos(borrador.empresaId)}`)] }
    }
    return {
      borrador,
      acciones: [texto('No encontré ese producto. Escribe *PRODUCTOS* para ver la lista, o *LISTO* para continuar.')],
    }
  }

  const partes: string[] = []
  if (agregados.length > 0) partes.push(`Agregué:\n${agregados.map((a) => `• ${a}`).join('\n')}`)
  if (noEncontrados.length > 0) partes.push(`No encontré: ${noEncontrados.map((t) => `"${t}"`).join(', ')}.`)
  if (cantidadesInvalidas.length > 0) partes.push(`Revisa la cantidad de: ${cantidadesInvalidas.map((t) => `"${t}"`).join(', ')}.`)

  if (ambiguo) {
    borrador.pendiente = ambiguo
    borrador.paso = 'elegir'
    partes.push(`¿Cuál de estos quieres?\n${opcionesNumeradas(ambiguo.opciones)}\nResponde con el número.`)
  } else if (borrador.items.length > 0) {
    partes.push(preguntaSiguiente(borrador))
  }
  return { borrador, acciones: [texto(partes.join('\n\n'))] }
}

/**
 * Avanza la conversación con un mensaje de texto del cliente.
 * `asesorGuardado`: datos del asesor que ya se guardaron para este contacto (si hay, no se vuelven a pedir).
 */
export function responder(anterior: Borrador | null, mensaje: string, asesorGuardado?: AsesorBot | null): Resultado {
  const m = limpio(mensaje)
  const borrador: Borrador = anterior ? structuredClone(anterior) : nuevoBorrador()
  // Borradores de antes de elegir empresa (versión anterior del bot): se pregunta la empresa.
  if (!borrador.empresaId && !['empresa', 'asesorNombre', 'asesorCorreo'].includes(borrador.paso)) {
    Object.assign(borrador, nuevoBorrador())
  }
  if (asesorGuardado) borrador.asesor = asesorGuardado

  // Comandos que funcionan en cualquier paso.
  if (PALABRAS_MIS_DATOS.includes(m) && borrador.paso !== 'asesorNombre' && borrador.paso !== 'asesorCorreo') {
    borrador.pasoTrasAsesor = borrador.paso === 'elegir' ? 'productos' : borrador.paso
    borrador.pendiente = undefined
    borrador.paso = 'asesorNombre'
    return { borrador, acciones: [texto('¿Cuál es tu nombre de asesor? Sale en el PDF de tus cotizaciones.')] }
  }
  if (!PASOS_TEXTO_LIBRE.includes(borrador.paso) && m.split(' ').some((p) => PALABRAS_ASESOR.includes(p))) {
    return {
      borrador: anterior,
      acciones: [{ tipo: 'humano', texto: 'Te comunico con un asesor. En breve te responde una persona.', motivo: 'El cliente pidió un asesor.' }],
    }
  }
  if (m === 'cancelar' || m === 'cancela') {
    return { borrador: null, acciones: [texto('Listo, cancelé la cotización. Escríbeme cuando quieras empezar otra.')] }
  }
  // NUEVA sola, o seguida de productos: "nueva 1 pantalla led y 3 reflectores".
  const nueva = /^(nueva cotizacion|nueva|empezar|reiniciar)(?: (.*))?$/.exec(m)
  if (nueva) {
    const resto = nueva[2] ? quitarPrimerasPalabras(mensaje, nueva[1].split(' ').length) : ''
    const otra: Borrador = { ...nuevoBorrador(), textoPendiente: resto || undefined }
    return { borrador: otra, acciones: [texto(`Empecemos una nueva cotización.\n\n${preguntaEmpresa()}`)] }
  }
  if (PALABRAS_LISTA.includes(m)) {
    if (!borrador.empresaId) return { borrador, acciones: [texto(`Primero elige la empresa.\n\n${preguntaEmpresa()}`)] }
    return { borrador, acciones: listaProductos(borrador.empresaId).map(texto) }
  }

  switch (borrador.paso) {
    case 'empresa': {
      const empresaId = empresaElegida(m)
      if (!empresaId) {
        // Productos escritos antes de elegir la empresa: se guardan para no tener que repetirlos.
        const traeProductos = interpretarPedidos(mensaje, todosLosProductos()).some((p) => p.candidatos.length > 0)
        if (traeProductos) borrador.textoPendiente = mensaje
        if (traeProductos) {
          const aviso = 'Primero dime para qué empresa es la cotización y enseguida agrego esos productos.'
          return { borrador, acciones: [texto(`${aviso}\n\n${preguntaEmpresa()}`)] }
        }
        return { borrador, acciones: [texto(anterior === null ? saludo() : preguntaEmpresa())] }
      }
      const conEmpresa = { ...borrador, empresaId, paso: 'productos' as const, textoPendiente: undefined }
      if (borrador.textoPendiente) {
        const r = procesarProductos(conEmpresa, borrador.textoPendiente)
        return { borrador: r.borrador, acciones: r.acciones.map((a) => ('texto' in a ? texto(`Cotización de *${nombreEmpresa(empresaId)}*.\n\n${a.texto}`) : a)) }
      }
      return { borrador: conEmpresa, acciones: [texto(pedirProductos(empresaId))] }
    }

    case 'elegir': {
      const pendiente = borrador.pendiente
      const indice = /^\d+$/.test(m) ? Number(m) - 1 : -1
      borrador.pendiente = undefined
      borrador.paso = 'productos'
      if (pendiente && indice >= 0 && indice < pendiente.opciones.length) {
        const opcion = pendiente.opciones[indice]
        agregarItem(borrador, opcion.empresaId, opcion.codigo, pendiente.cantidad)
        const p = producto(opcion.empresaId, opcion.codigo)
        return {
          borrador,
          acciones: [texto(`Agregué: ${formatearCantidad(pendiente.cantidad)} × ${p?.nombre}\n\n${preguntaSiguiente(borrador)}`)],
        }
      }
      return procesarProductos({ ...borrador, empresaId: borrador.empresaId! }, mensaje)
    }

    case 'productos': {
      if (PALABRAS_LISTO.includes(m)) {
        if (borrador.items.length === 0) {
          return { borrador, acciones: [texto(`Aún no agregaste productos.\n\n${pedirProductos(borrador.empresaId!)}`)] }
        }
        borrador.paso = 'nombre'
        return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
      }
      return procesarProductos({ ...borrador, empresaId: borrador.empresaId! }, mensaje)
    }

    case 'nombre': {
      const nombre = mensaje.trim().replace(/\s+/g, ' ')
      if (nombre.length < 3 || nombre.length > 120) {
        return { borrador, acciones: [texto('Escribe el nombre completo o la razón social del cliente.')] }
      }
      borrador.cliente.nombre = nombre
      borrador.paso = 'identificacion'
      return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
    }

    case 'identificacion': {
      const valor = m === 'consumidor final' ? CONSUMIDOR_FINAL : mensaje.replace(/[\s.-]/g, '')
      const error = validarIdentificacion(valor)
      if (error) {
        return { borrador, acciones: [texto(`${error}. ${preguntaSiguiente(borrador)}`)] }
      }
      borrador.cliente.identificacion = valor
      borrador.paso = 'direccion'
      return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
    }

    case 'direccion': {
      const direccion = mensaje.trim().replace(/\s+/g, ' ')
      if (direccion.length < 3 || direccion.length > 200) {
        return { borrador, acciones: [texto('Escribe la dirección del cliente (ciudad y calle).')] }
      }
      borrador.cliente.direccion = direccion
      borrador.paso = 'correo'
      return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
    }

    case 'correo': {
      const correo = mensaje.trim()
      if (PALABRAS_SIN_CORREO.includes(m)) {
        borrador.cliente.correo = undefined
      } else if (esCorreoValido(correo)) {
        borrador.cliente.correo = correo
      } else {
        return { borrador, acciones: [texto(`Ese correo no parece válido. ${preguntaSiguiente(borrador)}`)] }
      }
      borrador.paso = 'descripcion'
      return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
    }

    case 'descripcion': {
      if (PALABRAS_SIN_DESCRIPCION.includes(m)) {
        borrador.descripcion = undefined
      } else {
        const descripcion = limpiarDescripcion(mensaje)
        if (mensaje.trim().length > LARGO_MAXIMO_DESCRIPCION) {
          return {
            borrador,
            acciones: [texto(`La descripción es muy larga (máximo ${LARGO_MAXIMO_DESCRIPCION} caracteres). Escríbela más corta, o responde *NO*.`)],
          }
        }
        if (descripcion.length < 3) return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
        borrador.descripcion = descripcion
      }
      borrador.paso = borrador.asesor ? 'confirmar' : 'asesorNombre'
      return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
    }

    case 'asesorNombre': {
      const nombre = mensaje.trim().replace(/\s+/g, ' ')
      if (nombre.length < 3 || nombre.length > 80) {
        return { borrador, acciones: [texto('Escribe tu nombre completo de asesor.')] }
      }
      borrador.asesorNombre = nombre
      borrador.paso = 'asesorCorreo'
      return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
    }

    case 'asesorCorreo': {
      const correo = mensaje.trim()
      if (!esCorreoValido(correo)) {
        return { borrador, acciones: [texto(`Ese correo no parece válido. ${preguntaSiguiente(borrador)}`)] }
      }
      const asesorNuevo: AsesorBot = { nombre: borrador.asesorNombre ?? '', correo }
      borrador.asesor = asesorNuevo
      borrador.asesorNombre = undefined
      borrador.paso = borrador.pasoTrasAsesor ?? 'confirmar'
      borrador.pasoTrasAsesor = undefined
      const aviso = `Guardé tus datos: ${asesorNuevo.nombre} (${asesorNuevo.correo}). Para cambiarlos escribe *MIS DATOS*.`
      return { borrador, acciones: [texto(`${aviso}\n\n${preguntaSiguiente(borrador)}`)], asesorNuevo }
    }

    case 'confirmar': {
      if (PALABRAS_SI.includes(m)) return { borrador, acciones: [{ tipo: 'generar' }] }
      return {
        borrador,
        acciones: [texto('Responde *SÍ* para generar el PDF. Escribe *NUEVA* para empezar de nuevo o *ASESOR* para hablar con una persona.')],
      }
    }
  }
}
