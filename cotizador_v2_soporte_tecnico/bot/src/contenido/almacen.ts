// Lectura y escritura de artículos en Supabase (esquema "soporte") para la carga de contenido.
// Supabase no ofrece transacciones desde aquí: cada artículo se guarda en varios pasos.
// Si uno falla a medias, se vuelve a correr la carga con --actualizar y queda completo.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { ArticuloActual, Cambios } from './comparar.ts'
import type { ArticuloDeArchivo, PasoDeArchivo } from './leer-articulo.ts'

export class ErrorDeAlmacen extends Error {}

interface Respuesta<T> {
  data: T | null
  error: { code?: string; message: string } | null
}

function datosDe<T>(respuesta: Respuesta<T>, accion: string): T {
  if (respuesta.error) {
    if (respuesta.error.code === 'PGRST106') {
      throw new ErrorDeAlmacen(
        'El esquema "soporte" no está expuesto en la API de Supabase. ' +
          'Agregarlo en Project Settings → Data API → Exposed schemas y guardar.',
      )
    }
    throw new ErrorDeAlmacen(`No se pudo ${accion}: ${respuesta.error.message}`)
  }
  return respuesta.data as T
}

function columnasDe(archivo: ArticuloDeArchivo, categoriaId: string) {
  return {
    categoria_id: categoriaId,
    titulo: archivo.titulo,
    problema: archivo.problema,
    cuando_aplica: archivo.cuandoAplica,
    respuesta_corta: archivo.respuestaCorta,
    nivel: archivo.nivel,
    datos_a_pedir: archivo.datosAPedir,
  }
}

function filasDePasos(articuloId: string, pasos: PasoDeArchivo[]) {
  return pasos.map((paso) => ({ articulo_id: articuloId, ...paso }))
}

// Identificador (slug) de cada categoría → su id.
export async function leerCategorias(supabase: SupabaseClient): Promise<Map<string, string>> {
  const filas = datosDe<{ id: string; slug: string }[]>(
    await supabase.schema('soporte').from('categorias').select('id, slug'),
    'leer las categorías',
  )
  return new Map(filas.map((fila) => [fila.slug, fila.id]))
}

// Los artículos que ya existen con esos códigos, con sus frases y pasos.
export async function leerArticulos(
  supabase: SupabaseClient,
  codigos: string[],
  categorias: Map<string, string>,
): Promise<Map<string, ArticuloActual>> {
  const soporte = supabase.schema('soporte')
  const articulos = datosDe<
    {
      id: string
      codigo: string
      estado: string
      categoria_id: string
      titulo: string
      problema: string
      cuando_aplica: string | null
      respuesta_corta: string | null
      nivel: string
      datos_a_pedir: string[]
    }[]
  >(
    await soporte
      .from('articulos')
      .select('id, codigo, estado, categoria_id, titulo, problema, cuando_aplica, respuesta_corta, nivel, datos_a_pedir')
      .in('codigo', codigos),
    'leer los artículos',
  )
  const ids = articulos.map((a) => a.id)
  const frases = datosDe<{ id: string; articulo_id: string; frase: string; origen: string }[]>(
    await soporte.from('articulo_frases').select('id, articulo_id, frase, origen').in('articulo_id', ids),
    'leer las frases',
  )
  const pasos = datosDe<(PasoDeArchivo & { articulo_id: string })[]>(
    await soporte
      .from('articulo_pasos')
      .select('articulo_id, orden, instruccion, verificacion')
      .in('articulo_id', ids)
      .order('orden'),
    'leer los pasos',
  )

  const slugDe = new Map([...categorias].map(([slug, id]) => [id, slug]))
  return new Map(
    articulos.map((a) => [
      a.codigo,
      {
        id: a.id,
        estado: a.estado,
        categoria: slugDe.get(a.categoria_id) ?? '',
        titulo: a.titulo,
        problema: a.problema,
        cuandoAplica: a.cuando_aplica,
        respuestaCorta: a.respuesta_corta,
        nivel: a.nivel,
        datosAPedir: a.datos_a_pedir,
        frases: frases
          .filter((f) => f.articulo_id === a.id)
          .map(({ id, frase, origen }) => ({ id, frase, origen })),
        pasos: pasos
          .filter((p) => p.articulo_id === a.id)
          .map(({ orden, instruccion, verificacion }) => ({ orden, instruccion, verificacion })),
      },
    ]),
  )
}

// Crea el artículo como borrador: el bot no lo usa hasta que se publique.
export async function crearArticulo(
  supabase: SupabaseClient,
  archivo: ArticuloDeArchivo,
  categoriaId: string,
): Promise<void> {
  const soporte = supabase.schema('soporte')
  const creado = datosDe<{ id: string }>(
    await soporte
      .from('articulos')
      .insert({ codigo: archivo.codigo, estado: 'borrador', ...columnasDe(archivo, categoriaId) })
      .select('id')
      .single(),
    `crear ${archivo.codigo}`,
  )
  datosDe(
    await soporte
      .from('articulo_frases')
      .insert(archivo.frases.map((frase) => ({ articulo_id: creado.id, frase }))),
    `guardar las frases de ${archivo.codigo}`,
  )
  if (archivo.pasos.length > 0) {
    datosDe(
      await soporte.from('articulo_pasos').insert(filasDePasos(creado.id, archivo.pasos)),
      `guardar los pasos de ${archivo.codigo}`,
    )
  }
}

// Deja el artículo como dice el archivo. No cambia su estado.
export async function actualizarArticulo(
  supabase: SupabaseClient,
  actual: ArticuloActual,
  archivo: ArticuloDeArchivo,
  categoriaId: string,
  cambios: Cambios,
): Promise<void> {
  const soporte = supabase.schema('soporte')
  const codigo = archivo.codigo
  if (cambios.campos.length > 0) {
    datosDe(
      await soporte.from('articulos').update(columnasDe(archivo, categoriaId)).eq('id', actual.id),
      `actualizar ${codigo}`,
    )
  }
  if (cambios.frasesSobrantes.length > 0) {
    datosDe(
      await soporte.from('articulo_frases').delete().in('id', cambios.frasesSobrantes.map((f) => f.id)),
      `quitar frases de ${codigo}`,
    )
  }
  if (cambios.frasesNuevas.length > 0) {
    datosDe(
      await soporte
        .from('articulo_frases')
        .insert(cambios.frasesNuevas.map((frase) => ({ articulo_id: actual.id, frase }))),
      `guardar las frases de ${codigo}`,
    )
  }
  if (cambios.pasosAGuardar.length > 0) {
    datosDe(
      await soporte
        .from('articulo_pasos')
        .upsert(filasDePasos(actual.id, cambios.pasosAGuardar), { onConflict: 'articulo_id,orden' }),
      `guardar los pasos de ${codigo}`,
    )
  }
  if (cambios.pasosSobrantes.length > 0) {
    datosDe(
      await soporte
        .from('articulo_pasos')
        .delete()
        .eq('articulo_id', actual.id)
        .in('orden', cambios.pasosSobrantes),
      `quitar pasos de ${codigo}`,
    )
  }
}

// Publica el artículo y anota quién lo revisó. Desde aquí el bot lo usa.
export async function publicarArticulo(
  supabase: SupabaseClient,
  articuloId: string,
  revisadoPor: string,
): Promise<void> {
  datosDe(
    await supabase
      .schema('soporte')
      .from('articulos')
      .update({ estado: 'publicado', revisado_por: revisadoPor, revisado_en: new Date().toISOString() })
      .eq('id', articuloId),
    'publicar el artículo',
  )
}
