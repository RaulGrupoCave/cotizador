// Prueba de conexión a Supabase. Solo lee: no crea, cambia ni borra nada.
// Muestra nombres de tablas, columnas y cantidad de filas, y hace una búsqueda de prueba
// en la base de conocimiento. Nunca muestra datos de clientes.
//
//   pnpm probar:supabase

import { ErrorDeConfiguracion, leerConfigSupabase, type ConfigSupabase } from './config.ts'
import { crearClienteSupabase } from './supabase.ts'

interface Tabla {
  nombre: string
  columnas: string[]
}

// La API de Supabase publica la lista de tablas del esquema "public" en su raíz.
async function listarTablas(config: ConfigSupabase): Promise<Tabla[]> {
  const respuesta = await fetch(`${config.url}/rest/v1/`, {
    headers: {
      apikey: config.claveServidor,
      Authorization: `Bearer ${config.claveServidor}`,
    },
    signal: AbortSignal.timeout(15_000),
  })
  if (respuesta.status === 401 || respuesta.status === 403) {
    throw new Error(
      `Supabase rechazó la clave (HTTP ${respuesta.status}). Revisa SUPABASE_SERVICE_ROLE_KEY.`,
    )
  }
  if (!respuesta.ok) {
    throw new Error(`Supabase respondió HTTP ${respuesta.status} al pedir la lista de tablas.`)
  }
  const descripcion = (await respuesta.json()) as {
    definitions?: Record<string, { properties?: Record<string, unknown> }>
  }
  return Object.entries(descripcion.definitions ?? {})
    .map(([nombre, tabla]) => ({ nombre, columnas: Object.keys(tabla.properties ?? {}) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre))
}

async function principal(): Promise<void> {
  const config = leerConfigSupabase()
  const supabase = crearClienteSupabase(config)
  console.log(`Proyecto: ${new URL(config.url).host}\n`)

  console.log('1. Conexión y tablas del esquema "public"')
  const tablas = await listarTablas(config)
  if (tablas.length === 0) {
    console.log('   Conexión correcta. No hay tablas en "public".')
  }
  for (const tabla of tablas) {
    const { count, error } = await supabase
      .from(tabla.nombre)
      .select('*', { count: 'exact', head: true })
    const filas = error ? `no se pudo contar (${error.message})` : `${count ?? 0} filas`
    console.log(`   - ${tabla.nombre}: ${filas}`)
    console.log(`     columnas: ${tabla.columnas.join(', ')}`)
  }

  console.log('\n2. Esquema "soporte" (las tablas del bot)')
  // Se pide solo el id de una fila: así, si falla, Supabase explica por qué.
  const { error } = await supabase.schema('soporte').from('articulos').select('id').limit(1)
  if (error) {
    if (error.code === 'PGRST106') {
      console.log('   El esquema "soporte" no está expuesto en la API de Supabase.')
      console.log('   Agregarlo en Project Settings → Data API → Exposed schemas y guardar.')
      console.log('   (Si las migraciones aún no se aplicaron, primero: supabase db push.)')
    } else {
      console.log('   No se pudo leer soporte.articulos.')
    }
    const detalle = [error.code, error.message].filter(Boolean).join(' ')
    if (detalle) console.log(`   Detalle: ${detalle}`)
    console.log('\nResultado: la conexión funciona, pero el bot todavía no puede usar "soporte".')
    process.exitCode = 1
    return
  }
  console.log('   Listo: soporte.articulos existe y se puede leer.')

  console.log('\n3. Búsqueda de artículos')
  const consulta = 'no se actualisan los videos'
  const busqueda = await supabase
    .schema('soporte')
    .rpc('buscar_articulos', { p_texto: consulta, p_limite: 3 })
  if (busqueda.error) {
    console.log(`   Falló buscar_articulos: ${busqueda.error.message}`)
    process.exitCode = 1
    return
  }
  const encontrados = (busqueda.data ?? []) as { codigo: string; titulo: string; puntaje: number }[]
  console.log(`   Consulta de prueba: "${consulta}"`)
  if (encontrados.length === 0) {
    console.log('   Sin resultados. ¿Hay artículos en estado "publicado"?')
  }
  for (const articulo of encontrados) {
    console.log(`   - ${articulo.codigo} (${articulo.puntaje.toFixed(2)}): ${articulo.titulo}`)
  }

  console.log('\nResultado: la conexión a Supabase funciona.')
}

principal().catch((error: unknown) => {
  if (error instanceof ErrorDeConfiguracion) {
    console.error(`Configuración incompleta: ${error.message}`)
  } else if (error instanceof Error && (error.name === 'TimeoutError' || error.cause)) {
    console.error('No se pudo llegar a Supabase. Revisa SUPABASE_URL y la conexión a internet.')
    console.error(`Detalle: ${error.message}`)
  } else {
    console.error(`Falló la prueba: ${error instanceof Error ? error.message : String(error)}`)
  }
  process.exitCode = 1
})
