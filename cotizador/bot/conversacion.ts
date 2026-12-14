import {
  FORMA_PAGO_OTRA,
  FORMA_PAGO_POR_DEFECTO,
  FORMAS_PAGO,
  LARGO_MAXIMO_FORMA_PAGO,
} from '@cotizador/nucleo/config/condiciones'
import { buscarEmpresa, EMPRESAS } from '@cotizador/nucleo/config/empresas'
import { IVA_PORCENTAJE } from '@cotizador/nucleo/config/impuestos'
import { calcularCotizacion } from '@cotizador/nucleo/domain/calculos'
import { LARGO_MAXIMO_DESCRIPCION_PRODUCTO, LARGO_MAXIMO_OBSERVACION, limpiarTexto } from '@cotizador/nucleo/domain/cotizacion'
import { formatearDolares } from '@cotizador/nucleo/domain/dinero'
import { formatearCantidad } from '@cotizador/nucleo/domain/formato'
import type { IdEmpresa, ItemCotizacion } from '@cotizador/nucleo/domain/tipos'
import { esCorreoValido, validarIdentificacion } from '@cotizador/nucleo/domain/validaciones'
import { normalizar } from '@cotizador/nucleo/domain/buscar'
import { obtenerProductos } from './catalogo'
import { catalogoDe, interpretarPedidos, todosLosProductos } from './interpretar'

// Conversación paso a paso por WhatsApp. Función pura: recibe el borrador y el mensaje,
// devuelve el borrador nuevo y las acciones a ejecutar (enviar texto, pasar a humano, generar PDF).

export const CONSUMIDOR_FINAL = '9999999999999'

export type Paso =
  | 'empresa'
  | 'productos'
  | 'elegir'
  /** Descripción opcional de cada producto (después de DESCRIBIR o LISTO). */
  | 'descripciones'
  /** Nombre, RUC/cédula, dirección y correo (opcional) del cliente, en un solo mensaje. */
  | 'cliente'
  /** Solo para borradores de la versión anterior (antes el correo se pedía aparte). */
  | 'correo'
  | 'observacion'
  /** Forma de pago: se elige de una lista numerada (FORMAS_PAGO). */
  | 'formaPago'
  /** Se eligió "Otra": la forma de pago se escribe. */
  | 'formaPagoOtra'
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
  items: { codigo: string; cantidad: number; descripcion?: string }[]
  cliente: { nombre?: string; identificacion?: string; direccion?: string; correo?: string }
  /** Observación general de la cotización (opcional). */
  observacion?: string
  formaPago?: string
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
/** Terminar de agregar productos y pasar a sus descripciones (además de las de PALABRAS_LISTO). */
const PALABRAS_DESCRIBIR = ['describir', 'descripcion', 'descripciones', 'describirlos', 'agregar descripcion', 'agregar descripciones']
/** Terminar de agregar productos y saltar las descripciones: va directo a la observación. */
const PALABRAS_SIN_DESCRIPCION = [
  'sin descripcion', 'sin descripciones', 'omitir', 'saltar', 'no describir', 'observacion', 'observaciones',
]
const PREGUNTA_MAS_PRODUCTOS = [
  '¿Algo más? Escribe otro *producto*, o:',
  '**DESCRIBIR** para agregar una descripción a cada producto.',
  '**SIN DESCRIPCIÓN** para seguir directo a la observación.',
].join('\n')
const PALABRAS_SI = ['si', 'sii', 's', 'ok', 'okay', 'dale', 'confirmo', 'confirmar', 'correcto', 'de acuerdo', 'generar', 'si generar']
const PALABRAS_SIN_CORREO = ['no', 'no tiene', 'no tengo', 'ninguno', 'ninguna', 'sin correo', 'omitir', 'saltar', 'n a', 'na']
const PALABRAS_SIN_OBSERVACION = [...PALABRAS_SIN_CORREO, 'sin observacion', 'sin observaciones', 'nada', 'ninguna observacion']
const PALABRAS_BORRAR = ['borrar', 'quitar', 'sin descripcion', 'eliminar']
/** "2 en horario nocturno", "2) …", "2. …", "2- …": número del producto + su descripción. */
const NUMERO_DE_PRODUCTO = /^\s*(\d{1,2})\s*[).:-]?\s+([\s\S]+)$/

