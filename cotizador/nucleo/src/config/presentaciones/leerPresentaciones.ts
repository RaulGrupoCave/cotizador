import { compactar } from '../../domain/buscar'

// Presentaciones comerciales (links de Canva) que el bot manda cuando un asesor escribe su título o un alias.
// Los datos están en ./presentaciones.json, copia fiel de la hoja PRESENTACIONES del Excel comercial
// (el usuario corrige títulos, ciudades y demás a mano: el código no los cambia) más la lista `alias` de cada una.

/** Una fila del JSON, tal como viene del Excel. */
export interface PresentacionJson {
  id: number
  titulo: string
  categoria: string | null
  ciudad: string | null
  tipoMedio: string | null
  descripcion: string | null
  link: string
  estado: string | null
  destacado: string | null
  palabrasClave: string | null
  alias?: string[]
}

/** Presentación activa, lista para buscarla y enviarla. */
export interface Presentacion {
  id: number
  titulo: string
  categoria: string
  ciudad: string
  tipoMedio: string
  descripcion: string
  /** Sin espacios al inicio ni al final (en el Excel algunos los traen). */
  link: string
  destacada: boolean
  palabrasClave: string
  alias: string[]
}

const texto = (valor: unknown) => (typeof valor === 'string' ? valor.trim() : '')

/** Las formas exactas de pedirla: el título y sus alias, sin mayúsculas, tildes ni signos. */
export function clavesDe(p: Pick<Presentacion, 'titulo' | 'alias'>): string[] {
  return [p.titulo, ...p.alias].map(compactar).filter(Boolean)
}

/**
 * Lee y revisa las presentaciones. Devuelve solo las de estado "Activo".
 * Lanza un error claro (con el id) si algo está mal, para que el bot no arranque con datos rotos.
 */
export function leerPresentaciones(datos: unknown, archivo = 'presentaciones.json'): Presentacion[] {
  if (!Array.isArray(datos)) throw new Error(`${archivo}: debe ser una lista de presentaciones`)
  const ids = new Set<number>()
  const claves = new Map<string, number>()
  const activas: Presentacion[] = []
  datos.forEach((fila: Partial<PresentacionJson>, i) => {
    const donde = `${archivo}, presentación ${typeof fila?.id === 'number' ? `id ${fila.id}` : `n.° ${i + 1}`}`
    if (!fila || typeof fila !== 'object') throw new Error(`${donde}: no es una presentación`)
    if (!Number.isInteger(fila.id)) throw new Error(`${donde}: falta el id`)
    if (ids.has(fila.id!)) throw new Error(`${donde}: el id está repetido`)
    ids.add(fila.id!)
    if (compactar(texto(fila.estado)) !== 'activo') return

    const titulo = texto(fila.titulo)
    const link = texto(fila.link)
    if (!titulo) throw new Error(`${donde}: falta el título`)
    if (!/^https:\/\/\S+$/.test(link)) throw new Error(`${donde}: el link no es válido (debe empezar con https:// y no tener espacios)`)
    if (fila.alias !== undefined && (!Array.isArray(fila.alias) || fila.alias.some((a) => typeof a !== 'string'))) {
      throw new Error(`${donde}: "alias" debe ser una lista de textos`)
    }
    const p: Presentacion = {
      id: fila.id!,
      titulo,
      categoria: texto(fila.categoria),
      ciudad: texto(fila.ciudad),
      tipoMedio: texto(fila.tipoMedio),
      descripcion: texto(fila.descripcion),
      link,
      destacada: compactar(texto(fila.destacado)) === 'si',
      palabrasClave: texto(fila.palabrasClave),
      alias: (fila.alias ?? []).map((a) => a.trim()).filter(Boolean),
    }
    for (const clave of clavesDe(p)) {
      const otra = claves.get(clave)
      if (otra !== undefined && otra !== p.id) throw new Error(`${donde}: "${clave}" ya es el título o un alias de la presentación id ${otra}`)
      claves.set(clave, p.id)
    }
    activas.push(p)
  })
  if (activas.length === 0) throw new Error(`${archivo}: no tiene presentaciones activas`)
  return activas
}
