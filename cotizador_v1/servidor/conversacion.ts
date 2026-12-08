import { buscarEmpresa, EMPRESAS } from '../src/config/empresas'
import { IVA_PORCENTAJE } from '../src/config/impuestos'
import { obtenerProductos } from '../src/config/precios'
import { calcularCotizacion } from '../src/domain/calculos'
import { formatearDolares } from '../src/domain/dinero'
import { formatearCantidad } from '../src/domain/formato'
import type { IdEmpresa, ItemCotizacion } from '../src/domain/tipos'
import { validarIdentificacion } from '../src/domain/validaciones'
import { normalizar } from '../src/features/items/buscar'
import { interpretarPedidos, todosLosProductos, type ProductoDeEmpresa } from './interpretar'

// Conversación paso a paso por WhatsApp. Función pura: recibe el borrador y el mensaje,
// devuelve el borrador nuevo y las acciones a ejecutar (enviar texto, pasar a humano, generar PDF).

export const CONSUMIDOR_FINAL = '9999999999999'

export type Paso = 'productos' | 'elegir' | 'nombre' | 'identificacion' | 'direccion' | 'confirmar'

export interface Borrador {
  paso: Paso
  empresaId?: IdEmpresa
  items: { codigo: string; cantidad: number }[]
  cliente: { nombre?: string; identificacion?: string; direccion?: string }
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
}

const PALABRAS_ASESOR = ['asesor', 'asesora', 'humano', 'persona', 'agente', 'vendedor', 'vendedora']
const PALABRAS_LISTO = ['listo', 'lista', 'ya', 'nada mas', 'eso es todo', 'eso seria todo', 'es todo', 'no', 'ninguno', 'continuar', 'siguiente', 'fin']
const PALABRAS_SI = ['si', 'sii', 's', 'ok', 'okay', 'dale', 'confirmo', 'confirmar', 'correcto', 'de acuerdo', 'generar', 'si generar']
const PALABRAS_LISTA = ['productos', 'lista', 'catalogo', 'menu', 'precios', 'lista de precios']

function nuevoBorrador(): Borrador {
  return { paso: 'productos', items: [], cliente: {} }
}

