// ¿Están los asesores atendiendo ahora? Función pura.

import type { Horario } from './tipos.ts'

// Claves de los días en soporte.configuracion (horario_atencion), sin tildes.
const DIAS: Record<string, string> = { Mon: 'lun', Tue: 'mar', Wed: 'mie', Thu: 'jue', Fri: 'vie', Sat: 'sab', Sun: 'dom' }

// Sin horario definido se considera que siempre hay atención (no se avisa nada).
export function fueraDeHorario(horario: Horario | null, ahora: Date): boolean {
  if (!horario) return false
  let partes: Intl.DateTimeFormatPart[]
  try {
    partes = new Intl.DateTimeFormat('en-US', {
      timeZone: horario.zona,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(ahora)
  } catch {
    return false // zona inválida: mejor no avisar nada que avisar mal
  }
  const parte = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? ''
  const dia = DIAS[parte('weekday')] ?? ''
  const rango = horario.dias[dia]
  if (!rango) return true
  const hora = `${parte('hour')}:${parte('minute')}`
  return hora < rango[0] || hora >= rango[1]
}
