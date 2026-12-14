import { buscarEmpresa, esIdEmpresa } from '../config/empresas'
import type { CotizacionLista, IdEmpresa } from './tipos'

// Historial común de cotizaciones (bot y página web). Se guarda una copia de lo que salió en el PDF:
// no cambia si después cambian los precios. Los montos van en centavos y las fechas en ISO (UTC).

export type OrigenCotizacion = 'bot' | 'web'

export interface ProductoGuardado {
  codigo: string
  nombre: string
  unidad: string
  gravaIva: boolean
  cantidad: number
  precioUnitarioCentavos: number
  subtotalCentavos: number
  descripcion: string | null
}

/** Los campos `null` son de cotizaciones del bot anteriores a que se guardara ese dato (2026-12-14). */
export interface CotizacionGuardada {
  /** Bot: el número. Web: identificador al azar (dos dispositivos pueden repetir el número). */
  id: string
  origen: OrigenCotizacion
  numero: string
  fecha: string
  /** Falta en las guardadas antes de que se pudiera cambiar y en las del bot: es la misma `fecha`. */
  fechaEmision?: string | null
  validaHasta: string | null
  empresaId: IdEmpresa
  vendedor: { nombre: string; correo: string; telefono: string } | null
  cliente: { nombre: string; identificacion: string; direccion: string; telefono?: string | null; correo: string | null } | null
  formaPago: string | null
  ivaPorcentaje: number | null
  observacion: string | null
  /** Falta en las guardadas antes de tener este campo. */
  terminos?: string | null
  productos: ProductoGuardado[]
  subtotalCentavos: number
  descuentoCentavos: number
  ivaCentavos: number
  totalCentavos: number
}

/** Lo que se muestra de cada cotización en la lista. */
export interface ResumenCotizacion {
  id: string
  origen: OrigenCotizacion
  numero: string
  fecha: string
  empresaId: IdEmpresa
  cliente: string | null
  identificacion: string | null
  vendedor: string | null
  totalCentavos: number
}

/** Detalle que entrega el servidor: la cotización y, si es del bot, el enlace a su conversación de Chatwoot. */
export interface DetalleCotizacion {
  cotizacion: CotizacionGuardada
  enlaceConversacion: string | null
}

export function resumirCotizacion(c: CotizacionGuardada): ResumenCotizacion {
  return {
    id: c.id,
    origen: c.origen,
    numero: c.numero,
    fecha: c.fecha,
    empresaId: c.empresaId,
    cliente: c.cliente?.nombre ?? null,
    identificacion: c.cliente?.identificacion ?? null,
    vendedor: c.vendedor?.nombre || null,
    totalCentavos: c.totalCentavos,
  }
}

export function guardarComo(origen: OrigenCotizacion, id: string, c: CotizacionLista): CotizacionGuardada {
  return {
    id,
    origen,
    numero: c.numero,
    fecha: c.fecha.toISOString(),
    fechaEmision: c.fechaEmision.toISOString(),
    validaHasta: c.validaHasta.toISOString(),
    empresaId: c.empresa.id,
    vendedor: { nombre: c.ejecutivo.nombre, correo: c.ejecutivo.correo, telefono: c.ejecutivo.telefono },
    cliente: {
      nombre: c.cliente.nombre,
      identificacion: c.cliente.identificacion,
      direccion: c.cliente.direccion,
      telefono: c.cliente.telefono ?? null,
      correo: c.cliente.correo ?? null,
    },
    formaPago: c.formaPago,
    ivaPorcentaje: c.ivaPorcentaje,
    observacion: c.observacion || null,
    terminos: c.terminos || null,
    productos: c.lineas.map(({ item, precioUnitarioCentavos, subtotalCentavos }) => ({
      codigo: item.producto.codigo,
      nombre: item.producto.nombre,
      unidad: item.producto.unidad,
      gravaIva: item.producto.gravaIva,
      cantidad: item.cantidad,
      precioUnitarioCentavos,
      subtotalCentavos,
      descripcion: item.descripcion ?? null,
    })),
    subtotalCentavos: c.totales.subtotalCentavos,
    descuentoCentavos: c.totales.descuentoCentavos,
    ivaCentavos: c.totales.ivaCentavos,
    totalCentavos: c.totales.totalCentavos,
  }
}

/** Vuelve a armar la hoja (previsualización y PDF) con los datos guardados. `null` si es antigua y le faltan datos. */
export function abrirGuardada(c: CotizacionGuardada): CotizacionLista | null {
  const empresa = buscarEmpresa(c.empresaId)
  if (!empresa || !c.cliente || !c.vendedor || !c.validaHasta || c.ivaPorcentaje === null || c.productos.length === 0) return null
  return {
    numero: c.numero,
    fecha: new Date(c.fecha),
    fechaEmision: new Date(c.fechaEmision ?? c.fecha),
    validaHasta: new Date(c.validaHasta),
    empresa,
    cliente: { ...c.cliente, telefono: c.cliente.telefono ?? undefined, correo: c.cliente.correo ?? undefined },
    ejecutivo: c.vendedor,
    formaPago: c.formaPago ?? '',
    ivaPorcentaje: c.ivaPorcentaje,
    observacion: c.observacion ?? '',
    terminos: c.terminos ?? '',
    lineas: c.productos.map((p) => ({
      item: {
        producto: {
          codigo: p.codigo,
          nombre: p.nombre,
          unidad: p.unidad,
          precioCentavos: p.precioUnitarioCentavos,
          gravaIva: p.gravaIva,
        },
        cantidad: p.cantidad,
        descripcion: p.descripcion ?? undefined,
      },
      precioUnitarioCentavos: p.precioUnitarioCentavos,
      subtotalCentavos: p.subtotalCentavos,
    })),
    totales: {
      subtotalCentavos: c.subtotalCentavos,
      descuentoCentavos: c.descuentoCentavos,
      ivaCentavos: c.ivaCentavos,
      totalCentavos: c.totalCentavos,
    },
  }
}

