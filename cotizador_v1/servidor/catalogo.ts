import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { EMPRESAS } from '../src/config/empresas'
import { leerListaProductos } from '../src/config/precios/leerLista'
import type { IdEmpresa, Producto } from '../src/domain/tipos'

// Listas de productos del bot: los mismos CSV que usa la app web (src/config/precios/listas/),
// leídos del disco. Formato en src/config/precios/leerLista.ts. Al cambiar un archivo hay que reiniciar el bot.

export { leerListaProductos }

export const CARPETA_LISTAS = resolve(import.meta.dirname, '..', 'src', 'config', 'precios', 'listas')

export function archivoLista(empresaId: IdEmpresa): string {
  return join(CARPETA_LISTAS, `lista_producto_${empresaId}.csv`)
}

const cache = new Map<IdEmpresa, Producto[]>()

/** Productos de la empresa, leídos de su archivo la primera vez. */
export function obtenerProductos(empresaId: IdEmpresa): Producto[] {
  let productos = cache.get(empresaId)
  if (!productos) {
    const archivo = archivoLista(empresaId)
    productos = leerListaProductos(readFileSync(archivo, 'utf8'), `lista_producto_${empresaId}.csv`)
    cache.set(empresaId, productos)
  }
  return productos
}

/** Lee las listas de todas las empresas del bot (al arrancar, para fallar enseguida si una está mal). */
export function cargarCatalogos(): { empresaId: IdEmpresa; productos: number }[] {
  return EMPRESAS.map((e) => ({ empresaId: e.id, productos: obtenerProductos(e.id).length }))
}
