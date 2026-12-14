import { beforeEach, describe, expect, it } from 'vitest'
import { crearRegistroEnMemoria, type RegistroEnMemoria } from '../conocimiento/registro-memoria.ts'
import { crearMotorBusqueda } from '../motor/busqueda.ts'
import { armarConfiguracion } from './configuracion.ts'
import { atenderCambioDeEstado, atenderMensaje, avisoQueAplica, type Dependencias } from './flujo.ts'
import { limpiar } from './interpretar.ts'
import type { Lectura, Situacion } from '../motor/motor.ts'
import type { Articulo, Aviso, Candidato, Conocimiento, Mensajero } from './tipos.ts'

// Artículos inventados para las pruebas.
const ARTICULOS: Articulo[] = [
  {
    id: 'a-negro',
    codigo: 'EJ-001',
    titulo: 'La pantalla está en negro',
    categoriaId: 'cat-negro',
    ambito: 'pantalla',
    respuestaCorta: 'Suele ser la energía.',
    nivel: 'cliente',
    datosAPedir: ['codigo_pantalla', 'ciudad'],
    pasos: [
      { orden: 1, instruccion: 'Revisa que esté enchufada.', verificacion: '¿Ya se ve la imagen?' },
      { orden: 2, instruccion: 'Apágala y enciéndela.', verificacion: null },
    ],
  },
  {
    id: 'a-licencia',
    codigo: 'EJ-002',
    titulo: 'Licencia caducada',
    categoriaId: 'cat-licencia',
    ambito: 'plataforma',
    respuestaCorta: 'La licencia venció. Eso lo revisa un asesor.',
    nivel: 'asesor',
    datosAPedir: ['usuario_plataforma'],
    pasos: [],
  },
  {
    id: 'a-sin-contenido',
    codigo: 'EJ-003',
    titulo: 'La pantalla no muestra contenido',
    categoriaId: 'cat-negro',
    ambito: 'pantalla',
    respuestaCorta: null,
    nivel: 'cliente',
    datosAPedir: [],
    pasos: [{ orden: 1, instruccion: 'Presiona Home y OK dos veces.', verificacion: '¿Ya sale el contenido?' }],
  },
]

// Búsqueda falsa: el puntaje se fija por palabras clave.
const PUNTAJES: Record<string, [string, number][]> = {
  negro: [['a-negro', 0.95]],
  licencia: [['a-licencia', 0.9]],
  nada: [
    ['a-sin-contenido', 0.81],
    ['a-negro', 0.75],
  ],
}

function crearConocimientoFalso(avisos: Aviso[] = []): Conocimiento {
  const candidato = (id: string, puntaje: number): Candidato => {
    const a = ARTICULOS.find((x) => x.id === id)!
    return { articuloId: a.id, codigo: a.codigo, titulo: a.titulo, puntaje }
  }
  return {
    async articulo(id) {
      return ARTICULOS.find((a) => a.id === id) ?? null
    },
    async articulosPublicados() {
      return ARTICULOS.map((a) => ({ ...a, problema: a.titulo, cuandoAplica: null }))
    },
    async buscar(texto) {
      const t = limpiar(texto)
      const clave = Object.keys(PUNTAJES).find((k) => t.includes(k))
      return clave ? PUNTAJES[clave]!.map(([id, p]) => candidato(id, p)) : []
    },
    async categoriasMenu() {
      return [
        { id: 'cat-negro', textoMenu: 'La pantalla está en negro' },
        { id: 'cat-licencia', textoMenu: 'La licencia está caducada' },
      ]
    },
    async articulosDeCategoria(categoriaId) {
      return ARTICULOS.filter((a) => a.categoriaId === categoriaId).map((a) => candidato(a.id, 1))
    },
    async avisosActivos() {
      return avisos
    },
    async configuracion() {
      // Una sola forma de cada frase, para que las pruebas sepan qué esperar.
      return armarConfiguracion([
        { clave: 'frase_entendido', valor: 'Entiendo.' },
        { clave: 'frase_siguiente_paso', valor: 'Probemos otra cosa.' },
        { clave: 'mensaje_pedir_si_o_no', valor: 'No me quedó claro.' },
        { clave: 'mensaje_resuelto', valor: '¡Qué bueno que ya quedó!' },
      ])
    },
  }
}