/**
 * Paso de descripciones con varios productos: un mensaje puede traer una descripción por línea
 * ("1 incluye estructura\n2 con luces neón"). Cada línea que empieza con el número de un producto
 * abre su descripción; las demás líneas siguen la descripción anterior. Un número que no es de un
 * producto, o que ya se usó en el mismo mensaje, se toma como parte del texto ("2 caras impresas").
 */
function separarDescripciones(
  mensaje: string,
  cantidadItems: number,
): { partes: { indice: number; texto: string }[] } | { error: string } {
  const lineas = mensaje.split(/\r?\n/)
  const partes: { indice: number; lineas: string[] }[] = []
  for (const linea of lineas) {
    const conNumero = NUMERO_DE_PRODUCTO.exec(linea)
    const indice = conNumero ? Number(conNumero[1]) - 1 : -1
    const valido = indice >= 0 && indice < cantidadItems && !partes.some((p) => p.indice === indice)
    if (conNumero && (valido || partes.length === 0)) {
      if (!valido) return { error: `No hay un producto ${conNumero[1]}.` }
      partes.push({ indice, lineas: [conNumero[2]] })
    } else if (partes.length > 0) {
      partes[partes.length - 1].lineas.push(linea)
    } else if (linea.trim()) {
      return { error: 'Empieza con el número del producto.' }
    }
  }
  if (partes.length === 0) return { error: 'Empieza con el número del producto.' }
  return { partes: partes.map((p) => ({ indice: p.indice, texto: p.lineas.join('\n') })) }
}

/** "*A*", "*A* y *B*", "*A*, *B* y *C*". */
function unirNombres(nombres: string[]): string {
  return nombres.length <= 1 ? nombres.join('') : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
}
/** Cambiar los datos del asesor guardados. No lleva la palabra "asesor", que pasa la conversación a una persona. */
const PALABRAS_MIS_DATOS = ['mis datos', 'cambiar mis datos', 'cambiar datos', 'mis datos de asesor']
/**
 * Pasos donde se escribe texto libre: ahí "persona", "agente"… dentro de una frase no piden un humano
 * (solo el mensaje "ASESOR" a secas). En los datos del asesor, nunca.
 */
const PASOS_TEXTO_LIBRE: Paso[] = ['descripciones', 'cliente', 'observacion', 'formaPagoOtra', 'asesorNombre', 'asesorCorreo']
/** Pasos de versiones anteriores del bot que pueden quedar guardados en borradores abiertos. */
const PASOS_ANTERIORES: Record<string, Paso> = {
  nombre: 'cliente',
  identificacion: 'cliente',
  direccion: 'cliente',
  descripcion: 'observacion',
}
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
    'Responde con el **número**.',
  ].join('\n')
}

function saludo(): string {
  return [
    '¡Hola! Soy el asistente de cotizaciones.',
    preguntaEmpresa(),
    'Escribe **ASESOR** en cualquier momento para hablar con una persona.',
  ].join('\n\n')
}

/** "2", "duocell", "para tech led" → la empresa; si no, undefined. */
function empresaElegida(m: string): IdEmpresa | undefined {
  if (/^\d+$/.test(m)) return EMPRESAS[Number(m) - 1]?.id
  const sinEspacios = m.replace(/ /g, '')
  const encontradas = EMPRESAS.filter((e) => sinEspacios.includes(normalizar(e.nombreComercial).replace(/[^a-z0-9]/g, '')))
  return encontradas.length === 1 ? encontradas[0].id : undefined
}

/** Opciones de forma de pago tal como se numeran en el mensaje; la última es "Otra (escribir)". */
const OPCIONES_FORMA_PAGO = [...FORMAS_PAGO, FORMA_PAGO_OTRA]

