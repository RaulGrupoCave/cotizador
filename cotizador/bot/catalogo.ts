import { EMPRESAS } from '@cotizador/nucleo/config/empresas'
import { leerListaProductos } from '@cotizador/nucleo/config/precios/leerLista'
import { archivoLista, leerProductosDeDisco } from '@cotizador/nucleo/disco'
import type { IdEmpresa, Producto } from '@cotizador/nucleo/domain/tipos'

// Listas de productos del bot: los mismos CSV que usa la página web (nucleo/src/config/precios/listas/),
// leídos del disco. Formato en nucleo/src/config/precios/leerLista.ts. Al cambiar un archivo hay que reiniciar el bot.

export { archivoLista, leerListaProductos }

const cache = new Map<IdEmpresa, Producto[]>()

/** Productos de la empresa, leídos de su archivo la primera vez. */
export function obtenerProductos(empresaId: IdEmpresa): Producto[] {
  let productos = cache.get(empresaId)
  if (!productos) {
    productos = leerProductosDeDisco(empresaId)
    cache.set(empresaId, productos)
  }
  return productos
}

/** Lee las listas de todas las empresas del bot (al arrancar, para fallar enseguida si una está mal). */
export function cargarCatalogos(): { empresaId: IdEmpresa; productos: number }[] {
  return EMPRESAS.map((e) => ({ empresaId: e.id, productos: obtenerProductos(e.id).length }))
}
