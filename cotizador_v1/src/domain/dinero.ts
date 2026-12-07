const formateador = new Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' })
const formateadorNumero = new Intl.NumberFormat('es-EC', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** 123456 → "$1.234,56" */
export function formatearDolares(centavos: number): string {
  return formateador.format(centavos / 100)
}

/** 1500 → "15,00" (sin símbolo; útil como placeholder de inputs). */
export function formatearNumero(centavos: number): string {
  return formateadorNumero.format(centavos / 100)
}

/**
 * Convierte lo que escribe el usuario a centavos. Acepta coma o punto decimal
 * ("12,50", "12.50", "$1.234,56", "1234"). Devuelve null si no es un monto válido.
 */
export function parsearMontoACentavos(texto: string): number | null {
  let limpio = texto.trim().replace(/[\s$]/g, '')
  if (!limpio) return null

  const ultimaComa = limpio.lastIndexOf(',')
  const ultimoPunto = limpio.lastIndexOf('.')
  if (ultimaComa > ultimoPunto) {
    // la coma es el separador decimal; los puntos son de miles
    limpio = limpio.replace(/\./g, '').replace(',', '.')
  } else if (ultimaComa !== -1) {
    // el punto es el separador decimal; las comas son de miles
    limpio = limpio.replace(/,/g, '')
  }

  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return null
  return Math.round(Number(limpio) * 100)
}