/** "4", "crédito 30 días", "transferencia" → la opción; si no coincide con una sola, undefined. */
function formaPagoElegida(m: string): string | undefined {
  if (/^\d+$/.test(m)) return OPCIONES_FORMA_PAGO[Number(m) - 1]
  if (!m) return undefined
  const encontradas = OPCIONES_FORMA_PAGO.filter((o) => ` ${limpio(o)} `.includes(` ${m} `))
  return encontradas.length === 1 ? encontradas[0] : undefined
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
    `Cotización de **${nombreEmpresa(empresaId)}**.`,
    `Escríbeme los productos y cantidades, por ejemplo: *${ejemplo(empresaId)}*.`,
    'Escribe **PRODUCTOS** para ver la lista, o **NUEVA** para cambiar de empresa.',
  ].join('\n')
}

/** Lista de precios de la empresa, partida en varios mensajes si no cabe en uno. */
function listaProductos(empresaId: IdEmpresa): string[] {
  const lineas = [
    `**Productos de ${nombreEmpresa(empresaId)}**`,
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
    return p ? [{ producto: p, cantidad: i.cantidad, descripcion: i.descripcion }] : []
  })
}

function lineasItems(borrador: Borrador): string[] {
  return itemsDelBorrador(borrador).map(
    (i) =>
      `• ${formatearCantidad(i.cantidad)} × ${i.producto.nombre} — ${formatearDolares(i.cantidad * i.producto.precioCentavos)}` +
      (i.descripcion ? `\n   ${i.descripcion.replace(/\n+/g, ' ')}` : ''),
  )
}

/** "RUC:", "Cédula", "RUC o cédula:", "C.I."… seguido de un separador o del número (no "Rucalinda" ni "Ciudad"). */
const ETIQUETA_IDENTIFICACION =
  /^(?:ruc(?:\s*(?:\/|o)\s*c[eé]dula)?|c[eé]dula(?:\s*(?:\/|o)\s*ruc)?|c\.\s?i\.?|ci|identificaci[oó]n)(?=[\s:=.-]|\d|$)\s*[:=.-]?\s*/i
const ETIQUETAS: [RegExp, 'nombre' | 'identificacion' | 'direccion'][] = [
  [/^(?:nombre(?:\s*o\s*raz[oó]n\s*social)?|raz[oó]n\s*social|cliente)\s*[:=]\s*/i, 'nombre'],
  [/^(?:direcci[oó]n|dir\.?)\s*[:=]\s*/i, 'direccion'],
]

/** "0992670835001", "171003406-5", "CONSUMIDOR FINAL" → la identificación sin espacios ni guiones; si no, undefined. */
function comoIdentificacion(texto: string): string | undefined {
  if (limpio(texto) === 'consumidor final') return CONSUMIDOR_FINAL
  const digitos = texto.replace(/[\s.-]/g, '')
  return /^(\d{10}|\d{13})$/.test(digitos) ? digitos : undefined
}

const ETIQUETA_CORREO = /^(?:correo(?:\s*electr[oó]nico)?|e-?mail|mail)\s*[:=]?\s*/i
const SIN_CORREO = [...PALABRAS_SIN_CORREO, 'no tiene correo', 'sin email', 'no tiene email']

export interface DatosClienteBot {
  nombre?: string
  identificacion?: string
  direccion?: string
  /** Lo que se escribió como correo (sin validar). Vacío o ausente = sin correo. */
  correo?: string
}

/**
 * Datos del cliente escritos en un solo mensaje: nombre, RUC/cédula, dirección y correo (opcional),
 * uno por línea (o separados por comas). Acepta etiquetas ("RUC: …", "Dirección: …", "Correo: …") y
 * cualquier orden si las lleva. El correo se reconoce por la "@" en cualquier línea.
 * Sin etiquetas: lo que va antes de la identificación es el nombre y lo que va después, la dirección.
 */
