// Formatos de texto compartidos por la previsualización y el PDF.

const formatoFecha = new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: 'long', year: 'numeric' })

export function formatearFecha(fecha: Date): string {
  return formatoFecha.format(fecha)
}

export function formatearCantidad(n: number): string {
  return n.toLocaleString('es-EC', { maximumFractionDigits: 2 })
}

/** "Comercial Andina S.A." → "Comercial-Andina-SA" (sin tildes ni símbolos, para nombres de archivo). */
export function aTextoArchivo(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
