// Formatos de texto compartidos por la previsualización y el PDF.

// Siempre en hora de Ecuador: el bot puede correr en un servidor con otra zona horaria.
const ZONA = 'America/Guayaquil'
const formatoFecha = new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: ZONA })
const formatoHora = new Intl.DateTimeFormat('es-EC', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: ZONA })

/** "10/12/2026" */
export function formatearFecha(fecha: Date): string {
  return formatoFecha.format(fecha)
}

/** "11:45" */
export function formatearHora(fecha: Date): string {
  return formatoHora.format(fecha)
}

/** Fecha + n días (para "Válida hasta"). */
export function sumarDias(fecha: Date, dias: number): Date {
  return new Date(fecha.getTime() + dias * 24 * 60 * 60 * 1000)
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
