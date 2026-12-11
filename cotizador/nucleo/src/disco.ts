import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { IdEmpresa, Producto } from './domain/tipos'
import { leerListaProductos } from './config/precios/leerLista'

// Archivos del núcleo en el disco. Solo para Node (el bot y las pruebas); la página web los recibe a través de Vite.

/** Listas de precios en CSV, una por empresa (`lista_producto_<id>.csv`). */
export const CARPETA_LISTAS = resolve(import.meta.dirname, 'config', 'precios', 'listas')

/** Archivos públicos compartidos: `logos/<id>.png`. La ruta del logo en `empresas.ts` es relativa a esta carpeta. */
export const CARPETA_PUBLICA = resolve(import.meta.dirname, '..', 'public')

export function archivoLista(empresaId: IdEmpresa): string {
  return join(CARPETA_LISTAS, `lista_producto_${empresaId}.csv`)
}

/** Lee y valida la lista de productos de la empresa desde su CSV. */
export function leerProductosDeDisco(empresaId: IdEmpresa): Producto[] {
  return leerListaProductos(readFileSync(archivoLista(empresaId), 'utf8'), `lista_producto_${empresaId}.csv`)
}
