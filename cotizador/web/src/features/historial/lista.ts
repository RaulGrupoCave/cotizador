import { normalizar } from '@cotizador/nucleo/domain/buscar'
import { resumirCotizacion, type CotizacionGuardada, type OrigenCotizacion, type ResumenCotizacion } from '@cotizador/nucleo/domain/historial'
import type { IdEmpresa } from '@cotizador/nucleo/domain/tipos'

export interface Filtros {
  texto: string
  empresaId: IdEmpresa | ''
  origen: OrigenCotizacion | ''
}

export const SIN_FILTROS: Filtros = { texto: '', empresaId: '', origen: '' }

/** Lo del servidor más lo que aún no se sube desde este dispositivo, de la más nueva a la más antigua. */
export function unirConPendientes(servidor: ResumenCotizacion[], pendientes: CotizacionGuardada[]): ResumenCotizacion[] {
  const ids = new Set(pendientes.map((p) => p.id))
  return [...pendientes.map(resumirCotizacion), ...servidor.filter((c) => !ids.has(c.id))].sort((a, b) =>
    b.fecha.localeCompare(a.fecha),
  )
}

/** Busca por cliente, cédula/RUC, número y vendedor: todas las palabras deben aparecer, sin importar tildes. */
export function filtrarCotizaciones(cotizaciones: ResumenCotizacion[], { texto, empresaId, origen }: Filtros): ResumenCotizacion[] {
  const palabras = normalizar(texto).split(/\s+/).filter(Boolean)
  return cotizaciones.filter((c) => {
    if (empresaId && c.empresaId !== empresaId) return false
    if (origen && c.origen !== origen) return false
    if (palabras.length === 0) return true
    const contenido = normalizar([c.cliente, c.identificacion, c.numero, c.vendedor].filter(Boolean).join(' '))
    return palabras.every((palabra) => contenido.includes(palabra))
  })
}