interface Salida {
  tipo: 'texto' | 'nota' | 'estado'
  texto: string
}

function crearMensajeroFalso() {
  const salidas: Salida[] = []
  const mensajero: Mensajero = {
    async enviarTexto(_id, texto) {
      salidas.push({ tipo: 'texto', texto })
    },
    async notaPrivada(_id, texto) {
      salidas.push({ tipo: 'nota', texto })
    },
    async cambiarEstado(_id, estado) {
      salidas.push({ tipo: 'estado', texto: estado })
    },
  }
  return { mensajero, salidas }
}

let registro: RegistroEnMemoria
let salidas: Salida[]
let deps: Dependencias
let idMensaje: number
let ahora: Date

function preparar(avisos: Aviso[] = []) {
  registro = crearRegistroEnMemoria()
  const falso = crearMensajeroFalso()
  salidas = falso.salidas
  const conocimiento = crearConocimientoFalso(avisos)
  idMensaje = 0
  ahora = new Date('2026-12-09T15:00:00Z')
  deps = { conocimiento, registro, mensajero: falso.mensajero, motor: crearMotorBusqueda(conocimiento), ahora: () => ahora }
}

// Envía un mensaje del cliente y devuelve lo que contestó el bot.
async function cliente(texto: string, adjuntos = 0): Promise<Salida[]> {
  const antes = salidas.length
  await atenderMensaje({ id: ++idMensaje, conversacionId: 7, inboxId: 2, texto, adjuntos }, deps)
  return salidas.slice(antes)
}

const textos = (s: Salida[]) => s.filter((x) => x.tipo === 'texto').map((x) => x.texto)
const caso = () => registro.casos.at(-1)!

// Cada prueba empieza con el saludo ya dado: la primera respuesta del bot siempre es el saludo.
beforeEach(async () => {
  preparar()
  await cliente('hola')
})