export function interpretarCliente(mensaje: string): DatosClienteBot {
  const lineas = mensaje.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const todos = (lineas.length > 1 ? lineas : mensaje.split(/[,;]/)).map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean)

  const datos: DatosClienteBot = {}
  // Primero se aparta el correo: con etiqueta, una palabra con "@", o "sin correo".
  const segmentos = todos.filter((segmento) => {
    const conEtiqueta = ETIQUETA_CORREO.test(segmento)
    const valor = segmento.replace(ETIQUETA_CORREO, '').trim()
    if (SIN_CORREO.includes(limpio(conEtiqueta ? valor : segmento))) {
      datos.correo = ''
      return false
    }
    if (conEtiqueta || /^[^\s@]+@[^\s@]*$/.test(segmento)) {
      datos.correo = valor
      return false
    }
    return true
  })

  const sueltos: (string | { id: string })[] = []
  for (const segmento of segmentos) {
    const etiquetado = ETIQUETAS.find(([regla]) => regla.test(segmento))
    if (etiquetado) {
      const [regla, campo] = etiquetado
      datos[campo] = segmento.replace(regla, '').trim()
      continue
    }
    const sinEtiqueta = segmento.replace(ETIQUETA_IDENTIFICACION, '')
    const id = comoIdentificacion(sinEtiqueta) ?? (sinEtiqueta !== segmento ? sinEtiqueta : undefined)
    if (id !== undefined && !datos.identificacion) {
      sueltos.push({ id: comoIdentificacion(id) ?? id.replace(/[\s.-]/g, '') })
      continue
    }
    // Identificación dentro de una frase: "Juan Pérez 1710034065".
    const dentro = /(?:^|\s)(\d{13}|\d{10})(?=\s|$)/.exec(segmento)
    if (dentro && !datos.identificacion && !sueltos.some((s) => typeof s !== 'string')) {
      const antes = segmento
        .slice(0, dentro.index)
        .replace(/[\s,]*(?:ruc|c[eé]dula|c\.?i\.?)\s*[:.]?\s*$/i, '')
        .trim()
      const despues = segmento.slice(dentro.index + dentro[0].length).trim()
      if (antes) sueltos.push(antes)
      sueltos.push({ id: dentro[1] })
      if (despues) sueltos.push(despues)
      continue
    }
    sueltos.push(segmento)
  }

  const posicionId = sueltos.findIndex((s) => typeof s !== 'string')
  const textos = (desde: number, hasta?: number) =>
    sueltos.slice(desde, hasta).filter((s): s is string => typeof s === 'string')
  let antes = posicionId >= 0 ? textos(0, posicionId) : textos(0, 1)
  let despues = posicionId >= 0 ? textos(posicionId + 1) : textos(1)
  if (posicionId >= 0) datos.identificacion ??= (sueltos[posicionId] as { id: string }).id
  // Identificación primero: "1710034065, Juan Pérez, Quito" → el primero que sigue es el nombre.
  if (antes.length === 0 && !datos.nombre) [antes, despues] = [despues.slice(0, 1), despues.slice(1)]
  if (datos.nombre) despues = [...antes, ...despues]
  else if (antes.length > 0) datos.nombre = antes.join(', ')
  if (!datos.direccion && despues.length > 0) datos.direccion = despues.join(', ')
  return datos
}

function resumen(borrador: Borrador): string {
  const { totales } = calcularCotizacion(itemsDelBorrador(borrador), IVA_PORCENTAJE)
  const { nombre, identificacion, direccion, correo } = borrador.cliente
  return [
    `**Resumen de la cotización — ${nombreEmpresa(borrador.empresaId!)}**`,
    ...lineasItems(borrador),
    '',
    `Subtotal: ${formatearDolares(totales.subtotalCentavos)}`,
    `IVA ${IVA_PORCENTAJE} %: ${formatearDolares(totales.ivaCentavos)}`,
    `**Total: ${formatearDolares(totales.totalCentavos)}**`,
    '',
    `**${nombre}**`,
    `${identificacion === CONSUMIDOR_FINAL ? 'Consumidor final' : identificacion}`,
    `${direccion}`,
    `${correo ?? 'sin correo'}`,
    ...(borrador.observacion ? ['', `Observación: ${borrador.observacion}`] : []),
    '',
    `Forma de pago: ${borrador.formaPago ?? FORMA_PAGO_POR_DEFECTO}`,
    `Asesor: ${borrador.asesor ? `${borrador.asesor.nombre} (${borrador.asesor.correo})` : 'sin datos'}`,
    '',
    'Responde **SÍ** para generar el PDF, o **CANCELAR**. Escribe **MIS DATOS** para cambiar los datos del asesor.',
  ].join('\n')
}

