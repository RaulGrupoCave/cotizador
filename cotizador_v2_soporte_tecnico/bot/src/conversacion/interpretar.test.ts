import { describe, expect, it } from 'vitest'
import { esCortesia, esSaludo, limpiar, numeroElegido, pideAsesor, pideMenu, respuestaSiNo } from './interpretar.ts'

describe('limpiar', () => {
  it('quita tildes, signos y mayúsculas', () => {
    expect(limpiar('  ¡Sí, MENÚ!  ')).toBe('si menu')
  })
})

describe('pideAsesor', () => {
  it.each(['ASESOR', 'asesor por favor', 'quiero hablar con alguien', 'pásame con un humano', 'necesito una persona real'])(
    'reconoce "%s"',
    (texto) => expect(pideAsesor(texto)).toBe(true),
  )
  it.each(['la pantalla no prende', 'hola'])('no confunde "%s"', (texto) => expect(pideAsesor(texto)).toBe(false))
})

describe('pideMenu', () => {
  it.each(['MENÚ', 'menu', 'Ver menú', 'opciones'])('reconoce "%s"', (texto) => expect(pideMenu(texto)).toBe(true))
  it('no reconoce frases más largas', () => expect(pideMenu('el menú de la pantalla no sale')).toBe(false))
})

describe('respuestaSiNo', () => {
  it.each(['Sí', 'si', 'siii', 'ya', 'Listo, gracias', 'ya se ve la imagen', 'ya se actualizaron', 'funcionó', '👍'])(
    '"%s" es sí',
    (texto) => expect(respuestaSiNo(texto)).toBe('si'),
  )
  it.each(['No', 'nop', 'todavía no', 'sigue igual', 'ya lo hice y no funciona', 'no se ve nada', '👎'])(
    '"%s" es no',
    (texto) => expect(respuestaSiNo(texto)).toBe('no'),
  )
  it.each(['qué es un router', 'mañana lo reviso'])('"%s" no es ni sí ni no', (texto) => expect(respuestaSiNo(texto)).toBeNull())

  it.each(['Sí, ya funciona, gracias', 'si señor', 'ya está', 'Listo, ya quedó', 'sí ya está funcionando'])(
    '"%s" es sí',
    (texto) => expect(respuestaSiNo(texto)).toBe('si'),
  )

  // De la prueba por WhatsApp: el paso decía "Revisa que el equipo esté conectado…".
  it.each(['Si esta conectado', 'sí tiene internet', 'ya lo revisé', 'ya está conectado', 'listo, ya lo enchufé', 'sí pero se apagó otra vez'])(
    '"%s" empieza con sí pero habla de otra cosa: no queda claro',
    (texto) => expect(respuestaSiNo(texto, 'Espera unos minutos. ¿Ya se actualizaron los videos?')).toBeNull(),
  )

  it.each(['ok', 'Gracias', 'dale', 'perfecto, gracias'])('"%s" solo no confirma que se resolvió', (texto) =>
    expect(respuestaSiNo(texto)).toBeNull(),
  )

  it('un sí que repite la pregunta vale como sí', () => {
    expect(respuestaSiNo('Si se ve', '¿Ya se ve la imagen?')).toBe('si')
    expect(respuestaSiNo('sí, ya se actualizó el video', 'Espera unos minutos. ¿Ya se actualizaron los videos?')).toBe('si')
    expect(respuestaSiNo('si cargó', 'Cuando lo desbloqueen, espera unos minutos. ¿Ya cargó el video?')).toBe('si')
    expect(respuestaSiNo('Si se ve')).toBeNull()
  })
})

describe('numeroElegido', () => {
  it('acepta número, palabra u "opción N" dentro del rango', () => {
    expect(numeroElegido('2', 3)).toBe(2)
    expect(numeroElegido('la opción 1', 3)).toBe(1)
    expect(numeroElegido('el dos', 3)).toBe(2)
    expect(numeroElegido('3.', 3)).toBe(3)
  })
  it('rechaza números fuera de rango y frases', () => {
    expect(numeroElegido('4', 3)).toBeNull()
    expect(numeroElegido('0', 3)).toBeNull()
    expect(numeroElegido('tengo 2 pantallas en negro', 3)).toBeNull()
  })
})

describe('esSaludo y esCortesia', () => {
  it('un saludo solo', () => {
    expect(esSaludo('Hola, buenas tardes')).toBe(true)
    expect(esSaludo('hola, la pantalla está en negro')).toBe(false)
  })
  it('un agradecimiento solo', () => {
    expect(esCortesia('Ok, muchas gracias!')).toBe(true)
    expect(esCortesia('🙏')).toBe(true)
    expect(esCortesia('gracias, pero sigue en negro')).toBe(false)
    expect(esCortesia('')).toBe(false)
  })
})
