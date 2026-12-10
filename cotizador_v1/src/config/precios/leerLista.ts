import type { Producto } from '../../domain/tipos'

// Lee una lista de productos en CSV (una por empresa, en ./listas/lista_producto_<id>.csv).
// La usan la app web (src/config/precios/index.ts) y el bot de WhatsApp (servidor/catalogo.ts).
// Se puede abrir y guardar con Excel. Columnas (separadas por ";"):
//   codigo, nombre, precio  → obligatorias. Precio en dólares SIN IVA: 250.00 o 250,00.
//   unidad                  → opcional (por defecto "unidad").
//   grava_iva               → opcional: "no" para productos con IVA 0 % (por defecto sí grava).
// Cualquier otra columna (id, descripcion…) se ignora.

/** Separa el CSV en filas y celdas. Respeta comillas ("Pantalla 55"""), ";" y saltos de línea dentro de comillas. */
function filasCsv(texto: string): string[][] {
  const filas: string[][] = []
  let fila: string[] = []
  let celda = ''
  let entreComillas = false
  const contenido = texto.replace(/^\uFEFF/, '')
  for (let i = 0; i < contenido.length; i++) {
    const c = contenido[i]
    if (entreComillas) {
      if (c === '"' && contenido[i + 1] === '"') {
        celda += '"'
        i++
      } else if (c === '"') entreComillas = false
      else celda += c
    } else if (c === '"') entreComillas = true
    else if (c === ';') {
      fila.push(celda)
      celda = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && contenido[i + 1] === '\n') i++
      fila.push(celda)
      filas.push(fila)
      fila = []
      celda = ''
    } else celda += c
  }
  if (celda !== '' || fila.length > 0) {
    fila.push(celda)
    filas.push(fila)
  }
  return filas.filter((f) => f.some((c) => c.trim() !== ''))
}

/** "1500.00" / "1500,00" / "$1500" → 150000 centavos. Sin separador de miles. */
function centavos(valor: string): number | null {
  const limpio = valor.trim().replace(/^\$\s*/, '')
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(limpio)) return null
  return Math.round(Number(limpio.replace(',', '.')) * 100)
}

/** Lee el texto de una lista de productos. Lanza un error claro (archivo y fila) si algo está mal. */
export function leerListaProductos(texto: string, archivo = 'lista de productos'): Producto[] {
  const [encabezado, ...filas] = filasCsv(texto)
  if (!encabezado) throw new Error(`${archivo}: el archivo está vacío`)
  const columnas = encabezado.map((c) => c.trim().toLowerCase())
  const columna = (nombre: string) => columnas.indexOf(nombre)
  for (const obligatoria of ['codigo', 'nombre', 'precio']) {
    if (columna(obligatoria) < 0) throw new Error(`${archivo}: falta la columna "${obligatoria}"`)
  }

  const productos: Producto[] = []
  const codigos = new Set<string>()
  filas.forEach((fila, i) => {
    const numeroFila = i + 2 // +1 por el encabezado y +1 porque Excel cuenta desde 1
    const celda = (nombre: string) => (columna(nombre) >= 0 ? (fila[columna(nombre)] ?? '').trim() : '')
    const codigo = celda('codigo')
    const nombre = celda('nombre').replace(/\s+/g, ' ')
    const precio = centavos(celda('precio'))
    if (!codigo) throw new Error(`${archivo}, fila ${numeroFila}: falta el código`)
    if (!nombre) throw new Error(`${archivo}, fila ${numeroFila}: falta el nombre`)
    if (precio === null) throw new Error(`${archivo}, fila ${numeroFila}: precio no válido "${celda('precio')}"`)
    if (codigos.has(codigo.toUpperCase())) throw new Error(`${archivo}, fila ${numeroFila}: el código ${codigo} está repetido`)
    codigos.add(codigo.toUpperCase())
    productos.push({
      codigo,
      nombre,
      unidad: celda('unidad') || 'unidad',
      precioCentavos: precio,
      gravaIva: !/^(no|n|0|false)$/i.test(celda('grava_iva')),
    })
  })
  if (productos.length === 0) throw new Error(`${archivo}: no tiene productos`)
  return productos
}
