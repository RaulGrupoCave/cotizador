import {
  FORMA_PAGO_OTRA,
  FORMA_PAGO_POR_DEFECTO,
  FORMAS_PAGO,
  LARGO_MAXIMO_FORMA_PAGO,
} from '@cotizador/nucleo/config/condiciones'
import { buscarEmpresa, EMPRESAS } from '@cotizador/nucleo/config/empresas'
import { IVA_PORCENTAJE } from '@cotizador/nucleo/config/impuestos'
import { calcularCotizacion } from '@cotizador/nucleo/domain/calculos'
import {
  LARGO_MAXIMO_DESCRIPCION_PRODUCTO,
  LARGO_MAXIMO_OBSERVACION,
  LARGO_MAXIMO_TERMINOS,
  limpiarTexto,
} from '@cotizador/nucleo/domain/cotizacion'
import { formatearDolares } from '@cotizador/nucleo/domain/dinero'
import { resolverFechas, type FechasEscritas, type FechasResueltas } from '@cotizador/nucleo/domain/fechas'
import { formatearCantidad, formatearFecha } from '@cotizador/nucleo/domain/formato'
import type { IdEmpresa, ItemCotizacion } from '@cotizador/nucleo/domain/tipos'
import { esCorreoValido, esTelefonoValido, validarIdentificacion } from '@cotizador/nucleo/domain/validaciones'
import { compactar, normalizar } from '@cotizador/nucleo/domain/buscar'
import { obtenerProductos } from './catalogo'
import { catalogoDe, interpretarPedidos, todosLosProductos } from './interpretar'
import {
  confundibles,
  leerPedidoPresentacion,
  MAXIMO_OPCIONES,
  mensajePresentacion,
  ordenDeLista,
  presentacionPorId,
  type PedidoPresentacion,
  type Presentacion,
} from './presentaciones'

// Conversación paso a paso por WhatsApp. Función pura: recibe el borrador y el mensaje,
// devuelve el borrador nuevo y las acciones a ejecutar (enviar texto, pasar a humano, generar PDF).

export const CONSUMIDOR_FINAL = '9999999999999'

export type Paso =
  | 'empresa'
  | 'productos'
  | 'elegir'
  /** Descripción opcional de cada producto (después de DESCRIBIR o LISTO). */
  | 'descripciones'
  /** Nombre, RUC/cédula, dirección, teléfono y correo (estos dos opcionales) del cliente, en un solo mensaje. */
  | 'cliente'
  /** Solo para borradores de la versión anterior (antes el correo se pedía aparte). */
  | 'correo'
  | 'observacion'
  /** Términos y condiciones (opcional). */
  | 'terminos'
  /** Forma de pago: se elige de una lista numerada (FORMAS_PAGO). */
  | 'formaPago'
  /** Se eligió "Otra": la forma de pago se escribe. */
  | 'formaPagoOtra'
  | 'asesorNombre'
  | 'asesorCorreo'
  | 'confirmar'
  /** Desde el resumen se escribió FECHAS: cambiar la fecha de emisión y/o la validez. */
  | 'fechas'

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
  cliente: { nombre?: string; identificacion?: string; direccion?: string; telefono?: string; correo?: string }
  /** Observación general de la cotización (opcional). */
  observacion?: string
  /** Términos y condiciones (opcional). */
  terminos?: string
  formaPago?: string
  /** Fechas cambiadas con FECHAS ("aaaa-mm-dd"). Sin cambios: hoy y los días de validez de la empresa. */
  fechas?: FechasEscritas
  /** Asesor con el que se va a generar el PDF (el guardado del contacto o el que acaba de escribir). */
  asesor?: AsesorBot
  /** Nombre del asesor mientras se pide su correo. */
  asesorNombre?: string
  /** Paso al que se vuelve después de pedir los datos del asesor (MIS DATOS en medio de la cotización). */
  pasoTrasAsesor?: Paso
  /** Pedido ambiguo esperando que el cliente elija una opción numerada. */
  pendiente?: PedidoPendiente
  /** Más pedidos ambiguos del mismo mensaje (los detecta la IA): se preguntan uno por uno. */
  enEspera?: PedidoPendiente[]
  /** La IA está activa: las preguntas invitan a escribir con libertad. Se actualiza en cada mensaje. */
  conIA?: boolean
  /**
   * Ids de las presentaciones que se acaban de ofrecer en una lista numerada. Solo valen para el mensaje
   * siguiente: un número las elige; cualquier otra cosa las descarta y sigue la cotización.
   */
  presentacionesPendientes?: number[]
}

export interface PedidoPendiente {
  cantidad: number
  opciones: { empresaId: IdEmpresa; codigo: string }[]
  /** Lo que escribió el vendedor, para saber por cuál se pregunta. */
  texto?: string
  descripcion?: string
}

export type Accion =
  | { tipo: 'texto'; texto: string }
  | { tipo: 'humano'; texto: string; motivo: string }
  /** Generar y enviar el PDF con los datos del borrador (paso "confirmar"). */
  | { tipo: 'generar' }
  /** Enviar el link de una presentación (`texto`) y registrar el envío en el historial. */
  | { tipo: 'presentacion'; texto: string; presentacion: { id: number; titulo: string }; como: ComoSeEncontro; pedido: string }

/** Cómo se encontró la presentación enviada (queda en el historial). */
export type ComoSeEncontro = 'exacto' | 'busqueda' | 'ia' | 'lista'

export interface Resultado {
  borrador: Borrador | null
  acciones: Accion[]
  /** Datos del asesor recién escritos: se guardan para las próximas cotizaciones de este contacto. */
  asesorNuevo?: AsesorBot
}

