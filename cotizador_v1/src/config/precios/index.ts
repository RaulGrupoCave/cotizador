import type { IdEmpresa, Producto } from '../../domain/tipos'
import { PRODUCTOS_DUOPRINT } from './duoprint'
import { PRODUCTOS_TECHLED } from './techled'

const PRODUCTOS_POR_EMPRESA: Record<IdEmpresa, Producto[]> = {
  duoprint: PRODUCTOS_DUOPRINT,
  techled: PRODUCTOS_TECHLED,
}

export function obtenerProductos(empresaId: IdEmpresa): Producto[] {
  return PRODUCTOS_POR_EMPRESA[empresaId]
}
