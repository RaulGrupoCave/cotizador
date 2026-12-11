import { describe, expect, it } from 'vitest'
import { buscarEmpresa } from '@cotizador/nucleo/config/empresas'
import { formatearNumero } from './numeracion'

const empresa = buscarEmpresa('duoprint')!

describe('numeración', () => {
  it('usa el prefijo de la empresa y 6 dígitos', () => {
    expect(formatearNumero(empresa, 7)).toBe('DP-000007')
  })
})