// ── Validación de lo que manda la página web al servidor ──

class DatoInvalido extends Error {}

function exigir(condicion: boolean): asserts condicion {
  if (!condicion) throw new DatoInvalido()
}

function objeto(v: unknown): Record<string, unknown> {
  exigir(typeof v === 'object' && v !== null && !Array.isArray(v))
  return v as Record<string, unknown>
}

// Límites holgados: la página no limita el largo de estos campos y una cotización válida no se debe rechazar.
function texto(v: unknown, maximo = 2000): string {
  exigir(typeof v === 'string' && v.length <= maximo)
  return v
}

function textoObligatorio(v: unknown): string {
  const t = texto(v)
  exigir(t.trim() !== '')
  return t
}

function textoONull(v: unknown): string | null {
  return v === null ? null : texto(v)
}

/** Campos agregados después: una cotización que quedó pendiente en un dispositivo puede no traerlos. */
function textoSiHay(v: unknown): string | null {
  return v === undefined ? null : textoONull(v)
}

function centavos(v: unknown): number {
  exigir(Number.isSafeInteger(v) && (v as number) >= 0)
  return v as number
}

function numeroPositivo(v: unknown): number {
  exigir(typeof v === 'number' && Number.isFinite(v) && v > 0)
  return v
}

function fechaIso(v: unknown): string {
  const fecha = new Date(texto(v, 40))
  exigir(!Number.isNaN(fecha.getTime()))
  return fecha.toISOString()
}

/** Revisa una cotización recibida de la página web. Solo copia los campos conocidos; `null` si algo no es válido. */
export function leerCotizacionWeb(dato: unknown): CotizacionGuardada | null {
  try {
    const c = objeto(dato)
    const vendedor = objeto(c.vendedor)
    const cliente = objeto(c.cliente)
    const id = texto(c.id)
    const empresaId = texto(c.empresaId)
    const numero = texto(c.numero, 40)
    exigir(/^[0-9a-f]{32}$/.test(id))
    exigir(esIdEmpresa(empresaId))
    // Sin la marca del bot ("-B-"; antes "-W-"): una cotización de la web nunca puede pasar por una del bot.
    exigir(/^[A-Z]+-\d+$/.test(numero))
    exigir(Array.isArray(c.productos) && c.productos.length > 0 && c.productos.length <= 500)
    exigir(typeof c.ivaPorcentaje === 'number' && c.ivaPorcentaje >= 0 && c.ivaPorcentaje <= 100)

    const guardada: CotizacionGuardada = {
      id,
      origen: 'web',
      numero,
      fecha: fechaIso(c.fecha),
      fechaEmision: fechaIso(c.fechaEmision ?? c.fecha),
      validaHasta: fechaIso(c.validaHasta),
      empresaId,
      vendedor: { nombre: textoObligatorio(vendedor.nombre), correo: texto(vendedor.correo), telefono: texto(vendedor.telefono) },
      cliente: {
        nombre: textoObligatorio(cliente.nombre),
        identificacion: textoObligatorio(cliente.identificacion),
        direccion: texto(cliente.direccion),
        telefono: textoSiHay(cliente.telefono),
        correo: textoONull(cliente.correo),
      },
      formaPago: texto(c.formaPago),
      ivaPorcentaje: c.ivaPorcentaje,
      observacion: textoONull(c.observacion),
      terminos: textoSiHay(c.terminos),
      productos: c.productos.map((dato: unknown) => {
        const p = objeto(dato)
        exigir(typeof p.gravaIva === 'boolean')
        return {
          codigo: textoObligatorio(p.codigo),
          nombre: textoObligatorio(p.nombre),
          unidad: texto(p.unidad),
          gravaIva: p.gravaIva,
          cantidad: numeroPositivo(p.cantidad),
          precioUnitarioCentavos: centavos(p.precioUnitarioCentavos),
          subtotalCentavos: centavos(p.subtotalCentavos),
          descripcion: textoONull(p.descripcion),
        }
      }),
      subtotalCentavos: centavos(c.subtotalCentavos),
      descuentoCentavos: centavos(c.descuentoCentavos),
      ivaCentavos: centavos(c.ivaCentavos),
      totalCentavos: centavos(c.totalCentavos),
    }
    exigir(guardada.totalCentavos === guardada.subtotalCentavos - guardada.descuentoCentavos + guardada.ivaCentavos)
    return guardada
  } catch (error) {
    if (error instanceof DatoInvalido) return null
    throw error
  }
}
