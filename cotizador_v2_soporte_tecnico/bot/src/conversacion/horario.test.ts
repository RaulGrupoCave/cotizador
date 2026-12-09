import { describe, expect, it } from 'vitest'
import { fueraDeHorario } from './horario.ts'

const horario = { zona: 'America/Guayaquil', dias: { lun: ['08:30', '17:30'] as [string, string] } }

describe('fueraDeHorario', () => {
  it('sin horario definido nunca está fuera', () => {
    expect(fueraDeHorario(null, new Date())).toBe(false)
  })
  it('usa la hora de Ecuador (UTC-5)', () => {
    // Lunes 7 de diciembre de 2026
    expect(fueraDeHorario(horario, new Date('2026-12-07T13:30:00Z'))).toBe(false) // 08:30
    expect(fueraDeHorario(horario, new Date('2026-12-07T13:29:00Z'))).toBe(true) // 08:29
    expect(fueraDeHorario(horario, new Date('2026-12-07T22:30:00Z'))).toBe(true) // 17:30
  })
  it('un día que no aparece es un día sin atención', () => {
    expect(fueraDeHorario(horario, new Date('2026-12-08T15:00:00Z'))).toBe(true) // martes
  })
})