describe('artículo con pasos', () => {
  it('envía todas las revisiones juntas y cierra si funciona', async () => {
    const primero = await cliente('la pantalla está en negro')
    expect(textos(primero)).toEqual([
      'Entiendo. Suele ser la energía.\n\nRevisa esto, por favor:\n\n1. Revisa que esté enchufada.\n2. Apágala y enciéndela.\n\nCuando termines, cuéntame cómo te fue. ¿Ya se ve la imagen?',
    ])
    expect(caso().estado).toBe('bot')
    expect(caso().pasoActual).toBe(2)

    const final = await cliente('sí, ya se ve')
    expect(textos(final)[0]).toContain('ya quedó')
    expect(final.at(-1)).toEqual({ tipo: 'estado', texto: 'resolved' })
    expect(caso().estado).toBe('resuelto_bot')
    expect(caso().cerradoEn).not.toBeNull()
    expect(registro.consultas).toHaveLength(1)
    expect(registro.consultas[0]).toMatchObject({ resultado: 'respondida', articuloId: 'a-negro', util: true, motor: 'busqueda' })
  })

  it('un caso que iba paso por paso recibe juntos los que faltan', async () => {
    await cliente('pantalla en negro')
    caso().pasoActual = 1
    const salida = await cliente('no, sigue igual')
    expect(textos(salida)[0]).toBe('Probemos otra cosa.\n\nApágala y enciéndela.\n\n¿Ya se ve la imagen?')
    expect(caso().estado).toBe('bot')
  })

  it('si ninguna revisión funciona, pasa al asesor de inmediato y pide los datos en el mismo mensaje', async () => {
    await cliente('pantalla en negro')
    const escalado = await cliente('no, ya revisé todo')
    expect(textos(escalado)).toHaveLength(1)
    expect(textos(escalado)[0]).toMatch(/^Ya le pasé tu caso a un asesor/)
    expect(textos(escalado)[0]).toContain('• El código de tu pantalla')
    expect(textos(escalado)[0]).toContain('• La ciudad donde está la pantalla')
    const nota = escalado.find((s) => s.tipo === 'nota')!.texto
    expect(nota).toContain('Los pasos del bot no resolvieron')
    expect(nota).toContain('EJ-001')
    expect(nota).toContain('• Revisa que esté enchufada → el bot se lo pidió')
    expect(nota).toContain('• "pantalla en negro"\n• "no, ya revisé todo"')
    expect(nota).toContain('Se le pidió: código de pantalla, ciudad.')
    expect(escalado.at(-1)).toEqual({ tipo: 'estado', texto: 'open' })
    expect(caso()).toMatchObject({ estado: 'escalado', motivo: 'no_funciono' })
    expect(registro.consultas[0]!.util).toBe(false)
  })

  it('si en vez de sí o no cuenta otro problema, sigue con ese artículo', async () => {
    await cliente('pantalla en negro')
    const salida = await cliente('ahora me sale licencia caducada')
    expect(textos(salida)[0]).toBe('La licencia venció. Eso lo revisa un asesor.')
    expect(caso().articuloId).toBe('a-licencia')
    expect(registro.consultas.map((c) => c.articuloId)).toEqual(['a-negro', 'a-licencia'])
  })

  it('si la respuesta no es sí ni no, la vuelve a pedir y luego escala', async () => {
    await cliente('pantalla en negro')
    expect(textos(await cliente('mmm'))[0]).toBe('No me quedó claro. ¿Ya se ve la imagen?')
    const segunda = await cliente('qué?')
    expect(textos(segunda)[0]).toContain('Ya le pasé tu caso a un asesor')
    expect(caso().estado).toBe('escalado')
  })

  // De la prueba por WhatsApp: "Si esta conectado" cerró el caso sin que el problema se resolviera.
  it('un "sí" que habla del paso y no del resultado no cierra el caso: repite la pregunta', async () => {
    await cliente('pantalla en negro')
    const salida = await cliente('Si esta enchufada')
    expect(textos(salida)).toEqual(['No me quedó claro. ¿Ya se ve la imagen?'])
    expect(caso().estado).toBe('bot')

    const final = await cliente('Si se ve')
    expect(textos(final)[0]).toContain('ya quedó')
    expect(caso().estado).toBe('resuelto_bot')
  })

  // En la búsqueda real "Si esta conectado" se parece (0.65) a otro artículo: no debe saltar a él.
  it('un mensaje que empieza con "sí" nunca se toma como otro problema', async () => {
    await cliente('pantalla en negro')
    const salida = await cliente('sí, pero me sale licencia caducada')
    expect(textos(salida)[0]).toContain('¿Ya se ve la imagen?')
    expect(caso().articuloId).toBe('a-negro')
  })

  it('un parecido débil con otro artículo no cambia de artículo', async () => {
    await cliente('pantalla en negro')
    const salida = await cliente('eso de nada sirve') // "nada" saca 0.81 con otro artículo
    expect(textos(salida)[0]).toContain('¿Ya se ve la imagen?')
    expect(caso().articuloId).toBe('a-negro')
  })

  it('un "ok" solo tampoco cierra el caso', async () => {
    await cliente('pantalla en negro')
    expect(textos(await cliente('ok gracias'))[0]).toContain('¿Ya se ve la imagen?')
    expect(caso().estado).toBe('bot')
  })
})