/** Minúsculas, sin tildes ni signos al final: "¡Sí!" → "si". */
function limpio(texto: string): string {
  return normalizar(texto).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim()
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

function nombresEmpresas(): string {
  const nombres = EMPRESAS.map((e) => e.nombreComercial)
  return nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}` : nombres.join('')
}

function ejemplo(): string {
  const [a, b] = todosLosProductos()
  return [a, b]
    .filter(Boolean)
    .map((p, i) => `${i + 2} ${p.producto.nombre.split(' ')[0].toLowerCase()}`)
    .join(', ')
}

function saludo(): string {
  return [
    `¡Hola! Soy el asistente de cotizaciones de ${nombresEmpresas()}.`,
    `Escríbeme los productos y cantidades, por ejemplo: *${ejemplo()}*.`,
    'Escribe *PRODUCTOS* para ver la lista o *ASESOR* para hablar con una persona.',
  ].join('\n')
}

function listaProductos(empresaId?: IdEmpresa): string {
  const empresas = empresaId ? EMPRESAS.filter((e) => e.id === empresaId) : EMPRESAS
  const bloques = empresas.map((e) =>
    [
      `*${e.nombreComercial}*`,
      ...obtenerProductos(e.id).map(
        (p) => `• ${p.nombre} — ${formatearDolares(p.precioCentavos)} / ${p.unidad} (${p.codigo})`,
      ),
    ].join('\n'),
  )
  return [...bloques, 'Precios sin IVA. Escribe el producto y la cantidad, o el código.'].join('\n\n')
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
  const { nombre, identificacion, direccion } = borrador.cliente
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
    '',
    'Responde *SÍ* para generar el PDF, o *CANCELAR*.',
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

function opcionesNumeradas(opciones: { empresaId: IdEmpresa; codigo: string }[], mostrarEmpresa: boolean): string {
  return opciones
    .map((o, i) => {
      const p = producto(o.empresaId, o.codigo)
      return `${i + 1}) ${p?.nombre ?? o.codigo}${mostrarEmpresa ? ` (${nombreEmpresa(o.empresaId)})` : ''}`
    })
    .join('\n')
}

function procesarProductos(borrador: Borrador, mensaje: string, esNuevo: boolean): Resultado {
  const catalogo: ProductoDeEmpresa[] = todosLosProductos()
  const pedidos = interpretarPedidos(mensaje, catalogo)
  const agregados: string[] = []
  const noEncontrados: string[] = []
  const deOtraEmpresa: string[] = []
  const cantidadesInvalidas: string[] = []
  let ambiguo: Borrador['pendiente']

  for (const pedido of pedidos) {
    let candidatos = pedido.candidatos
    if (borrador.empresaId) {
      const deEsta = candidatos.filter((c) => c.empresaId === borrador.empresaId)
      if (deEsta.length === 0 && candidatos.length > 0) {
        deOtraEmpresa.push(`${candidatos[0].producto.nombre} (${nombreEmpresa(candidatos[0].empresaId)})`)
        continue
      }
      candidatos = deEsta
    }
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

  // No se reconoció nada: saludo (conversación nueva) o ayuda.
  if (agregados.length === 0 && !ambiguo && deOtraEmpresa.length === 0 && cantidadesInvalidas.length === 0) {
    if (esNuevo || borrador.items.length === 0) return { borrador, acciones: [texto(saludo())] }
    return {
      borrador,
      acciones: [texto('No encontré ese producto. Escribe *PRODUCTOS* para ver la lista, o *LISTO* para continuar.')],
    }
  }

  const partes: string[] = []
  if (agregados.length > 0) partes.push(`Agregué:\n${agregados.map((a) => `• ${a}`).join('\n')}`)
  if (noEncontrados.length > 0) partes.push(`No encontré: ${noEncontrados.map((t) => `"${t}"`).join(', ')}.`)
  if (cantidadesInvalidas.length > 0) partes.push(`Revisa la cantidad de: ${cantidadesInvalidas.map((t) => `"${t}"`).join(', ')}.`)
  if (deOtraEmpresa.length > 0) {
    partes.push(
      `${deOtraEmpresa.join(', ')} no es de ${nombreEmpresa(borrador.empresaId!)}. ` +
        'Cada cotización es de una sola empresa: termina esta y luego escribe *NUEVA* para la otra.',
    )
  }

  if (ambiguo) {
    borrador.pendiente = ambiguo
    borrador.paso = 'elegir'
    const variasEmpresas = new Set(ambiguo.opciones.map((o) => o.empresaId)).size > 1
    partes.push(`¿Cuál de estos quieres?\n${opcionesNumeradas(ambiguo.opciones, variasEmpresas)}\nResponde con el número.`)
  } else if (borrador.items.length > 0) {
    partes.push(preguntaSiguiente(borrador))
  }
  return { borrador, acciones: [texto(partes.join('\n\n'))] }
}

/** Avanza la conversación con un mensaje de texto del cliente. */
export function responder(anterior: Borrador | null, mensaje: string): Resultado {
  const m = limpio(mensaje)
  const borrador: Borrador = anterior ? structuredClone(anterior) : nuevoBorrador()

  // Comandos que funcionan en cualquier paso.
  if (m.split(' ').some((p) => PALABRAS_ASESOR.includes(p))) {
    return {
      borrador: anterior,
      acciones: [{ tipo: 'humano', texto: 'Te comunico con un asesor. En breve te responde una persona.', motivo: 'El cliente pidió un asesor.' }],
    }
  }
  if (m === 'cancelar' || m === 'cancela') {
    return { borrador: null, acciones: [texto('Listo, cancelé la cotización. Escríbeme cuando quieras empezar otra.')] }
  }
  if (m === 'nueva' || m === 'nueva cotizacion' || m === 'empezar' || m === 'reiniciar') {
    return { borrador: nuevoBorrador(), acciones: [texto(`Empecemos una nueva cotización.\n\n${saludo()}`)] }
  }
  if (PALABRAS_LISTA.includes(m)) {
    return { borrador, acciones: [texto(listaProductos(borrador.empresaId))] }
  }

  switch (borrador.paso) {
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
      return procesarProductos(borrador, mensaje, false)
    }

    case 'productos': {
      if (PALABRAS_LISTO.includes(m)) {
        if (borrador.items.length === 0) {
          return { borrador, acciones: [texto(`Aún no agregaste productos.\n\n${saludo()}`)] }
        }
        borrador.paso = 'nombre'
        return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
      }
      return procesarProductos(borrador, mensaje, anterior === null)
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
      borrador.paso = 'confirmar'
      return { borrador, acciones: [texto(preguntaSiguiente(borrador))] }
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