const PALABRAS_ASESOR = ['asesor', 'asesora', 'humano', 'persona', 'agente', 'vendedor', 'vendedora']
/** Pasar la conversación a un supervisor: solo el mensaje a secas ("ayuda" dentro de una frase no cuenta). */
const PALABRAS_AYUDA = ['ayuda', 'supervisor', 'supervisora', 'hablar con un supervisor']
const TEXTO_SUPERVISOR = 'Te comunico con un supervisor. En breve te responde una persona.'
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
const PALABRAS_SIN_TERMINOS = [...PALABRAS_SIN_OBSERVACION, 'sin terminos', 'sin condiciones', 'sin terminos y condiciones', 'sin terminos ni condiciones']
/** En el resumen: cambiar la fecha de emisión o la validez. */
const PALABRAS_FECHAS = ['fechas', 'fecha', 'cambiar fechas', 'cambiar fecha', 'cambiar las fechas', 'cambiar la fecha', 'validez', 'valida hasta']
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
const PASOS_TEXTO_LIBRE: Paso[] = ['descripciones', 'cliente', 'observacion', 'terminos', 'formaPagoOtra', 'asesorNombre', 'asesorCorreo']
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

export function nuevoBorrador(): Borrador {
  return { paso: 'empresa', items: [], cliente: {} }
}

/** Minúsculas, sin tildes ni signos al final: "¡Sí!" → "si". */
export function limpio(texto: string): string {
  return compactar(texto)
}

/**
 * Quita las primeras `n` palabras del mensaje original, conservando el resto tal cual
 * (comas y decimales como "3,5" se necesitan para separar los pedidos).
 */
export function quitarPrimerasPalabras(mensaje: string, n: number): string {
  const palabra = String.raw`[^\s,;:.!?¡¿]+`
  return mensaje.replace(new RegExp(String.raw`^[\s¡¿!]*(?:${palabra}[\s,;:.!?]*){${n}}`, 'u'), '').trim()
}

function texto(t: string): Accion {
  return { tipo: 'texto', texto: t }
}

export function nombreEmpresa(id: IdEmpresa): string {
  return buscarEmpresa(id)?.nombreComercial ?? id
}

export function producto(empresaId: IdEmpresa, codigo: string) {
  return obtenerProductos(empresaId).find((p) => p.codigo === codigo)
}

function preguntaEmpresa(): string {
  return [
    '¿Para qué empresa es la cotización?',
    ...EMPRESAS.map((e, i) => `${i + 1}) ${e.nombreComercial}`),
    'Responde con el **número**.',
  ].join('\n')
}

const EJEMPLO_TODO_JUNTO =
  '*Duocell, 2 servicios de instalación y 1 visita técnica para Ferretería El Sol, consumidor final, Quito, crédito 30 días*'

/**
 * Primer mensaje: un saludo, sin la lista de empresas (la empresa se pregunta cuando empieza una cotización).
 * Con el nombre del asesor si ya está guardado: "¡Hola, Raúl! 👋".
 */
function saludo(conIA: boolean, asesor?: AsesorBot | null): string {
  const nombre = asesor?.nombre.trim().split(/\s+/)[0]
  return [
    `¡Hola${nombre ? `, ${nombre}` : ''}! 👋 ¿En qué te puedo ayudar?`,
    'Puedo armarte una cotización o mandarte la presentación que necesites para tu cliente.',
    conIA
      ? `Escríbeme lo que tengas, como te salga, aunque sea todo junto. Por ejemplo:\n${EJEMPLO_TODO_JUNTO}`
      : 'Para cotizar, dime primero para qué empresa es: Duocell, DuoPrint, Positronics o TechLed.',
    'Si necesitas a un supervisor, escribe **AYUDA** en cualquier momento.',
  ].join('\n\n')
}