describe('pasar a un asesor', () => {
  it('ASESOR escala en cualquier momento, sin pedir datos', async () => {
    await cliente('pantalla en negro')
    const salida = await cliente('ASESOR')
    expect(textos(salida)).toHaveLength(1)
    expect(salida.find((s) => s.tipo === 'nota')!.texto).toContain('El cliente pidió hablar con un asesor')
    expect(caso()).toMatchObject({ estado: 'escalado', motivo: 'cliente_lo_pidio' })
    expect(registro.consultas.at(-1)).toMatchObject({ resultado: 'escalada', motor: 'palabra_clave' })
  })

  it('un artículo de nivel asesor da la respuesta corta, escala y pide los datos', async () => {
    const salida = await cliente('me sale licencia caducada')
    expect(textos(salida)).toEqual([
      'La licencia venció. Eso lo revisa un asesor.',
      expect.stringContaining('• El usuario con el que entras a la plataforma'),
    ])
    expect(registro.consultas[0]).toMatchObject({ resultado: 'escalada', articuloId: 'a-licencia' })
    expect(salida.at(-1)).toEqual({ tipo: 'estado', texto: 'open' })
    expect(caso()).toMatchObject({ estado: 'escalado', motivo: 'requiere_persona' })
  })

  it('no pide una foto si el cliente ya envió un archivo', async () => {
    const negro = { ...ARTICULOS[0]!, datosAPedir: ['ciudad', 'foto'] }
    deps.conocimiento.articulo = async () => negro
    await cliente('pantalla en negro', 1)
    const salida = await cliente('no')
    expect(textos(salida)[0]).toContain('• La ciudad')
    expect(textos(salida)[0]).not.toContain('foto')
    expect(salida.find((s) => s.tipo === 'nota')!.texto).toContain('• "pantalla en negro" (envió un archivo)')
  })

  it('un mensaje escrito mientras se pasaba al asesor no vuelve a empezar el caso', async () => {
    await cliente('ASESOR')
    expect(await cliente('por favor')).toEqual([])
    expect(registro.casos.map((c) => c.estado)).toEqual(['escalado'])
  })

  it('fuera de horario dice cuándo atienden', async () => {
    const config = await deps.conocimiento.configuracion()
    deps.conocimiento.configuracion = async () => ({
      ...config,
      horario: { zona: 'America/Guayaquil', dias: { mie: ['09:00', '17:00'] } },
    })
    ahora = new Date('2026-12-09T22:00:00Z') // miércoles, 17:00 en Ecuador
    expect(textos(await cliente('ASESOR'))[0]).toContain('de 9 de la mañana a 5 de la tarde')
  })

  // La conversación que mostró que el bot tardaba en pasar al asesor (2026-12-14).
  it('la nota lleva todo lo que el cliente ya dijo', async () => {
    preparar()
    await cliente('Tengo un problema con mi pantalla')
    await cliente('La pantalla se quedó en negro')
    await cliente('Ya revise los 3 y estan bien')
    const salida = await cliente('No')
    const nota = salida.find((s) => s.tipo === 'nota')!.texto
    expect(nota).toContain('• "Tengo un problema con mi pantalla"')
    expect(nota).toContain('• "Ya revise los 3 y estan bien"')
    expect(caso().estado).toBe('escalado')
  })

  it('sin artículo responde "no entendí" y al segundo intento escala', async () => {
    expect(textos(await cliente('cuánto cuesta una pantalla nueva'))[0]).toContain('no te entendí bien')
    expect(registro.consultas[0]).toMatchObject({ resultado: 'sin_respuesta' })
    const salida = await cliente('quiero comprar otra')
    expect(salida.find((s) => s.tipo === 'nota')!.texto).toContain('no encontró una solución')
    expect(caso()).toMatchObject({ estado: 'escalado', motivo: 'sin_articulo' })
    expect(registro.consultas[1]).toMatchObject({ resultado: 'escalada' })
  })

  it('si algo falla, avisa al cliente y escala', async () => {
    deps.conocimiento.buscar = async () => {
      throw new Error('sin conexión')
    }
    const errores: string[] = []
    deps.registrarError = (m) => errores.push(m)
    const salida = await cliente('pantalla en negro')
    expect(textos(salida)[0]).toContain('se me presentó un inconveniente')
    expect(salida.at(-1)).toEqual({ tipo: 'estado', texto: 'open' })
    expect(caso()).toMatchObject({ estado: 'escalado', motivo: 'error_bot' })
    expect(errores[0]).toContain('sin conexión')
  })
})

