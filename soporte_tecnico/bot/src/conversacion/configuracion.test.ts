import { describe, expect, it } from 'vitest'
import { armarConfiguracion, TEXTOS_POR_DEFECTO } from './configuracion.ts'

describe('armarConfiguracion', () => {
  it('usa los valores de la base y completa lo que falta', () => {
    const config = armarConfiguracion([
      { clave: 'mensaje_saludo', valor: 'Hola desde la base' },
      { clave: 'max_intentos_fallidos', valor: 3 },
      { clave: 'horario_atencion', valor: null },
      { clave: 'preguntas_datos', valor: { ciudad: '¿Ciudad?' } },
    ])
    expect(config.textos.mensaje_saludo).toBe('Hola desde la base')
    expect(config.textos.mensaje_no_entendi).toBe(TEXTOS_POR_DEFECTO.mensaje_no_entendi)
    expect(config.maxIntentosFallidos).toBe(3)
    expect(config.minutosParaAbandono).toBe(1440)
    expect(config.horario).toBeNull()
    expect(config.preguntasDatos.ciudad).toBe('¿Ciudad?')
    expect(config.preguntasDatos.foto).toBeTruthy()
  })
  it('un texto puede tener varias formas', () => {
    const config = armarConfiguracion([{ clave: 'mensaje_resuelto', valor: ['¡Listo!', '  ', '¡Qué bueno!'] }])
    expect(config.variantes.mensaje_resuelto).toEqual(['¡Listo!', '¡Qué bueno!'])
    expect(config.textos.mensaje_resuelto).toBe('¡Listo!')
    expect(config.variantes.mensaje_saludo).toHaveLength(1)
  })
  it('ignora valores inválidos', () => {
    const config = armarConfiguracion([
      { clave: 'mensaje_saludo', valor: '  ' },
      { clave: 'max_intentos_fallidos', valor: -1 },
    ])
    expect(config.textos.mensaje_saludo).toBe(TEXTOS_POR_DEFECTO.mensaje_saludo)
    expect(config.maxIntentosFallidos).toBe(2)
  })
})
