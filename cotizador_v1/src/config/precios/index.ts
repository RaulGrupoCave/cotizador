import { EMPRESAS } from '../empresas'
import type { IdEmpresa, Producto } from '../../domain/tipos'
import { leerListaProductos } from './leerLista'

// Lista de productos de cada empresa: ./listas/lista_producto_<id>.csv (la misma que usa el bot de WhatsApp).
// Los archivos se incluyen en la app al compilar: al cambiar precios hay que volver a publicar.
const ARCHIVOS = import.meta.glob<string>('./listas/lista_producto_*.csv', { query: '?raw', import: 'default', eager: true })

const PRODUCTOS_POR_EMPRESA = new Map<IdEmpresa, Producto[]>(
  EMPRESAS.map((e) => {
    const archivo = `lista_producto_${e.id}.csv`
    const texto = ARCHIVOS[`./listas/${archivo}`]
    if (texto === undefined) throw new Error(`Falta la lista de productos ${archivo}`)
    return [e.id, leerListaProductos(texto, archivo)]
  }),
)

export function obtenerProductos(empresaId: IdEmpresa): Producto[] {
  return PRODUCTOS_POR_EMPRESA.get(empresaId) ?? []
}
