import { EMPRESAS } from '@cotizador/nucleo/config/empresas'
import { leerListaProductos } from '@cotizador/nucleo/config/precios/leerLista'
import type { IdEmpresa, Producto } from '@cotizador/nucleo/domain/tipos'

// Lista de productos de cada empresa: nucleo/src/config/precios/listas/lista_producto_<id>.csv (la misma que usa el bot).
// Los archivos se incluyen en la app al compilar: al cambiar precios hay que volver a publicar.
const ARCHIVOS = import.meta.glob<string>('../../../nucleo/src/config/precios/listas/lista_producto_*.csv', {
  query: '?raw',
  import: 'default',
  eager: true,
})

/** Contenido de cada CSV por nombre de archivo (`lista_producto_<id>.csv`). */
const POR_NOMBRE = new Map(Object.entries(ARCHIVOS).map(([ruta, texto]) => [ruta.split('/').pop()!, texto]))

const PRODUCTOS_POR_EMPRESA = new Map<IdEmpresa, Producto[]>(
  EMPRESAS.map((e) => {
    const archivo = `lista_producto_${e.id}.csv`
    const texto = POR_NOMBRE.get(archivo)
    if (texto === undefined) throw new Error(`Falta la lista de productos ${archivo}`)
    return [e.id, leerListaProductos(texto, archivo)]
  }),
)

export function obtenerProductos(empresaId: IdEmpresa): Producto[] {
  return PRODUCTOS_POR_EMPRESA.get(empresaId) ?? []
}