function preguntaSiguiente(borrador: Borrador): string {
  switch (borrador.paso) {
    case 'descripciones': {
      const items = itemsDelBorrador(borrador)
      if (items.length === 1) {
        return [
          `¿Quieres agregar una descripción a **${items[0].producto.nombre}**? Por ejemplo: medidas, colores o detalles del trabajo.`,
          'Escríbela en un solo mensaje, o responde **NO** para seguir sin descripción.',
        ].join('\n')
      }
      return [
        '¿Quieres agregar una **descripción** a algún producto? Por ejemplo: medidas, colores o detalles del trabajo.',
        ...items.map((i, n) => `${n + 1}) ${i.producto.nombre}${i.descripcion ? ` — _${i.descripcion.replace(/\n+/g, ' ')}_` : ''}`),
        'Escribe el *número* del producto y su descripción, por ejemplo: *1 de 2 x 1 metros, a full color*.',
        'Para varios productos, **una por línea** en el mismo mensaje.',
        'Cuando termines, o si no hace falta, responde **LISTO**.',
      ].join('\n')
    }
    case 'cliente':
      return [
        'Ahora los datos del cliente **uno por línea**:',
        'Nombre o razón social',
        'RUC o cédula (si no tiene: **CONSUMIDOR FINAL**)',
        'Dirección',
        'Correo (si no tiene, no lo escribas)',
        '',
        'Por ejemplo:',
        'Ferretería El Sol',
        'CONSUMIDOR FINAL',
        'Quito, Av. Amazonas y Colón',
        'compras@ferreteriaelsol.ec',
      ].join('\n')
    case 'correo':
      return '¿Cuál es el correo del cliente? Si no tiene, responde **NO**.'
    case 'observacion':
      return [
        '¿Quieres agregar una **observación** a la cotización? Por ejemplo: tiempo de entrega o condiciones del trabajo.',
        'Escríbela en un solo mensaje, o responde **NO** para seguir sin observación.',
      ].join('\n')
    case 'formaPago':
      return [
        '¿Cuál es la **forma de pago**?',
        ...OPCIONES_FORMA_PAGO.map((o, i) => `${i + 1}) ${o}`),
        'Responde con el **número**.',
      ].join('\n')
    case 'formaPagoOtra':
      return 'Escribe la forma de pago, por ejemplo: *Crédito 15 días*.'
    case 'asesorNombre':
      return 'Ahora tus datos de asesor, para el PDF. ¿Cuál es tu nombre? (solo te lo pido una vez)'
    case 'asesorCorreo':
      return '¿Cuál es tu correo de asesor?'
    case 'empresa':
      return preguntaEmpresa()
    case 'productos':
      return borrador.items.length === 0 && borrador.empresaId
        ? pedirProductos(borrador.empresaId)
        : PREGUNTA_MAS_PRODUCTOS
    case 'confirmar':
      return resumen(borrador)
    default:
      return PREGUNTA_MAS_PRODUCTOS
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
      acciones: [texto(`No encontré ese producto. Escribe **PRODUCTOS** para ver la lista.\n\n${PREGUNTA_MAS_PRODUCTOS}`)],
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
  // Borradores guardados con pasos o campos de una versión anterior del bot.
  borrador.paso = PASOS_ANTERIORES[borrador.paso] ?? borrador.paso
  const conDescripcionAntigua = borrador as Borrador & { descripcion?: string }
  if (conDescripcionAntigua.descripcion && !borrador.observacion) borrador.observacion = conDescripcionAntigua.descripcion
  delete conDescripcionAntigua.descripcion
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
  const textoLibre = PASOS_TEXTO_LIBRE.includes(borrador.paso)
  const pideAsesor = textoLibre
    ? PALABRAS_ASESOR.includes(m) && borrador.paso !== 'asesorNombre' && borrador.paso !== 'asesorCorreo'
    : m.split(' ').some((p) => PALABRAS_ASESOR.includes(p))
  if (pideAsesor) {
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
        return { borrador: r.borrador, acciones: r.acciones.map((a) => ('texto' in a ? texto(`Cotización de **${nombreEmpresa(empresaId)}**.\n\n${a.texto}`) : a)) }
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
      const sinDescripcion = PALABRAS_SIN_DESCRIPCION.includes(m)
      if (sinDescripcion || PALABRAS_LISTO.includes(m) || PALABRAS_DESCRIBIR.includes(m)) {
        if (borrador.items.length === 0) {
          return { borrador, acciones: [texto(`Aún no agregaste productos.\n\n${pedirProductos(borrador.empresaId!)}`)] }
        }
        borrador.paso = sinDescripcion ? 'observacion' : 'descripciones'
        return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
      }
      return procesarProductos({ ...borrador, empresaId: borrador.empresaId! }, mensaje)
    }

    case 'descripciones': {
      if (PALABRAS_LISTO.includes(m) || PALABRAS_SIN_OBSERVACION.includes(m)) {
        borrador.paso = 'observacion'
        return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
      }
      const items = itemsDelBorrador(borrador)
      let partes: { indice: number; texto: string }[]
      if (items.length === 1) {
        // Un solo producto: no hace falta el número ("1 de 2 x 1 metros" o "de 2 x 1 metros").
        const conNumero = NUMERO_DE_PRODUCTO.exec(mensaje)
        partes = [{ indice: 0, texto: conNumero && conNumero[1] === '1' ? conNumero[2] : mensaje }]
      } else {
        // Varios productos: puede venir una descripción por línea ("1 xxx\n2 yyy") en el mismo mensaje.
        const separado = separarDescripciones(mensaje, items.length)
        if ('error' in separado) {
          return { borrador, acciones: [texto(`${separado.error}\n\n${preguntaSiguiente(borrador)}`)] }
        }
        partes = separado.partes
      }
      // Primero se valida todo y después se guarda, para no dejar el mensaje aplicado a medias.
      const cambios: { indice: number; descripcion?: string }[] = []
      for (const parte of partes) {
        const nombreProducto = items[parte.indice].producto.nombre
        if (PALABRAS_BORRAR.includes(limpio(parte.texto))) {
          cambios.push({ indice: parte.indice })
          continue
        }
        if (parte.texto.trim().length > LARGO_MAXIMO_DESCRIPCION_PRODUCTO) {
          const de = partes.length > 1 ? ` de **${nombreProducto}**` : ''
          return {
            borrador,
            acciones: [texto(`La descripción${de} es muy larga (máximo ${LARGO_MAXIMO_DESCRIPCION_PRODUCTO} caracteres). Escríbela más corta.`)],
          }
        }
        const descripcion = limpiarTexto(parte.texto, LARGO_MAXIMO_DESCRIPCION_PRODUCTO)
        if (descripcion.length >= 2) cambios.push({ indice: parte.indice, descripcion })
      }
      if (cambios.length === 0) return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
      const agregadas: string[] = []
      const quitadas: string[] = []
      for (const cambio of cambios) {
        const item = borrador.items.find((i) => i.codigo === items[cambio.indice].producto.codigo)!
        item.descripcion = cambio.descripcion
        ;(cambio.descripcion ? agregadas : quitadas).push(`**${items[cambio.indice].producto.nombre}**`)
      }
      const aviso = [
        agregadas.length > 0 && `Listo, agregué la descripción a ${unirNombres(agregadas)}.`,
        quitadas.length > 0 && `Quité la descripción de ${unirNombres(quitadas)}.`,
      ].filter(Boolean).join('\n')
      if (items.length === 1) {
        borrador.paso = 'observacion'
        return { borrador, acciones: [texto(`${aviso}\n\n${preguntaSiguiente(borrador)}`)] }
      }
      return {
        borrador,
        acciones: [texto(`${aviso}\n\n¿Otra? Escribe el número del producto y su descripción (*una por línea*), o **LISTO** para continuar.`)],
      }
    }

    case 'cliente': {
      const datos = interpretarCliente(mensaje)
      const faltan = [
        !datos.nombre && 'el nombre o razón social',
        !datos.identificacion && 'el RUC o la cédula',
        !datos.direccion && 'la dirección',
      ].filter(Boolean)
      if (faltan.length > 0) {
        const lista = faltan.length === 1 ? faltan[0] : `${faltan.slice(0, -1).join(', ')} y ${faltan[faltan.length - 1]}`
        return { borrador, acciones: [texto(`Me falta ${lista}. Escribe todos los datos juntos, en un solo mensaje.\n\n${preguntaSiguiente(borrador)}`)] }
      }
      const { nombre, identificacion, direccion } = datos as Required<typeof datos>
      const correo = datos.correo?.trim() || undefined
      const error = validarIdentificacion(identificacion)
      const problema = error
        ? `${error}.`
        : nombre.length < 3 || nombre.length > 120
          ? 'Revisa el nombre o la razón social del cliente.'
          : direccion.length < 3 || direccion.length > 200
            ? 'Revisa la dirección del cliente (ciudad y calle).'
            : correo && !esCorreoValido(correo)
              ? 'Ese correo no parece válido.'
              : undefined
      if (problema) {
        return { borrador, acciones: [texto(`${problema} Escribe otra vez todos los datos en un solo mensaje.\n\n${preguntaSiguiente(borrador)}`)] }
      }
      borrador.cliente = { ...borrador.cliente, nombre, identificacion, direccion, correo }
      borrador.paso = borrador.asesor ? 'confirmar' : 'asesorNombre'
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
      // Solo borradores del flujo viejo: los datos del cliente ya están, así que va directo al resumen.
      borrador.paso = borrador.asesor ? 'confirmar' : 'asesorNombre'
      return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
    }

    case 'observacion': {
      if (PALABRAS_SIN_OBSERVACION.includes(m)) {
        borrador.observacion = undefined
      } else {
        const observacion = limpiarTexto(mensaje, LARGO_MAXIMO_OBSERVACION)
        if (mensaje.trim().length > LARGO_MAXIMO_OBSERVACION) {
          return {
            borrador,
            acciones: [texto(`La observación es muy larga (máximo ${LARGO_MAXIMO_OBSERVACION} caracteres). Escríbela más corta, o responde **NO**.`)],
          }
        }
        if (observacion.length < 3) return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
        borrador.observacion = observacion
      }
      borrador.paso = 'formaPago'
      return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
    }

    case 'formaPago': {
      const elegida = formaPagoElegida(m)
      if (!elegida) {
        return { borrador, acciones: [texto(`No reconocí esa forma de pago.\n\n${preguntaSiguiente(borrador)}`)] }
      }
      if (elegida === FORMA_PAGO_OTRA) {
        borrador.paso = 'formaPagoOtra'
      } else {
        borrador.formaPago = elegida
        borrador.paso = 'cliente'
      }
      return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
    }

    case 'formaPagoOtra': {
      const formaPago = mensaje.trim().replace(/\s+/g, ' ')
      if (formaPago.length > LARGO_MAXIMO_FORMA_PAGO) {
        return {
          borrador,
          acciones: [texto(`La forma de pago es muy larga (máximo ${LARGO_MAXIMO_FORMA_PAGO} caracteres). Escríbela más corta.`)],
        }
      }
      if (formaPago.length < 3) return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
      borrador.formaPago = formaPago
      borrador.paso = 'cliente'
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
      const aviso = `Guardé tus datos: ${asesorNuevo.nombre} (${asesorNuevo.correo}). Para cambiarlos escribe **MIS DATOS**.`
      return { borrador, acciones: [texto(`${aviso}\n\n${preguntaSiguiente(borrador)}`)], asesorNuevo }
    }

    case 'confirmar': {
      if (PALABRAS_SI.includes(m)) return { borrador, acciones: [{ tipo: 'generar' }] }
      return {
        borrador,
        acciones: [texto('Responde **SÍ** para generar el PDF. Escribe **NUEVA** para empezar de nuevo o **ASESOR** para hablar con una persona.')],
      }
    }
  }
}