/** Observación con la primera letra en mayúscula ("el trabajo…" → "El trabajo…"); el resto, tal cual. */
export function conMayusculaInicial(texto: string): string {
  return texto.replace(/^(\s*[¡¿"'(]*)(\p{Ll})/u, (_, antes: string, letra: string) => antes + letra.toUpperCase())
}

/** "2", "duocell", "para tech led" → la empresa; si no, undefined. */
export function empresaElegida(m: string): IdEmpresa | undefined {
  if (/^\d+$/.test(m)) return EMPRESAS[Number(m) - 1]?.id
  const sinEspacios = m.replace(/ /g, '')
  const encontradas = EMPRESAS.filter((e) => sinEspacios.includes(normalizar(e.nombreComercial).replace(/[^a-z0-9]/g, '')))
  return encontradas.length === 1 ? encontradas[0].id : undefined
}

/** Opciones de forma de pago tal como se numeran en el mensaje; la última es "Otra (escribir)". */
const OPCIONES_FORMA_PAGO = [...FORMAS_PAGO, FORMA_PAGO_OTRA]

/** "4", "crédito 30 días", "transferencia" → la opción; si no coincide con una sola, undefined. */
export function formaPagoElegida(m: string): string | undefined {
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
export function listaProductos(empresaId: IdEmpresa): string[] {
  const lineas = [
    `**Productos de ${nombreEmpresa(empresaId)}**`,
    ...obtenerProductos(empresaId).map(
      (p) => `• ${p.nombre} — ${formatearDolares(p.precioCentavos)}${p.unidad === 'unidad' ? '' : ` / ${p.unidad}`} (${p.codigo})`,
    ),
    '',
    'Precios sin IVA. Escribe el producto y la cantidad, o el código.',
  ]
  return partirMensaje(lineas)
}

/** Junta las líneas en un mensaje, o en varios si no caben en uno de WhatsApp. */
export function partirMensaje(lineas: string[]): string[] {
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
      `• ${i.producto.nombre}: ${formatearCantidad(i.cantidad)} × ${formatearDolares(i.producto.precioCentavos)}` +
      `${i.producto.unidad === 'unidad' ? '' : ` / ${i.producto.unidad}`} = ${formatearDolares(i.cantidad * i.producto.precioCentavos)}` +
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
export function comoIdentificacion(texto: string): string | undefined {
  if (limpio(texto) === 'consumidor final') return CONSUMIDOR_FINAL
  const digitos = texto.replace(/[\s.-]/g, '')
  return /^(\d{10}|\d{13})$/.test(digitos) ? digitos : undefined
}

const ETIQUETA_CORREO = /^(?:correo(?:\s*electr[oó]nico)?|e-?mail|mail)\s*[:=]?\s*/i
const SIN_CORREO = [...PALABRAS_SIN_CORREO, 'no tiene correo', 'sin email', 'no tiene email']

/** "Teléfono:", "Tel.", "Telf:", "Celular", "Cel:"… con dos puntos, o pegada al número (no "Celular Express"). */
const ETIQUETA_TELEFONO = /^(?:tel[eé]fono|telf|tel|celular|cel)\b\.?\s*(?:[:=]\s*|(?=[+(\d][\d\s().-]*$))/i
/** Teléfono con etiqueta al final de otra línea: "Quito, Av. Amazonas Telf: 0991234567". */
const TELEFONO_AL_FINAL = /^(.*\S)[\s,;]+((?:tel[eé]fono|telf|tel|celular|cel)\b\.?\s*[:=]?\s*[+(\d][\d\s().-]*)$/i
const SIN_TELEFONO = ['sin telefono', 'no tiene telefono', 'telefono no tiene', 'telefono no', 'sin celular', 'no tiene celular']

/**
 * Un número que solo puede ser teléfono: empieza con "+", lleva paréntesis, es corto (7 a 9 dígitos) o trae el 593.
 * Uno de 10 dígitos puede ser celular o cédula: eso se decide viendo todo el mensaje.
 */
function soloTelefono(texto: string): boolean {
  if (!/^\+?[\d\s().-]+$/.test(texto)) return false
  const digitos = texto.replace(/\D/g, '')
  return digitos.length >= 7 && (/[+()]/.test(texto) || digitos.length <= 9 || /^593\d{8,9}$/.test(digitos))
}

export interface DatosClienteBot {
  nombre?: string
  identificacion?: string
  direccion?: string
  /** Lo que se escribió como teléfono (sin validar). Vacío o ausente = sin teléfono. */
  telefono?: string
  /** Lo que se escribió como correo (sin validar). Vacío o ausente = sin correo. */
  correo?: string
}

/**
 * Datos del cliente escritos en un solo mensaje: nombre, RUC/cédula, dirección, teléfono y correo (opcionales),
 * uno por línea (o separados por comas). Acepta etiquetas ("RUC: …", "Dirección: …", "Correo: …") y
 * cualquier orden si las lleva. El correo se reconoce por la "@" en cualquier línea.
 * Sin etiquetas: lo que va antes de la identificación es el nombre y lo que va después, la dirección.
 * Una cédula y un celular tienen 10 dígitos: con etiqueta manda la etiqueta; si no, de dos números la
 * identificación es el que pasa la validación (si pasan los dos, el primero) y el otro es el teléfono.
 */
export function interpretarCliente(mensaje: string): DatosClienteBot {
  const lineas = mensaje.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const todos = (lineas.length > 1 ? lineas : mensaje.split(/[,;]/)).map((s) => s.trim().replace(/\s+/g, ' ')).filter(Boolean)
    .flatMap((s) => TELEFONO_AL_FINAL.exec(s)?.slice(1) ?? [s])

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
    if (ETIQUETA_TELEFONO.test(segmento) || SIN_TELEFONO.includes(limpio(segmento))) {
      const telefono = SIN_TELEFONO.includes(limpio(segmento)) ? '' : segmento.replace(ETIQUETA_TELEFONO, '').trim()
      datos.telefono = SIN_CORREO.includes(limpio(telefono)) ? '' : telefono
      return false
    }
    return true
  })

  // `manda`: lleva etiqueta o es consumidor final, así que es la identificación aunque haya otros números.
  type Numero = { id: string; escrito: string; manda: boolean }
  const sueltos: (string | Numero)[] = []
  const porRevisar = [...segmentos]
  while (porRevisar.length > 0) {
    const segmento = porRevisar.shift()!
    const etiquetado = ETIQUETAS.find(([regla]) => regla.test(segmento))
    if (etiquetado) {
      const [regla, campo] = etiquetado
      datos[campo] = segmento.replace(regla, '').trim()
      continue
    }
    if (!datos.telefono && soloTelefono(segmento)) {
      datos.telefono = segmento
      continue
    }
    const sinEtiqueta = segmento.replace(ETIQUETA_IDENTIFICACION, '')
    const conEtiqueta = sinEtiqueta !== segmento
    const id = comoIdentificacion(sinEtiqueta) ?? (conEtiqueta ? sinEtiqueta.replace(/[\s.-]/g, '') : undefined)
    if (id !== undefined) {
      sueltos.push({ id, escrito: segmento, manda: conEtiqueta || id === CONSUMIDOR_FINAL })
      continue
    }
    // Número dentro de una frase: "Juan Pérez 1710034065".
    const dentro = /(?:^|\s)(\d{13}|\d{10})(?=\s|$)/.exec(segmento)
    if (dentro) {
      const inicio = segmento.slice(0, dentro.index)
      const antes = inicio.replace(/[\s,]*\b(?:ruc|c[eé]dula|c\.?i\.?)\s*[:.]?\s*$/i, '').trim()
      const despues = segmento.slice(dentro.index + dentro[0].length).trim()
      if (antes) sueltos.push(antes)
      sueltos.push({ id: dentro[1], escrito: dentro[1], manda: antes !== inicio.trim() || dentro[1] === CONSUMIDOR_FINAL })
      if (despues) porRevisar.unshift(despues)
      continue
    }
    sueltos.push(segmento)
  }

  // De los números que pueden ser la identificación se escoge uno; otro de 10 dígitos es el teléfono.
  const numeros = sueltos.filter((s): s is Numero => typeof s !== 'string')
  const identificacion = numeros.find((n) => n.manda) ?? numeros.find((n) => validarIdentificacion(n.id) === null) ?? numeros[0]
  for (const numero of numeros) {
    if (numero === identificacion) continue
    const posicion = sueltos.indexOf(numero)
    if (!datos.telefono && !numero.manda && numero.id.length === 10) {
      datos.telefono = numero.escrito
      sueltos.splice(posicion, 1)
    } else {
      sueltos[posicion] = numero.escrito
    }
  }

  const posicionId = sueltos.findIndex((s) => typeof s !== 'string')
  const textos = (desde: number, hasta?: number) =>
    sueltos.slice(desde, hasta).filter((s): s is string => typeof s === 'string')
  let antes = posicionId >= 0 ? textos(0, posicionId) : textos(0, 1)
  let despues = posicionId >= 0 ? textos(posicionId + 1) : textos(1)
  if (identificacion) datos.identificacion = identificacion.id
  // Identificación primero: "1710034065, Juan Pérez, Quito" → el primero que sigue es el nombre.
  if (antes.length === 0 && !datos.nombre) [antes, despues] = [despues.slice(0, 1), despues.slice(1)]
  if (datos.nombre) despues = [...antes, ...despues]
  else if (antes.length > 0) datos.nombre = antes.join(', ')
  if (!datos.direccion && despues.length > 0) datos.direccion = despues.join(', ')
  return datos
}

/** Fecha de emisión y validez: las que cambió el vendedor, o las de por defecto a partir de `ahora`. */
export function fechasDelBorrador(borrador: Borrador, ahora: Date): FechasResueltas {
  return resolverFechas(borrador.fechas ?? {}, ahora, buscarEmpresa(borrador.empresaId)?.diasValidez ?? 0)
}

/**
 * Fechas escritas como dd/mm/aaaa: "Emisión: 14/12/2026\nVálida hasta: 20/01/2027". Sin etiquetas, dos fechas son
 * la emisión y la validez; una sola, la validez. `undefined` si no se entiende.
 */
function interpretarFechas(mensaje: string): FechasEscritas | undefined {
  const fechas: FechasEscritas = {}
  const sueltas: string[] = []
  let desde = 0
  for (const f of mensaje.matchAll(/(?<!\d)(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4}|\d{2})(?!\d)/g)) {
    const etiqueta = limpio(mensaje.slice(desde, f.index))
    desde = f.index + f[0].length
    const fecha = `${f[3].padStart(4, '20')}-${f[2].padStart(2, '0')}-${f[1].padStart(2, '0')}`
    const campo = /emi/.test(etiqueta) ? 'emision' : /vali|hasta|venc/.test(etiqueta) ? 'validaHasta' : undefined
    if (!campo) sueltas.push(fecha)
    else if (fechas[campo]) return undefined
    else fechas[campo] = fecha
  }
  // Las fechas sin etiqueta ocupan lo que falta, de atrás para adelante: primero la validez y luego la emisión.
  for (const campo of ['validaHasta', 'emision'] as const) if (!fechas[campo] && sueltas.length > 0) fechas[campo] = sueltas.pop()
  return sueltas.length > 0 || (!fechas.emision && !fechas.validaHasta) ? undefined : fechas
}

function resumen(borrador: Borrador, ahora: Date): string {
  const { totales } = calcularCotizacion(itemsDelBorrador(borrador), IVA_PORCENTAJE)
  const { nombre, identificacion, direccion, telefono, correo } = borrador.cliente
  const { emision, validaHasta } = fechasDelBorrador(borrador, ahora)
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
    ...(telefono ? [`Tel: ${telefono}`] : []),
    `${correo ?? 'sin correo'}`,
    ...(borrador.observacion ? ['', `Observación: ${borrador.observacion}`] : []),
    ...(borrador.terminos ? ['', `Términos y condiciones: ${borrador.terminos}`] : []),
    '',
    `Fecha de emisión: ${formatearFecha(emision)}`,
    `Válida hasta: ${formatearFecha(validaHasta)}`,
    `Forma de pago: ${borrador.formaPago ?? FORMA_PAGO_POR_DEFECTO}`,
    `Asesor: ${borrador.asesor ? `${borrador.asesor.nombre} (${borrador.asesor.correo})` : 'sin datos'}`,
    '',
    ...(borrador.conIA ? ['¿Algo que corregir? Escríbelo, por ejemplo: *crédito 60 días*.'] : []),
    'Responde **SÍ** para generar el PDF, o **CANCELAR**. Escribe **MIS DATOS** para cambiar los datos del asesor, o **FECHAS** para cambiar la emisión o la validez.',
  ].join('\n')
}

/** Datos obligatorios del cliente que todavía no están. */
export function faltanDelCliente(cliente: Borrador['cliente']): string[] {
  return [
    !cliente.nombre && 'el nombre o razón social',
    !cliente.identificacion && 'el RUC o la cédula',
    !cliente.direccion && 'la dirección',
  ].filter((f) => f !== false)
}

/** Con el cliente completo, lo único que puede faltar es el asesor. */
export function pasoFinal(borrador: Borrador): Paso {
  return borrador.asesor ? 'confirmar' : 'asesorNombre'
}

/** Primer paso desde `desde` que aún no tiene respuesta: lo que ya se escribió antes no se vuelve a preguntar. */
export function pasoDesde(borrador: Borrador, desde: 'observacion' | 'terminos' | 'formaPago' | 'cliente'): Paso {
  const pasos = [
    ['observacion', borrador.observacion],
    ['terminos', borrador.terminos],
    ['formaPago', borrador.formaPago],
    ['cliente', faltanDelCliente(borrador.cliente).length === 0],
  ] as const
  const inicio = pasos.findIndex(([paso]) => paso === desde)
  return pasos.slice(inicio).find(([, listo]) => !listo)?.[0] ?? pasoFinal(borrador)
}

function preguntaElegir(pendiente: PedidoPendiente): string {
  const cual = pendiente.texto ? `Para "${pendiente.texto}", ¿cuál de estos quieres?` : '¿Cuál de estos quieres?'
  return `${cual}\n${opcionesNumeradas(pendiente.opciones)}\nResponde con el número.`
}

function preguntaCliente(): string {
  return [
    'Ahora los datos del cliente **uno por línea**:',
    'Nombre o razón social',
    'RUC o cédula (si no tiene: **CONSUMIDOR FINAL**)',
    'Dirección',
    'Teléfono (si no tiene, no lo escribas)',
    'Correo (si no tiene, no lo escribas)',
    '',
    'Por ejemplo:',
    'Ferretería El Sol',
    'CONSUMIDOR FINAL',
    'Quito, Av. Amazonas y Colón',
    '0991234567',
    'compras@ferreteriaelsol.ec',
  ].join('\n')
}

export function preguntaSiguiente(borrador: Borrador, ahora = new Date()): string {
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
    case 'cliente': {
      const faltan = faltanDelCliente(borrador.cliente)
      return faltan.length < 3 ? `Del cliente me falta ${unirNombres(faltan.map((f) => `**${f}**`))}.` : preguntaCliente()
    }
    case 'elegir':
      return borrador.pendiente ? preguntaElegir(borrador.pendiente) : PREGUNTA_MAS_PRODUCTOS
    case 'correo':
      return '¿Cuál es el correo del cliente? Si no tiene, responde **NO**.'
    case 'observacion':
      return [
        '¿Quieres agregar una **observación** a la cotización? Por ejemplo: tiempo de entrega o detalles de la instalación.',
        'Escríbela en un solo mensaje, o responde **NO** para seguir sin observación.',
      ].join('\n')
    case 'terminos':
      return [
        '¿Quieres agregar **términos y condiciones**? Por ejemplo: garantía, o qué no incluye el precio.',
        'Escríbelos en un solo mensaje, o responde **NO** para seguir sin términos.',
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
      return resumen(borrador, ahora)
    case 'fechas':
      return [
        'Escribe la fecha que quieres cambiar, o las dos (día/mes/año):',
        `Emisión: ${formatearFecha(fechasDelBorrador(borrador, ahora).emision)}`,
        `Válida hasta: ${formatearFecha(fechasDelBorrador(borrador, ahora).validaHasta)}`,
        '',
        'Si escribes una fecha sola, cambia **Válida hasta**. Para dejarlas así, responde **NO**.',
      ].join('\n')
    default:
      return PREGUNTA_MAS_PRODUCTOS
  }
}

export function agregarItem(borrador: Borrador, empresaId: IdEmpresa, codigo: string, cantidad: number, descripcion?: string) {
  borrador.empresaId = empresaId
  const existente = borrador.items.find((i) => i.codigo === codigo)
  if (existente) existente.cantidad = Math.round((existente.cantidad + cantidad) * 100) / 100
  else borrador.items.push({ codigo, cantidad })
  if (descripcion) borrador.items.find((i) => i.codigo === codigo)!.descripcion = descripcion
}

function opcionesNumeradas(opciones: { empresaId: IdEmpresa; codigo: string }[]): string {
  return opciones
    .map((o, i) => {
      const p = producto(o.empresaId, o.codigo)
      return `${i + 1}) ${p?.nombre ?? o.codigo} — ${p ? formatearDolares(p.precioCentavos) : ''}`
    })
    .join('\n')
}

/** Después de resolver un pedido ambiguo: el siguiente, el resumen (si el cliente ya está completo) o más productos. */
export function seguirTrasElegir(borrador: Borrador) {
  const [siguiente, ...resto] = borrador.enEspera ?? []
  borrador.pendiente = siguiente
  borrador.enEspera = resto.length > 0 ? resto : undefined
  const clienteListo = faltanDelCliente(borrador.cliente).length === 0
  borrador.paso = siguiente ? 'elegir' : clienteListo ? pasoFinal(borrador) : 'productos'
}

/** Busca los productos del mensaje en la lista de la empresa elegida. */
function procesarProductos(borrador: Borrador & { empresaId: IdEmpresa }, mensaje: string): Resultado {
  const pedidos = interpretarPedidos(mensaje, catalogoDe(borrador.empresaId))
  const agregados: string[] = []
  const noEncontrados: string[] = []
  const cantidadesInvalidas: string[] = []
  let ambiguo: PedidoPendiente | undefined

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
    partes.push(preguntaElegir(ambiguo))
  } else if (borrador.items.length > 0) {
    partes.push(preguntaSiguiente(borrador))
  }
  return { borrador, acciones: [texto(partes.join('\n\n'))] }
}

const COMANDOS = new Set([
  ...PALABRAS_ASESOR, ...PALABRAS_AYUDA, ...PALABRAS_LISTO, ...PALABRAS_DESCRIBIR, ...PALABRAS_SIN_DESCRIPCION, ...PALABRAS_SI, ...PALABRAS_SIN_TERMINOS,
  ...PALABRAS_FECHAS, ...PALABRAS_MIS_DATOS, ...PALABRAS_LISTA, 'cancelar', 'cancela', 'nueva', 'nueva cotizacion', 'empezar', 'reiniciar',
])

/** Lo que un título o alias de presentación no puede ser: palabras clave del bot, y nombres y códigos de productos. */
export function palabrasReservadas(): string[] {
  return [...COMANDOS, ...EMPRESAS.flatMap((e) => obtenerProductos(e.id).flatMap((p) => [p.nombre, p.codigo]))]
}

/** El mensaje es solo el número o el nombre de una empresa ("2", "Duo Print"). */
export function esSoloEmpresa(m: string): boolean {
  return /^\d+$/.test(m) || EMPRESAS.some((e) => limpio(e.nombreComercial).replace(/ /g, '') === m.replace(/ /g, ''))
}

/**
 * Respuestas que las reglas entienden sin duda (un número, una palabra clave, los datos como se pidieron):
 * no necesitan la IA, así que se contestan al instante y no salen del servidor.
 */
export function esRespuestaDirecta(borrador: Borrador, mensaje: string): boolean {
  const m = limpio(mensaje)
  if (!m || /^\d{1,2}$/.test(m) || COMANDOS.has(m)) return true
  switch (borrador.paso) {
    case 'asesorNombre':
    case 'asesorCorreo':
    case 'correo':
      return true
    case 'formaPago':
      return formaPagoElegida(m) !== undefined
    case 'fechas':
      return interpretarFechas(mensaje) !== undefined
    case 'descripciones':
      return borrador.items.length > 1 && !('error' in separarDescripciones(mensaje, borrador.items.length))
    case 'cliente': {
      // Un dato por línea y nada de más.
      const datos = interpretarCliente(mensaje)
      const lineas = mensaje.split(/\r?\n/).filter((l) => l.trim()).length
      return faltanDelCliente(datos).length === 0 && lineas === Object.values(datos).filter(Boolean).length
    }
    default:
      return false
  }
}

/**
 * Avanza la conversación con un mensaje de texto del cliente.
 * `asesorGuardado`: datos del asesor que ya se guardaron para este contacto (si hay, no se vuelven a pedir).
 * `ahora`: para la fecha de emisión y la validez.
 * `conIA`: la IA está activa y ya revisó el mensaje (o no hacía falta). Ver responderConIA() en agente.ts.
 */
// ---------- Presentaciones (links de Canva) ----------

/** Pasos donde no se buscan presentaciones: ahí el vendedor escribe sus propios datos. */
const PASOS_SIN_PRESENTACIONES: Paso[] = ['asesorNombre', 'asesorCorreo']

/** Un borrador que no tiene nada de la cotización no se guarda (así el próximo mensaje recibe el saludo). */
function siTieneAlgo(borrador: Borrador | null): Borrador | null {
  if (!borrador) return null
  const vacio = borrador.paso === 'empresa' && borrador.items.length === 0 && !borrador.textoPendiente && !borrador.presentacionesPendientes
  return vacio ? null : borrador
}

/** El borrador tal como estaba, sin la lista de presentaciones ofrecida (ya se respondió). */
export function borradorSinPresentaciones(anterior: Borrador | null): Borrador | null {
  if (!anterior) return null
  const borrador = structuredClone(anterior)
  borrador.presentacionesPendientes = undefined
  return borrador
}

/** Después de mandar un link: en qué iba la cotización, si hay una a medias. */
function sigueLaCotizacion(borrador: Borrador | null, ahora: Date): string {
  if (!borrador || (borrador.paso === 'empresa' && borrador.items.length === 0)) return ''
  if (borrador.paso === 'confirmar') return 'Tu cotización sigue lista: responde **SÍ** para generar el PDF, o escribe lo que quieras cambiar.'
  return `Seguimos con tu cotización.\n${preguntaSiguiente(borrador, ahora)}`
}

/** Manda el link de la presentación; la cotización a medias no cambia. */
export function enviarPresentacion(
  borrador: Borrador | null,
  p: Presentacion,
  como: ComoSeEncontro,
  pedido: string,
  ahora = new Date(),
): Resultado {
  const actual = siTieneAlgo(borrador)
  const sigue = sigueLaCotizacion(actual, ahora)
  return {
    borrador: actual,
    acciones: [
      { tipo: 'presentacion', texto: mensajePresentacion(p), presentacion: { id: p.id, titulo: p.titulo }, como, pedido },
      ...(sigue ? partirMensaje(sigue.split('\n')).map(texto) : []),
    ],
  }
}

/** Ofrece una lista numerada de presentaciones; el número que responda el vendedor elige una. */
export function ofrecerPresentaciones(borrador: Borrador | null, opciones: Presentacion[], aviso: string): Resultado {
  const lista = opciones.slice(0, MAXIMO_OPCIONES)
  return {
    borrador: { ...(borrador ?? nuevoBorrador()), presentacionesPendientes: lista.map((p) => p.id) },
    acciones: partirMensaje([aviso, ...lista.map((p, i) => `${i + 1}) ${p.titulo}`), 'Responde con el **número** de la presentación.']).map(texto),
  }
}

/** Todas las presentaciones, numeradas: las destacadas primero y luego por categoría. */
function listaDePresentaciones(borrador: Borrador | null): Resultado {
  const ids: number[] = []
  const lineas = ['**Presentaciones**']
  for (const { grupo, presentaciones } of ordenDeLista()) {
    lineas.push('', `**${grupo}**`)
    for (const p of presentaciones) {
      ids.push(p.id)
      lineas.push(`${ids.length}) ${p.titulo}`)
    }
  }
  lineas.push('', 'Responde con el **número**, o escribe el título de la que quieres.')
  return { borrador: { ...(borrador ?? nuevoBorrador()), presentacionesPendientes: ids }, acciones: partirMensaje(lineas).map(texto) }
}

export const NO_ENCONTRE_PRESENTACION = 'No encontré esa presentación. Escribe **PRESENTACIONES** para ver la lista.'

/** Responde un pedido de presentación con las reglas (sin IA). */
function responderPresentacion(borrador: Borrador | null, mensaje: string, pedido: PedidoPresentacion, ahora: Date): Resultado {
  if (pedido.tipo === 'exacto') return enviarPresentacion(borrador, pedido.presentacion, 'exacto', mensaje, ahora)
  if (pedido.tipo === 'lista') return listaDePresentaciones(borrador)
  const { opciones, aproximadas } = pedido
  if (opciones.length === 0) {
    const sigue = sigueLaCotizacion(siTieneAlgo(borrador), ahora)
    return { borrador: siTieneAlgo(borrador), acciones: partirMensaje([NO_ENCONTRE_PRESENTACION, ...(sigue ? ['', sigue] : [])]).map(texto) }
  }
  if (opciones.length === 1 && !aproximadas) {
    const parecidas = confundibles(opciones[0], mensaje)
    if (parecidas.length === 1) return enviarPresentacion(borrador, opciones[0], 'busqueda', mensaje, ahora)
    return ofrecerPresentaciones(borrador, parecidas, '¿Cuál de estas presentaciones?')
  }
  const aviso = aproximadas
    ? 'No encontré una con todo lo que escribiste. ¿Es alguna de estas?'
    : opciones.length > MAXIMO_OPCIONES
      ? `Encontré ${opciones.length}. Te muestro las primeras ${MAXIMO_OPCIONES}; escribe más detalles para afinar, o **PRESENTACIONES** para verlas todas.`
      : '¿Cuál de estas presentaciones?'
  return ofrecerPresentaciones(borrador, opciones, aviso)
}

/** Número que responde a la lista de presentaciones recién ofrecida. */
function presentacionElegida(anterior: Borrador | null, m: string): Presentacion | undefined {
  const ids = anterior?.presentacionesPendientes
  if (!ids || !/^\d{1,2}$/.test(m)) return undefined
  const id = ids[Number(m) - 1]
  return id === undefined ? undefined : presentacionPorId(id)
}

function leerPedido(anterior: Borrador | null, mensaje: string): PedidoPresentacion | null {
  const paso = anterior ? (PASOS_ANTERIORES[anterior.paso] ?? anterior.paso) : 'empresa'
  if (PASOS_SIN_PRESENTACIONES.includes(paso)) return null
  return leerPedidoPresentacion(mensaje, PASOS_TEXTO_LIBRE.includes(paso))
}

/**
 * ¿El mensaje es de presentaciones? `null` = no. `necesitaIA`: pide una presentación, pero las reglas
 * no encontraron una clara (ninguna, aproximadas o muchas): la IA puede ayudar a escoger.
 */
export function pedidoDePresentacion(anterior: Borrador | null, mensaje: string): { necesitaIA: boolean } | null {
  if (presentacionElegida(anterior, limpio(mensaje))) return { necesitaIA: false }
  const pedido = leerPedido(anterior, mensaje)
  if (!pedido) return null
  const necesitaIA = pedido.tipo === 'buscar' && (pedido.aproximadas || pedido.opciones.length === 0 || pedido.opciones.length > 3)
  return { necesitaIA }
}

export function responder(
  anterior: Borrador | null,
  mensaje: string,
  asesorGuardado?: AsesorBot | null,
  ahora = new Date(),
  conIA = false,
): Resultado {
  const m = limpio(mensaje)
  const borrador: Borrador = anterior ? structuredClone(anterior) : nuevoBorrador()
  borrador.conIA = conIA || undefined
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

  // Presentaciones: funcionan en cualquier paso y no cambian la cotización a medias.
  const elegida = presentacionElegida(anterior, m)
  borrador.presentacionesPendientes = undefined
  const actual = anterior === null ? null : borrador
  if (elegida) return enviarPresentacion(actual, elegida, 'lista', mensaje, ahora)
  const pedidoPresentacion = leerPedido(anterior, mensaje)
  if (pedidoPresentacion) return responderPresentacion(actual, mensaje, pedidoPresentacion, ahora)

  /** La pregunta del paso actual, en varios mensajes si no cabe en uno (el resumen puede ser largo). */
  const preguntar = (aviso = ''): Accion[] => partirMensaje((aviso + preguntaSiguiente(borrador, ahora)).split('\n')).map(texto)

  // Comandos que funcionan en cualquier paso.
  if (PALABRAS_MIS_DATOS.includes(m) && borrador.paso !== 'asesorNombre' && borrador.paso !== 'asesorCorreo') {
    borrador.pasoTrasAsesor = borrador.paso === 'elegir' ? 'productos' : borrador.paso
    borrador.pendiente = undefined
    borrador.enEspera = undefined
    borrador.paso = 'asesorNombre'
    return { borrador, acciones: [texto('¿Cuál es tu nombre de asesor? Sale en el PDF de tus cotizaciones.')] }
  }
  const textoLibre = PASOS_TEXTO_LIBRE.includes(borrador.paso)
  // Con IA, "soy el vendedor" no pasa la conversación: ella distingue quién pide hablar con una persona.
  const enDatosDelAsesor = borrador.paso === 'asesorNombre' || borrador.paso === 'asesorCorreo'
  const pideAsesor = (PALABRAS_AYUDA.includes(m) && !enDatosDelAsesor) || (textoLibre || (conIA && borrador.paso !== 'empresa')
    ? PALABRAS_ASESOR.includes(m) && !enDatosDelAsesor
    : m.split(' ').some((p) => PALABRAS_ASESOR.includes(p)))
  if (pideAsesor) {
    return {
      borrador: anterior,
      acciones: [{ tipo: 'humano', texto: TEXTO_SUPERVISOR, motivo: 'El vendedor pidió ayuda de una persona.' }],
    }
  }
  if (m === 'cancelar' || m === 'cancela') {
    return { borrador: null, acciones: [texto('Listo, cancelé la cotización. Escríbeme cuando quieras empezar otra.')] }
  }
  // NUEVA sola, o seguida de productos: "nueva 1 pantalla led y 3 reflectores".
  const nueva = /^(nueva cotizacion|nueva|empezar|reiniciar)(?: (.*))?$/.exec(m)
  if (nueva) {
    const resto = nueva[2] ? quitarPrimerasPalabras(mensaje, nueva[1].split(' ').length) : ''
    const otra: Borrador = { ...nuevoBorrador(), conIA: borrador.conIA, textoPendiente: resto || undefined }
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
        return { borrador, acciones: [texto(anterior === null ? saludo(conIA, asesorGuardado) : preguntaEmpresa())] }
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
        agregarItem(borrador, opcion.empresaId, opcion.codigo, pendiente.cantidad, pendiente.descripcion)
        const p = producto(opcion.empresaId, opcion.codigo)
        seguirTrasElegir(borrador)
        return { borrador, acciones: preguntar(`Agregué: ${formatearCantidad(pendiente.cantidad)} × ${p?.nombre}\n\n`) }
      }
      borrador.enEspera = undefined
      return procesarProductos({ ...borrador, empresaId: borrador.empresaId! }, mensaje)
    }

    case 'productos': {
      const sinDescripcion = PALABRAS_SIN_DESCRIPCION.includes(m)
      if (sinDescripcion || PALABRAS_LISTO.includes(m) || PALABRAS_DESCRIBIR.includes(m)) {
        if (borrador.items.length === 0) {
          return { borrador, acciones: [texto(`Aún no agregaste productos.\n\n${pedirProductos(borrador.empresaId!)}`)] }
        }
        borrador.paso = sinDescripcion ? pasoDesde(borrador, 'observacion') : 'descripciones'
        return { borrador, acciones: preguntar() }
      }
      return procesarProductos({ ...borrador, empresaId: borrador.empresaId! }, mensaje)
    }

    case 'descripciones': {
      if (PALABRAS_LISTO.includes(m) || PALABRAS_SIN_OBSERVACION.includes(m)) {
        borrador.paso = pasoDesde(borrador, 'observacion')
        return { borrador, acciones: preguntar() }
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
        borrador.paso = pasoDesde(borrador, 'observacion')
        return { borrador, acciones: preguntar(`${aviso}\n\n`) }
      }
      return {
        borrador,
        acciones: [texto(`${aviso}\n\n¿Otra? Escribe el número del producto y su descripción (*una por línea*), o **LISTO** para continuar.`)],
      }
    }

    case 'cliente': {
      let datos = interpretarCliente(mensaje)
      const faltaban = faltanDelCliente(borrador.cliente)
      if (faltaban.length === 1 && faltanDelCliente(datos).length > 0) {
        // Solo faltaba un dato: el mensaje es ese dato.
        const campo = !borrador.cliente.nombre ? 'nombre' : !borrador.cliente.direccion ? 'direccion' : 'identificacion'
        datos = { ...borrador.cliente, [campo]: campo === 'identificacion' ? (datos.identificacion ?? mensaje.trim()) : mensaje.trim().replace(/\s+/g, ' ') }
      }
      const faltan = faltanDelCliente(datos)
      if (faltan.length > 0) {
        return { borrador, acciones: [texto(`Me falta ${unirNombres(faltan)}. Escribe todos los datos juntos, en un solo mensaje.\n\n${preguntaCliente()}`)] }
      }
      const { nombre, identificacion, direccion } = datos as Required<typeof datos>
      const telefono = datos.telefono?.trim() || undefined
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
              : telefono && !esTelefonoValido(telefono)
                ? 'Ese teléfono no parece válido (de 7 a 15 números).'
                : undefined
      if (problema) {
        return { borrador, acciones: [texto(`${problema} Escribe otra vez todos los datos en un solo mensaje.\n\n${preguntaCliente()}`)] }
      }
      borrador.cliente = { ...borrador.cliente, nombre, identificacion, direccion, telefono, correo }
      borrador.paso = pasoFinal(borrador)
      return { borrador, acciones: preguntar() }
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
      borrador.paso = pasoFinal(borrador)
      return { borrador, acciones: preguntar() }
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
        borrador.observacion = conMayusculaInicial(observacion)
      }
      borrador.paso = pasoDesde(borrador, 'terminos')
      return { borrador, acciones: preguntar() }
    }

    case 'terminos': {
      if (PALABRAS_SIN_TERMINOS.includes(m)) {
        borrador.terminos = undefined
      } else {
        if (mensaje.trim().length > LARGO_MAXIMO_TERMINOS) {
          return {
            borrador,
            acciones: [texto(`Los términos y condiciones son muy largos (máximo ${LARGO_MAXIMO_TERMINOS} caracteres). Escríbelos más cortos, o responde **NO**.`)],
          }
        }
        const terminos = limpiarTexto(mensaje, LARGO_MAXIMO_TERMINOS)
        if (terminos.length < 3) return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
        borrador.terminos = terminos
      }
      borrador.paso = pasoDesde(borrador, 'formaPago')
      return { borrador, acciones: preguntar() }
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
        borrador.paso = pasoDesde(borrador, 'cliente')
      }
      return { borrador, acciones: preguntar() }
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
      borrador.paso = pasoDesde(borrador, 'cliente')
      return { borrador, acciones: preguntar() }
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
      return { borrador, acciones: preguntar(`${aviso}\n\n`), asesorNuevo }
    }

    case 'confirmar': {
      if (PALABRAS_FECHAS.includes(m)) {
        borrador.paso = 'fechas'
        return { borrador, acciones: preguntar() }
      }
      if (PALABRAS_SI.includes(m)) {
        // Si el resumen quedó de ayer, la validez escrita puede haber quedado antes de la emisión (hoy).
        if (fechasDelBorrador(borrador, ahora).errores.validaHasta) {
          borrador.paso = 'fechas'
          return { borrador, acciones: preguntar('La fecha **Válida hasta** ya pasó.\n\n') }
        }
        return { borrador, acciones: [{ tipo: 'generar' }] }
      }
      return {
        borrador,
        acciones: [texto('Responde **SÍ** para generar el PDF. Escribe **FECHAS** para cambiar la emisión o la validez, **NUEVA** para empezar de nuevo o **AYUDA** para hablar con un supervisor.')],
      }
    }

    case 'fechas': {
      if (!PALABRAS_LISTO.includes(m)) {
        const escritas = interpretarFechas(mensaje)
        if (!escritas) return { borrador, acciones: preguntar('No entendí las fechas.\n\n') }
        const fechas = { ...borrador.fechas, ...escritas }
        const { errores } = fechasDelBorrador({ ...borrador, fechas }, ahora)
        if (errores.emision) return { borrador, acciones: preguntar('La fecha de emisión no es válida.\n\n') }
        if (errores.validaHasta) return { borrador, acciones: preguntar(`Válida hasta: ${errores.validaHasta.toLowerCase()}.\n\n`) }
        borrador.fechas = fechas
      }
      borrador.paso = 'confirmar'
      return { borrador, acciones: preguntar() }
    }
  }
}