describe('con IA', () => {
  // IA simulada: cada prueba dice qué entiende de cada mensaje.
  let situaciones: Situacion[]
  function entiende(lecturas: Record<string, Partial<Lectura> | null>) {
    situaciones = []
    deps.interprete = {
      nombre: 'ia:prueba',
      async leer(situacion) {
        situaciones.push(situacion)
        const lectura = lecturas[situacion.mensajes.at(-1)!.texto]
        if (!lectura) return null
        return { intencion: 'no_claro', articuloIds: [], pasosHechos: [], molesto: false, acuse: '', ...lectura }
      },
    }
  }
  const NEGRO: Partial<Lectura> = { intencion: 'cuenta_problema', articuloIds: ['a-negro'], acuse: 'Entiendo, se quedó en negro.' }

  it('"ya revisé todo" pasa al asesor de una vez, sin repetir la pregunta', async () => {
    entiende({
      'Se quedó en negro': NEGRO,
      'Ya revise los 3 y estan bien': { intencion: 'sigue_igual', articuloIds: ['a-negro'], pasosHechos: [1, 2], acuse: 'Gracias por revisar todo.' },
    })
    expect(textos(await cliente('Se quedó en negro'))[0]).toMatch(/^Entiendo, se quedó en negro\. Suele ser la energía\./)
    const salida = await cliente('Ya revise los 3 y estan bien')
    expect(textos(salida)).toEqual([expect.stringMatching(/^Gracias por revisar todo\. Ya le pasé tu caso a un asesor/)])
    const nota = salida.find((s) => s.tipo === 'nota')!.texto
    expect(nota).toContain('• Apágala y enciéndela → el cliente dice que ya lo revisó')
    expect(caso()).toMatchObject({ estado: 'escalado', motivo: 'no_funciono' })
    expect(registro.consultas[0]).toMatchObject({ motor: 'ia:prueba', util: false })
    // Para entender la respuesta, la IA recibe lo último que dijo el bot y el artículo en curso.
    expect(situaciones[1]).toMatchObject({ codigoEnCurso: 'EJ-001', ultimoDelBot: expect.stringContaining('1. Revisa') })
  })

  it('si le faltó una revisión se la recuerda una sola vez', async () => {
    entiende({
      negro: NEGRO,
      'el enchufe está bien': { intencion: 'sigue_igual', pasosHechos: [1], acuse: 'Gracias por revisar el enchufe.' },
      'sigue igual': { intencion: 'sigue_igual', pasosHechos: [1] },
    })
    await cliente('negro')
    const salida = await cliente('el enchufe está bien')
    expect(textos(salida)[0]).toBe('Gracias por revisar el enchufe. Solo falta revisar esto:\n\nApágala y enciéndela.\n\n¿Ya se ve la imagen?')
    await cliente('sigue igual')
    expect(caso().estado).toBe('escalado')
  })

  it('no le pide lo que ya contó que hizo', async () => {
    entiende({ 'en negro y está enchufada': { ...NEGRO, pasosHechos: [1] }, 'en negro, ya probé todo': { ...NEGRO, pasosHechos: [1, 2] } })
    const salida = await cliente('en negro y está enchufada')
    expect(textos(salida)[0]).not.toContain('Revisa que esté enchufada')
    expect(textos(salida)[0]).toContain('Apágala y enciéndela.')

    preparar()
    entiende({ 'en negro, ya probé todo': { ...NEGRO, pasosHechos: [1, 2] } })
    const directo = await cliente('en negro, ya probé todo')
    expect(textos(directo)[0]).toBe('¡Hola! 👋 Gracias por escribir a soporte.')
    expect(caso()).toMatchObject({ estado: 'escalado', motivo: 'no_funciono' })
  })

  it('si todavía está revisando, espera sin contar un intento', async () => {
    entiende({ negro: NEGRO, 'ya voy': { intencion: 'revisando' } })
    await cliente('negro')
    for (let i = 0; i < 3; i++) expect(textos(await cliente('ya voy'))[0]).toMatch(/tómate tu tiempo|aquí te espero/)
    expect(caso().estado).toBe('bot')
  })

  // Conversación 29: "Ya se arregló" pasó a un asesor.
  it('"ya se arregló" cierra el caso aunque no haya un artículo', async () => {
    entiende({ 'Ya se arreglo': { intencion: 'resuelto' } })
    const salida = await cliente('Ya se arreglo')
    expect(textos(salida)[0]).toContain('ya quedó')
    expect(caso().estado).toBe('resuelto_bot')
  })

  it('si se arregló uno pero cuenta otro problema, sigue con el otro', async () => {
    entiende({ negro: NEGRO, 'ya se ve, ahora la licencia': { intencion: 'resuelto', articuloIds: ['a-licencia'] } })
    await cliente('negro')
    await cliente('ya se ve, ahora la licencia')
    expect(caso()).toMatchObject({ estado: 'escalado', articuloId: 'a-licencia', motivo: 'requiere_persona' })
  })

  it('un cliente molesto pasa al asesor sin más pruebas, y la nota lo dice', async () => {
    entiende({ 'llevo 3 días así!!': { ...NEGRO, molesto: true, acuse: 'Entiendo, llevas tres días así.' } })
    const salida = await cliente('llevo 3 días así!!')
    expect(textos(salida)).toEqual([expect.stringMatching(/^Entiendo, llevas tres días así\. Ya le pasé/)])
    const nota = salida.find((s) => s.tipo === 'nota')!.texto
    expect(nota).toContain('parece molesto')
    expect(nota).toContain('EJ-001')
  })

  it('una pregunta que el bot no sabe contestar pasa al asesor', async () => {
    entiende({ negro: NEGRO, '¿qué medidas?': { intencion: 'necesita_ayuda' } })
    await cliente('negro')
    await cliente('¿qué medidas?')
    expect(caso()).toMatchObject({ estado: 'escalado', motivo: 'requiere_persona' })
  })

  it('un problema sin artículo pasa al asesor de una vez', async () => {
    entiende({ 'la pantalla tiene rayas': { intencion: 'cuenta_problema', acuse: 'Entiendo, la pantalla tiene rayas.' } })
    const salida = await cliente('la pantalla tiene rayas')
    expect(textos(salida)).toHaveLength(1)
    expect(caso()).toMatchObject({ estado: 'escalado', motivo: 'sin_articulo' })
  })

  it('si puede ser más de un artículo, pregunta cuál', async () => {
    entiende({ 'no se ve': { intencion: 'cuenta_problema', articuloIds: ['a-negro', 'a-sin-contenido'] } })
    expect(textos(await cliente('no se ve'))[0]).toContain('1. La pantalla está en negro\n2. La pantalla no muestra contenido')
    expect(textos(await cliente('1'))[0]).toContain('1. Revisa que esté enchufada.')
    expect(situaciones).toHaveLength(1) // el número no necesita IA
  })

  it('si la IA falla, sigue con la búsqueda', async () => {
    entiende({})
    expect(textos(await cliente('la pantalla está en negro'))[0]).toContain('1. Revisa que esté enchufada.')
    await cliente('no')
    expect(caso()).toMatchObject({ estado: 'escalado', motivo: 'no_funciono' })
  })
})

