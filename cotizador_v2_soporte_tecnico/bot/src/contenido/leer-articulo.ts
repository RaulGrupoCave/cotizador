// Lee un artículo escrito con el formato de contenido/plantilla-articulo.md.
// Funciones puras: reciben el texto del archivo y devuelven el artículo o la lista de errores.

export const NIVELES = ['cliente', 'asesor', 'tecnico_en_sitio'] as const
export type Nivel = (typeof NIVELES)[number]

// Lo que el bot sabe pedir antes de pasar a un asesor.
export const DATOS_A_PEDIR = ['codigo_pantalla', 'foto', 'ciudad', 'usuario_plataforma'] as const

export interface PasoDeArchivo {
  orden: number
  instruccion: string
  verificacion: string | null
}

export interface ArticuloDeArchivo {
  codigo: string
  titulo: string
  categoria: string
  nivel: Nivel
  datosAPedir: string[]
  problema: string
  cuandoAplica: string | null
  respuestaCorta: string | null
  frases: string[]
  pasos: PasoDeArchivo[]
}

export type Lectura =
  | { ok: true; articulo: ArticuloDeArchivo }
  | { ok: false; errores: string[] }

// Minúsculas y sin tildes, igual que soporte.normalizar() en la base de datos.
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}

const SECCIONES = ['problema', 'cuando aplica', 'respuesta corta', 'frases', 'pasos'] as const
type Seccion = (typeof SECCIONES)[number]

function esSeccion(nombre: string): nombre is Seccion {
  return (SECCIONES as readonly string[]).includes(nombre)
}

// Une las líneas de cada párrafo con un espacio; los párrafos quedan separados por un salto.
function textoDe(lineas: string[]): string | null {
  const parrafos = lineas
    .join('\n')
    .split(/\n\s*\n/)
    .map((parrafo) => parrafo.split('\n').map((l) => l.trim()).filter(Boolean).join(' '))
    .filter(Boolean)
  return parrafos.length > 0 ? parrafos.join('\n') : null
}

function leerFrases(lineas: string[], errores: string[]): string[] {
  const frases: string[] = []
  const vistas = new Set<string>()
  for (const linea of lineas) {
    if (linea.trim() === '') continue
    const item = /^\s*[-*]\s+(.+)$/.exec(linea)
    if (!item) {
      errores.push(`En "Frases", esta línea no empieza con guion: "${linea.trim()}"`)
      continue
    }
    const frase = item[1]!.trim()
    const clave = normalizar(frase)
    if (clave.split(/\s+/).length < 2) {
      errores.push(`La frase "${frase}" es una sola palabra. Deben ser frases completas.`)
    } else if (vistas.has(clave)) {
      errores.push(`La frase "${frase}" está repetida.`)
    } else {
      vistas.add(clave)
      frases.push(frase)
    }
  }
  return frases
}

function leerPasos(lineas: string[], errores: string[]): PasoDeArchivo[] {
  const pasos: PasoDeArchivo[] = []
  for (const linea of lineas) {
    const texto = linea.trim()
    if (texto === '') continue
    const inicio = /^\d+[.)]\s+(.+)$/.exec(texto)
    if (inicio) {
      pasos.push({ orden: pasos.length + 1, instruccion: inicio[1]!.trim(), verificacion: null })
      continue
    }
    const paso = pasos.at(-1)
    if (!paso) {
      errores.push(`En "Pasos", hay texto antes del primer paso numerado: "${texto}"`)
      continue
    }
    const pregunta = /^pregunta\s*:\s*(.*)$/i.exec(texto)
    if (pregunta) {
      if (paso.verificacion !== null) {
        errores.push(`El paso ${paso.orden} tiene más de una "Pregunta:".`)
      } else if (pregunta[1]!.trim() === '') {
        errores.push(`El paso ${paso.orden} tiene la "Pregunta:" vacía.`)
      } else {
        paso.verificacion = pregunta[1]!.trim()
      }
    } else if (paso.verificacion !== null) {
      paso.verificacion += ` ${texto}`
    } else {
      paso.instruccion += ` ${texto}`
    }
  }
  return pasos
}

