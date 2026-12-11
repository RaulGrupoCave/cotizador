// Carga de contenido: de los archivos de contenido/articulos/ a Supabase.
// El formato de los archivos está en contenido/plantilla-articulo.md.
//
//   pnpm contenido:revisar                 revisa el formato; no toca la base de datos
//   pnpm contenido:cargar                  crea los artículos nuevos como borrador
//   pnpm contenido:cargar --actualizar     además, guarda los cambios de los que ya existen
//   pnpm contenido:cargar --ensayo         muestra qué haría, sin guardar nada
//   pnpm contenido:publicar PAN-005 --revisado-por "Nombre"

import { readdirSync, readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { ErrorDeConfiguracion, leerConfigSupabase } from '../config.ts'
import { crearClienteSupabase } from '../supabase.ts'
import {
  actualizarArticulo,
  crearArticulo,
  ErrorDeAlmacen,
  leerArticulos,
  leerCategorias,
  publicarArticulo,
} from './almacen.ts'
import { compararArticulo, describirCambios, hayCambios } from './comparar.ts'
import { leerArticulo, type ArticuloDeArchivo } from './leer-articulo.ts'

const CARPETA = new URL('../../../contenido/articulos/', import.meta.url)

class ErrorDeUso extends Error {}

// Lee todos los archivos. Si alguno no cumple el formato, muestra los errores y devuelve null.
function leerArchivos(): ArticuloDeArchivo[] | null {
  const nombres = readdirSync(CARPETA)
    .filter((nombre) => nombre.endsWith('.md'))
    .sort()
  const articulos: ArticuloDeArchivo[] = []
  let conErrores = 0
  for (const nombre of nombres) {
    const lectura = leerArticulo(readFileSync(new URL(nombre, CARPETA), 'utf8'))
    const errores = lectura.ok ? [] : lectura.errores
    if (lectura.ok && `${lectura.articulo.codigo}.md` !== nombre) {
      errores.push(`El archivo debe llamarse ${lectura.articulo.codigo}.md, como su código.`)
    }
    if (lectura.ok && errores.length === 0) {
      articulos.push(lectura.articulo)
      continue
    }
    conErrores += 1
    console.log(`${nombre}: no cumple el formato`)
    for (const error of errores) console.log(`  - ${error}`)
  }
  if (nombres.length === 0) console.log('No hay archivos .md en contenido/articulos/.')
  if (conErrores > 0) {
    console.log(`\n${conErrores} de ${nombres.length} archivos con errores. Formato: contenido/plantilla-articulo.md`)
    return null
  }
  return articulos
}

function revisar(): void {
  const articulos = leerArchivos()
  if (!articulos) {
    process.exitCode = 1
    return
  }
  for (const a of articulos) {
    console.log(`${a.codigo}  ${a.nivel}, ${a.frases.length} frases, ${a.pasos.length} pasos  ${a.titulo}`)
  }
  console.log(`\n${articulos.length} artículos cumplen el formato.`)
}

async function cargar(opciones: { actualizar: boolean; ensayo: boolean }): Promise<void> {
  const articulos = leerArchivos()
  if (!articulos) {
    process.exitCode = 1
    return
  }
  const supabase = crearClienteSupabase(leerConfigSupabase())
  const categorias = await leerCategorias(supabase)
  const actuales = await leerArticulos(supabase, articulos.map((a) => a.codigo), categorias)
  if (opciones.ensayo) console.log('ENSAYO: no se guarda nada.\n')

  for (const archivo of articulos) {
    const categoriaId = categorias.get(archivo.categoria)
    if (!categoriaId) {
      console.log(`${archivo.codigo}  la categoría "${archivo.categoria}" no existe. No se guardó.`)
      console.log(`         Categorías que existen: ${[...categorias.keys()].sort().join(', ')}`)
      process.exitCode = 1
      continue
    }

    const actual = actuales.get(archivo.codigo)
    if (!actual) {
      if (!opciones.ensayo) await crearArticulo(supabase, archivo, categoriaId)
      console.log(`${archivo.codigo}  ${opciones.ensayo ? 'se crearía' : 'creado'} como borrador`)
      continue
    }

    const cambios = compararArticulo(archivo, actual)
    if (!hayCambios(cambios)) {
      console.log(`${archivo.codigo}  sin cambios (${actual.estado})`)
      continue
    }
    const guardar = opciones.actualizar && !opciones.ensayo
    if (guardar) await actualizarArticulo(supabase, actual, archivo, categoriaId, cambios)
    console.log(
      `${archivo.codigo}  ${guardar ? 'actualizado' : 'el archivo es distinto de lo guardado'} (${actual.estado})`,
    )
    for (const cambio of describirCambios(cambios)) console.log(`         - ${cambio}`)
    if (!opciones.actualizar) {
      console.log('         No se guardó. Para guardar los cambios: pnpm contenido:cargar --actualizar')
    }
  }
}

async function publicar(codigo: string | undefined, revisadoPor: string | undefined): Promise<void> {
  if (!codigo || !revisadoPor?.trim()) {
    throw new ErrorDeUso('Uso: pnpm contenido:publicar PAN-005 --revisado-por "Nombre de quien lo aprobó"')
  }
  const supabase = crearClienteSupabase(leerConfigSupabase())
  const categorias = await leerCategorias(supabase)
  const actual = (await leerArticulos(supabase, [codigo], categorias)).get(codigo)
  if (!actual) {
    throw new ErrorDeUso(`No existe el artículo ${codigo}. Primero: pnpm contenido:cargar`)
  }
  if (actual.frases.length === 0) {
    throw new ErrorDeUso(`${codigo} no tiene frases: quedó a medias. Primero: pnpm contenido:cargar --actualizar`)
  }
  await publicarArticulo(supabase, actual.id, revisadoPor.trim())
  console.log(`${codigo}  publicado (antes: ${actual.estado}). Revisado por: ${revisadoPor.trim()}`)
}

async function principal(): Promise<void> {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    options: {
      actualizar: { type: 'boolean', default: false },
      ensayo: { type: 'boolean', default: false },
      'revisado-por': { type: 'string' },
    },
  })
  const [comando, codigo] = positionals
  if (comando === 'revisar') revisar()
  else if (comando === 'cargar') await cargar({ actualizar: values.actualizar, ensayo: values.ensayo })
  else if (comando === 'publicar') await publicar(codigo, values['revisado-por'])
  else throw new ErrorDeUso('Comandos: revisar, cargar, publicar. Ver contenido/plantilla-articulo.md')
}

principal().catch((error: unknown) => {
  if (error instanceof ErrorDeConfiguracion) {
    console.error(`Configuración incompleta: ${error.message}`)
  } else if (error instanceof ErrorDeUso || error instanceof ErrorDeAlmacen) {
    console.error(error.message)
  } else {
    console.error(`Falló: ${error instanceof Error ? error.message : String(error)}`)
  }
  process.exitCode = 1
})