describe('aclarar y menú', () => {
  it('si dos artículos se parecen, pregunta cuál es', async () => {
    const salida = await cliente('la pantalla no muestra nada')
    expect(textos(salida)[0]).toContain('1. La pantalla no muestra contenido\n2. La pantalla está en negro')
    expect(registro.consultas[0]).toMatchObject({ resultado: 'aclaracion' })
    const paso = await cliente('2')
    expect(textos(paso)[0]).toContain('Revisa que esté enchufada.')
    expect(registro.consultas[0]).toMatchObject({ articuloId: 'a-negro' })
  })

  it('MENÚ muestra las categorías y una categoría con varios artículos ofrece elegir', async () => {
    const menu = await cliente('menú')
    expect(textos(menu)[0]).toContain('1. La pantalla está en negro\n2. La licencia está caducada')
    const opciones = await cliente('1')
    expect(textos(opciones)[0]).toContain('1. La pantalla está en negro\n2. La pantalla no muestra contenido')
    const paso = await cliente('2')
    expect(textos(paso)[0]).toBe('Entiendo.\n\nPresiona Home y OK dos veces.\n\n¿Ya sale el contenido?')
  })
})

describe('casos y conversación', () => {
  it('un saludo solo recibe el saludo, sin registrar consulta', async () => {
    expect(textos(await cliente('Hola, buenas tardes'))[0]).toContain('Gracias por escribir a soporte')
    expect(registro.consultas).toHaveLength(0)
  })

  it('si el primer mensaje ya cuenta un problema conocido, saluda y ayuda de una vez', async () => {
    preparar()
    const salida = await cliente('la pantalla está en negro')
    expect(textos(salida)).toEqual([
      '¡Hola! 👋 Gracias por escribir a soporte.',
      expect.stringContaining('Revisa que esté enchufada.'),
    ])
    expect(registro.consultas).toHaveLength(1)
    expect(caso().articuloId).toBe('a-negro')
  })

  it('si el primer mensaje no cuenta un problema conocido, pregunta solo qué pasa', async () => {
    preparar()
    const saludo = await cliente('necesito ayuda por favor')
    expect(textos(saludo)).toEqual([expect.stringContaining('Cuéntame qué está pasando')])
    expect(registro.consultas[0]).toMatchObject({ resultado: 'sin_respuesta' })
    const paso = await cliente('la pantalla está en negro')
    expect(textos(paso)[0]).toContain('Revisa que esté enchufada.')
  })

  it('una foto como primer mensaje también recibe el saludo', async () => {
    preparar()
    expect(textos(await cliente('', 1))[0]).toContain('Gracias por escribir a soporte')
  })

  it('no procesa dos veces el mismo mensaje', async () => {
    await atenderMensaje({ id: 99, conversacionId: 7, inboxId: 2, texto: 'pantalla en negro', adjuntos: 0 }, deps)
    await atenderMensaje({ id: 99, conversacionId: 7, inboxId: 2, texto: 'pantalla en negro', adjuntos: 0 }, deps)
    expect(textos(salidas)).toHaveLength(2) // el saludo de antes y una sola respuesta
  })

  it('un agradecimiento después de resolver no abre un caso nuevo', async () => {
    await cliente('pantalla en negro')
    await cliente('sí')
    const salida = await cliente('gracias!')
    expect(salida).toEqual([{ tipo: 'estado', texto: 'resolved' }])
    expect(registro.casos).toHaveLength(1)
  })

  it('si la conversación vuelve al bot después de un asesor, cierra el caso escalado y abre otro', async () => {
    await cliente('ASESOR')
    ahora = new Date(ahora.getTime() + 10 * 60 * 1000)
    await cliente('pantalla en negro')
    expect(registro.casos.map((c) => c.estado)).toEqual(['resuelto_asesor', 'bot'])
  })

  it('un caso sin actividad por mucho tiempo se da por abandonado', async () => {
    await cliente('pantalla en negro')
    ahora = new Date(ahora.getTime() + 25 * 60 * 60 * 1000)
    expect(textos(await cliente('otra vez en negro'))[0]).toContain('Gracias por escribir a soporte')
    expect(registro.casos.map((c) => c.estado)).toEqual(['abandonado', 'bot'])
  })

  it('cuando un asesor resuelve la conversación, el caso queda resuelto por asesor', async () => {
    await cliente('ASESOR')
    await atenderCambioDeEstado(7, 'resolved', deps)
    expect(caso()).toMatchObject({ estado: 'resuelto_asesor' })
  })

  it('una foto sin texto recibe el mensaje de "solo texto"', async () => {
    expect(textos(await cliente('', 1))[0]).toContain('solo puedo revisar mensajes escritos')
  })
})

describe('avisos', () => {
  const aviso = (ambito: string, categoriaId: string | null = null): Aviso => ({ mensaje: `Aviso ${ambito}`, ambito, categoriaId })

  it('el bot informa el aviso antes de los pasos, una sola vez por caso', async () => {
    preparar([aviso('pantalla')])
    await cliente('hola')
    const salida = await cliente('pantalla en negro')
    expect(textos(salida)[0]).toBe('Aviso pantalla')
    expect(textos(salida)).toHaveLength(2)
  })

  it('avisoQueAplica: por categoría, por ámbito o general', () => {
    const negro = ARTICULOS[0]!
    expect(avisoQueAplica([aviso('plataforma')], negro)).toBeNull()
    expect(avisoQueAplica([aviso('general')], negro)?.ambito).toBe('general')
    expect(avisoQueAplica([aviso('plataforma', 'cat-negro')], negro)?.ambito).toBe('plataforma')
    expect(avisoQueAplica([aviso('pantalla', 'otra')], negro)).toBeNull()
    expect(avisoQueAplica([aviso('pantalla'), aviso('general')], null)?.ambito).toBe('general')
  })
})
