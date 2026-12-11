import type { Empresa } from '@cotizador/nucleo/domain/tipos'

// Numeración consecutiva por empresa, guardada en el dispositivo (v1 sin backend).
// Limitación conocida: dos dispositivos pueden generar el mismo número (ver MEMORY.md).

const clave = (empresa: Empresa) => `cotizador.numeracion.${empresa.id}`

export function formatearNumero(empresa: Empresa, consecutivo: number): string {
  return `${empresa.prefijoNumeracion}-${String(consecutivo).padStart(6, '0')}`
}

/** Reserva y devuelve el siguiente número, ej. "DP-000001". */
export function siguienteNumero(empresa: Empresa): string {
  let ultimo = 0
  try {
    ultimo = Number(localStorage.getItem(clave(empresa))) || 0
  } catch {
    // sin almacenamiento: se empieza en 1
  }
  const siguiente = ultimo + 1
  try {
    localStorage.setItem(clave(empresa), String(siguiente))
  } catch {
    // sin persistencia: no pasa nada
  }
  return formatearNumero(empresa, siguiente)
}