export function leerArticulo(contenido: string): Lectura {
  const errores: string[] = []
  const lineas = contenido
    .replace(/^﻿/, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .split(/\r?\n/)

  // Reparte las líneas: lo que va antes del primer "## " es el encabezado.
  const encabezado: string[] = []
  const secciones = new Map<Seccion, string[]>()
  let actual: string[] = encabezado
  for (const linea of lineas) {
    const titulo = /^##\s+(.+?)\s*$/.exec(linea)
    if (!titulo) {
      actual.push(linea)
      continue
    }
    const nombre = normalizar(titulo[1]!)
    actual = []
    if (!esSeccion(nombre)) {
      errores.push(`No se reconoce la parte "## ${titulo[1]}".`)
    } else if (secciones.has(nombre)) {
      errores.push(`La parte "## ${titulo[1]}" está repetida.`)
    } else {
      secciones.set(nombre, actual)
    }
  }

  // Título: "# PAN-002 — La pantalla está en negro"
  let codigo = ''
  let titulo = ''
  const lineaTitulo = encabezado.find((l) => /^#\s/.test(l))
  const partes = lineaTitulo ? /^#\s+([A-Z]+-[0-9]+)\s*[—–:-]\s*(.+?)\s*$/.exec(lineaTitulo) : null
  if (partes) {
    codigo = partes[1]!
    titulo = partes[2]!
  } else {
    errores.push('Falta la primera línea con el código y el título: "# PAN-002 — Título".')
  }

  // Datos del encabezado: "- Categoría: pantalla-en-negro"
  const datos = new Map<string, string>()
  for (const linea of encabezado) {
    const dato = /^\s*[-*]\s+([^:]+):\s*(.*)$/.exec(linea)
    if (dato) datos.set(normalizar(dato[1]!), dato[2]!.trim())
  }
  for (const clave of datos.keys()) {
    if (!['categoria', 'nivel', 'datos a pedir'].includes(clave)) {
      errores.push(`No se reconoce el dato "${clave}" del encabezado.`)
    }
  }

  const categoria = datos.get('categoria') ?? ''
  if (categoria === '') {
    errores.push('Falta la categoría: "- Categoría: identificador-de-la-categoria".')
  } else if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(categoria)) {
    errores.push(`La categoría "${categoria}" debe ser un identificador como "pantalla-en-negro".`)
  }

  const nivelEscrito = normalizar(datos.get('nivel') ?? 'cliente').replace(/\s+/g, '_')
  const nivel = NIVELES.find((n) => n === nivelEscrito)
  if (!nivel) {
    errores.push(`El nivel "${datos.get('nivel')}" no existe. Opciones: ${NIVELES.join(', ')}.`)
  }

  const datosAPedir = (datos.get('datos a pedir') ?? '')
    .split(',')
    .map((d) => normalizar(d).replace(/\s+/g, '_'))
    .filter(Boolean)
  for (const dato of datosAPedir) {
    if (!(DATOS_A_PEDIR as readonly string[]).includes(dato)) {
      errores.push(`No se reconoce "${dato}" en "Datos a pedir". Opciones: ${DATOS_A_PEDIR.join(', ')}.`)
    }
  }

  const problema = textoDe(secciones.get('problema') ?? [])
  if (!problema) errores.push('Falta la parte "## Problema".')

  const respuestaCorta = textoDe(secciones.get('respuesta corta') ?? [])

  const frases = leerFrases(secciones.get('frases') ?? [], errores)
  if (frases.length === 0) errores.push('Falta la parte "## Frases", con al menos una frase.')

  const pasos = leerPasos(secciones.get('pasos') ?? [], errores)
  if (nivel === 'cliente' && pasos.length === 0 && !respuestaCorta) {
    errores.push('Un artículo de nivel "cliente" necesita pasos o una respuesta corta.')
  }
  if (nivel && nivel !== 'cliente' && pasos.length > 0) {
    errores.push(`Un artículo de nivel "${nivel}" no lleva pasos: el bot pide los datos y pasa a un asesor.`)
  }

  if (errores.length > 0 || !nivel || !problema) return { ok: false, errores }
  return {
    ok: true,
    articulo: {
      codigo,
      titulo,
      categoria,
      nivel,
      datosAPedir,
      problema,
      cuandoAplica: textoDe(secciones.get('cuando aplica') ?? []),
      respuestaCorta,
      frases,
      pasos,
    },
  }
}
