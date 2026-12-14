import { sumarDias } from './formato'

// Fecha de emisión y validez que cambia el vendedor (card "Detalle" de la web, FECHAS en el bot).
// Se escriben como "aaaa-mm-dd", siempre en hora de Ecuador.

/** Lo que cambió el vendedor. Sin valor = no la ha tocado (se calcula sola); '' = la borró. */
export interface FechasEscritas {
  emision?: string
  validaHasta?: string
}

export interface FechasResueltas {
  /** Valores de los campos. */
  textos: Required<FechasEscritas>
  /** Fechas para la hoja. Con un campo en error, la que sale por defecto. */
  emision: Date
  validaHasta: Date
  errores: FechasEscritas
}

// "en-CA" escribe las fechas como aaaa-mm-dd.
const formatoCampo = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'America/Guayaquil',
})

/** Mediodía de Ecuador, lejos del cambio de día. `null` si está vacía o mal escrita. */
function leerFecha(texto: string): Date | null {
  if (!/^20\d{2}-\d{2}-\d{2}$/.test(texto)) return null
  const fecha = new Date(`${texto}T12:00:00-05:00`)
  // Un día que no existe ("2026-02-31") JavaScript lo pasa al mes siguiente: se rechaza.
  return Number.isNaN(fecha.getTime()) || formatoCampo.format(fecha) !== texto ? null : fecha
}

/** La emisión es hoy y la validez, los días de la empresa desde la emisión, salvo que el vendedor las cambie. */
export function resolverFechas(escritas: FechasEscritas, ahora: Date, diasValidez: number): FechasResueltas {
  const errores: FechasEscritas = {}

  const textoEmision = escritas.emision ?? formatoCampo.format(ahora)
  const emisionLeida = leerFecha(textoEmision)
  if (!emisionLeida) errores.emision = 'Ingresa una fecha válida'
  const emision = emisionLeida ?? ahora

  const porDefecto = sumarDias(emision, diasValidez)
  const textoValidaHasta = escritas.validaHasta ?? formatoCampo.format(porDefecto)
  const validaLeida = leerFecha(textoValidaHasta)
  if (!validaLeida) errores.validaHasta = 'Ingresa una fecha válida'
  else if (emisionLeida && validaLeida < emisionLeida) errores.validaHasta = 'No puede ser antes de la fecha de emisión'

  return {
    textos: { emision: textoEmision, validaHasta: textoValidaHasta },
    emision,
    validaHasta: validaLeida ?? porDefecto,
    errores,
  }
}
