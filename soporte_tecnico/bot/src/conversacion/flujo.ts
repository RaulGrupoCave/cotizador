// Atiende cada mensaje del cliente: abre o recupera el caso, decide qué responder y lo guarda.
// No conoce Chatwoot ni Supabase: recibe todo por "Dependencias" (así se prueba con dobles).
//
// Recorrido (PLAN.md): aviso activo → reconocer el artículo (o preguntar entre varios) →
// enviar todas las revisiones juntas → cerrar, o pasar a un asesor y pedir los datos.
// Con IA, cada mensaje lo lee el intérprete y "seguirLectura" decide; sin ella, o si falla,
// se sigue con la búsqueda y las reglas de interpretar.ts.

import type { Eleccion, Interprete, Lectura, Motor } from '../motor/motor.ts'
import { TEXTOS_POR_DEFECTO } from './configuracion.ts'
import { fueraDeHorario } from './horario.ts'
import {
  empiezaConfirmando,
  esCortesia,
  esSaludo,
  limpiar,
  numeroElegido,
  pideAsesor,
  pideMenu,
  respuestaSiNo,
} from './interpretar.ts'
import { armarResumen } from './resumen.ts'
import type {
  Articulo,
  Aviso,
  Candidato,
  Caso,
  Configuracion,
  Conocimiento,
  EstadoCaso,
  MensajeEntrante,
  Mensajero,
  Motivo,
  Paso,
  Registro,
  Resultado,
  Textos,
} from './tipos.ts'

export interface Dependencias {
  conocimiento: Conocimiento
  registro: Registro
  mensajero: Mensajero
  motor: Motor
  interprete?: Interprete
  ahora?: () => Date
  registrarError?: (mensaje: string) => void
}

// Todo lo que hace falta para atender un mensaje.
interface Turno {
  caso: Caso
  mensaje: MensajeEntrante
  config: Configuracion
  deps: Dependencias
  ahora: Date
}

const MOTOR_PALABRA_CLAVE = 'palabra_clave'

// Puntaje mínimo para creer que el cliente, en vez de responder lo que se le preguntó, está
// contando otro problema. Es más exigente que el del motor porque una respuesta corta se parece
// por casualidad a un artículo: "la pantalla está en la av. Amazonas" saca 0.75 con "La pantalla
// está en negro", y "mañana lo reviso" saca 0.61 por una sola palabra. Se ajusta en la Fase 4.
const PUNTAJE_OTRO_PROBLEMA = 0.85

// Tiempo después de pasar al asesor en el que un mensaje todavía puede ser de los que el
// cliente escribió seguidos, cuando la conversación seguía en "pending".
const MS_RECIEN_ESCALADO = 30_000

// Cuánto de lo que dijo el cliente se guarda para la nota del asesor.
const MAX_MENSAJES = 20
const MAX_LETRAS_MENSAJE = 300

export async function atenderMensaje(mensaje: MensajeEntrante, deps: Dependencias): Promise<void> {
  if (!(await deps.registro.marcarProcesado(mensaje.id))) return // Chatwoot reenvió un mensaje ya atendido
  const ahora = deps.ahora?.() ?? new Date()
  let textos: Textos = TEXTOS_POR_DEFECTO
  let caso: Caso | null = null
  try {
    const config = await deps.conocimiento.configuracion()
    textos = config.textos
    const encontrado = await casoParaMensaje(mensaje, config, deps, ahora)
    if (encontrado === 'con_asesor') return
    caso = encontrado
    if (!caso) {
      // Solo agradeció o se despidió después de cerrar el caso: no hace falta responder.
      await deps.mensajero.cambiarEstado(mensaje.conversacionId, 'resolved')
      return
    }
    await atender({ caso, mensaje, config, deps, ahora })
    caso.datos.ultima_actividad = ahora.toISOString()
    await deps.registro.guardarCaso(caso)
  } catch (error) {
    deps.registrarError?.(`Conversación ${mensaje.conversacionId}: ${error instanceof Error ? error.message : 'error desconocido'}`)
    await escalarPorError(mensaje.conversacionId, caso, textos, deps, ahora)
  }
}

// Un caso cerrado por un asesor en Chatwoot se cierra también aquí.
export async function atenderCambioDeEstado(conversacionId: number, estado: string, deps: Dependencias): Promise<void> {
  if (estado !== 'resolved') return
  const caso = await deps.registro.casoAbierto(conversacionId)
  if (!caso) return
  cerrar(caso, 'resuelto_asesor', deps.ahora?.() ?? new Date())
  await deps.registro.guardarCaso(caso)
}

function cerrar(caso: Caso, estado: EstadoCaso, ahora: Date) {
  caso.estado = estado
  caso.cerradoEn = ahora.toISOString()
  delete caso.datos.esperando
}

// El caso abierto de la conversación, o uno nuevo. null = no hace falta abrir uno;
// 'con_asesor' = la conversación acaba de pasar a un asesor y el bot ya no escribe.
async function casoParaMensaje(mensaje: MensajeEntrante, config: Configuracion, deps: Dependencias, ahora: Date) {
  const { registro } = deps
  let caso = await registro.casoAbierto(mensaje.conversacionId)
  if (caso?.estado === 'escalado') {
    // El cliente escribió varios mensajes seguidos y este llegó mientras se pasaba al asesor,
    // que ya lo ve en la conversación: el bot no vuelve a empezar.
    const desdeQueEscalo = ahora.getTime() - Date.parse(caso.escaladoEn ?? caso.abiertoEn)
    if (desdeQueEscalo < MS_RECIEN_ESCALADO) return 'con_asesor'
    // La conversación volvió a "pending": el asesor terminó y se la devolvió al bot.
    cerrar(caso, 'resuelto_asesor', ahora)
    await registro.guardarCaso(caso)
    caso = null
  } else if (caso && abandonado(caso, config, ahora)) {
    cerrar(caso, 'abandonado', ahora)
    await registro.guardarCaso(caso)
    caso = null
  }
  if (caso) return caso
  if (esCortesia(mensaje.texto)) return null
  return registro.crearCaso(mensaje.conversacionId, mensaje.inboxId)
}

function abandonado(caso: Caso, config: Configuracion, ahora: Date): boolean {
  const ultima = Date.parse(caso.datos.ultima_actividad ?? caso.abiertoEn)
  return ahora.getTime() - ultima > config.minutosParaAbandono * 60_000
}

async function atender(t: Turno) {
  const { texto } = t.mensaje
  recordarMensaje(t)
  if (pideAsesor(texto)) {
    await registrarConsulta(t, { resultado: 'escalada', articuloId: t.caso.articuloId, motor: MOTOR_PALABRA_CLAVE })
    return escalar(t, 'cliente_lo_pidio')
  }
  if (!seEntiendeSinIA(t)) {
    const inicio = performance.now()
    const lectura = await interpretar(t)
    if (lectura) return seguirLectura(t, lectura, Math.round(performance.now() - inicio))
  }
  if (!t.caso.datos.saludado) return saludar(t)
  if (pideMenu(texto)) return mostrarMenu(t)
  const esperando = t.caso.datos.esperando ?? 'problema'
  if (!texto.trim()) return enviar(t, decir(t, 'mensaje_solo_texto'))
  if (esperando === 'verificacion') return verificar(t)
  if (esperando === 'aclaracion') return elegirOpcion(t)
  if (esperando === 'menu') return elegirCategoria(t)
  return buscarProblema(t)
}

// La primera respuesta de cada caso es siempre el saludo. Si el cliente ya contó un problema
// conocido, se saluda y se le ayuda de una vez; si no, el saludo pregunta solo qué pasa.
// (Si lo primero que pide es un asesor, se le pasa sin saludo.)
async function saludar(t: Turno) {
  const { caso, mensaje } = t
  caso.datos.saludado = true
  if (mensaje.texto.trim() && !esSaludo(mensaje.texto) && !pideMenu(mensaje.texto)) {
    const busqueda = await buscar(t)
    if (busqueda.eleccion.tipo !== 'ninguno') {
      await enviar(t, decir(t, 'frase_saludo'))
      return buscarProblema(t, busqueda)
    }
    const { candidatos, ms } = busqueda
    await registrarConsulta(t, { candidatos, ms, motor: t.deps.motor.nombre, resultado: 'sin_respuesta' })
  }
  return enviar(t, decir(t, 'mensaje_saludo'))
}

// Guarda todo lo que dice el cliente, para que el asesor no se lo vuelva a preguntar.
// Si se pasa del máximo se conserva el primero (el problema) y los últimos.
function recordarMensaje({ caso, mensaje }: Turno) {
  const texto = mensaje.texto.trim().replace(/\s+/g, ' ').slice(0, MAX_LETRAS_MENSAJE)
  if (!texto && mensaje.adjuntos === 0) return
  const mensajes = (caso.datos.mensajes ??= [])
  mensajes.push({ texto, ...(mensaje.adjuntos > 0 ? { adjuntos: mensaje.adjuntos } : {}) })
  if (mensajes.length > MAX_MENSAJES) mensajes.splice(1, 1)
}

// ── Seguir lo que entendió la IA ────────────────────────────────────────────────────

// El menú, un número de una lista, un archivo sin texto o un saludo no necesitan IA.
function seEntiendeSinIA(t: Turno): boolean {
  const { texto } = t.mensaje
  const { esperando, opciones, categorias } = t.caso.datos
  if (!texto.trim() || pideMenu(texto)) return true
  if (!esperando && esSaludo(texto)) return true
  if (esperando === 'aclaracion') return numeroElegido(texto, opciones?.length ?? 0) !== null
  if (esperando === 'menu') return numeroElegido(texto, categorias?.length ?? 0) !== null
  return false
}

async function interpretar(t: Turno): Promise<Lectura | null> {
  const { interprete, conocimiento } = t.deps
  if (!interprete) return null
  const articulos = await conocimiento.articulosPublicados()
  const { mensajes = [], ultimo_bot } = t.caso.datos
  const enCurso = articulos.find((a) => a.id === t.caso.articuloId)
  return interprete.leer({ mensajes, ultimoDelBot: ultimo_bot, codigoEnCurso: enCurso?.codigo }, articulos)
}

// La IA dice qué quiso decir el cliente; aquí se decide qué hacer.
async function seguirLectura(t: Turno, lectura: Lectura, ms: number) {
  const { caso } = t
  const { intencion, acuse } = lectura
  const motor = t.deps.interprete!.nombre
  if (intencion === 'pide_asesor') {
    await registrarConsulta(t, { resultado: 'escalada', articuloId: caso.articuloId, motor, ms })
    return escalar(t, 'cliente_lo_pidio')
  }

  const enCurso = caso.datos.esperando === 'verificacion' ? await articuloDelCaso(t) : null
  const [elegido] = lectura.articuloIds
  const otroArticulo = elegido !== undefined && elegido !== enCurso?.id
  // "Ya se ve, pero ahora me sale otra cosa": se arregló uno y empezó otro. No se cierra.
  const pasoAOtro = enCurso !== null && otroArticulo && (intencion === 'cuenta_problema' || intencion === 'resuelto')
  if (intencion === 'resuelto' && !pasoAOtro) return resolver(t)
  if (lectura.molesto) {
    // Está molesto o tiene urgencia: no se le hace probar nada más.
    if (otroArticulo) ponerArticulo(t, await articuloPublicado(t, elegido), lectura.pasosHechos)
    else recordarHechos(caso, lectura.pasosHechos)
    caso.datos.molesto = true
    await registrarConsulta(t, { resultado: 'escalada', articuloId: caso.articuloId, motor, ms })
    return escalar(t, 'requiere_persona', acuse)
  }
  if (enCurso && !pasoAOtro) {
    return seguirRevisiones(t, enCurso, otroArticulo ? { ...lectura, pasosHechos: [] } : lectura)
  }
  return empezarConLectura(t, lectura, { motor, ms })
}

function recordarHechos(caso: Caso, pasos: number[]) {
  caso.datos.hechos = [...new Set([...(caso.datos.hechos ?? []), ...pasos])].sort((a, b) => a - b)
}

// El cliente responde a las revisiones que se le enviaron.
async function seguirRevisiones(t: Turno, articulo: Articulo, { intencion, pasosHechos, acuse }: Lectura) {
  const { caso } = t
  recordarHechos(caso, pasosHechos)
  if (intencion === 'revisando') {
    caso.intentosFallidos = 0
    return enviar(t, decir(t, 'mensaje_espera'))
  }
  if (intencion === 'necesita_ayuda') return escalar(t, 'requiere_persona', acuse)
  if (intencion === 'saludo' || intencion === 'no_claro') return repetirPregunta(t, articulo)
  // Probó y sigue igual. Si dijo qué revisó y le faltó algo, se le recuerda una sola vez.
  const faltan = articulo.pasos.filter((p) => !caso.datos.hechos!.includes(p.orden))
  if (pasosHechos.length > 0 && faltan.length > 0 && !caso.datos.insistido) {
    caso.datos.insistido = true
    caso.intentosFallidos = 0
    return enviarRevisiones(t, articulo, faltan, [acuse, decir(t, 'frase_te_falta')].filter(Boolean).join(' '))
  }
  return noFunciono(t, acuse)
}

// Todavía no hay artículo, o el cliente contó otro problema.
async function empezarConLectura(t: Turno, lectura: Lectura, comun: { motor: string; ms: number }) {
  const { caso, config } = t
  const { intencion, articuloIds, pasosHechos, acuse } = lectura
  const eraElPrimero = !caso.datos.saludado
  caso.datos.saludado = true

  if (articuloIds.length === 0 && ['saludo', 'no_claro', 'revisando'].includes(intencion)) {
    if (eraElPrimero || intencion === 'saludo') return enviar(t, decir(t, 'mensaje_saludo'))
    caso.intentosFallidos += 1
    const escalarYa = caso.intentosFallidos >= config.maxIntentosFallidos
    await registrarConsulta(t, { ...comun, resultado: escalarYa ? 'escalada' : 'sin_respuesta' })
    return escalarYa ? escalar(t, 'sin_articulo') : enviar(t, decir(t, 'mensaje_no_entendi'))
  }

  if (eraElPrimero) await enviar(t, decir(t, 'frase_saludo'))
  if (articuloIds.length === 0) {
    // Contó algo concreto que ningún artículo resuelve: no se le pide que lo repita.
    await registrarConsulta(t, { ...comun, resultado: 'escalada' })
    await enviarAviso(t, null)
    return escalar(t, 'sin_articulo', acuse)
  }
  if (articuloIds.length > 1) {
    const opciones = (await t.deps.conocimiento.articulosPublicados())
      .filter((a) => articuloIds.includes(a.id))
      .map((a) => ({ articuloId: a.id, codigo: a.codigo, titulo: a.titulo, puntaje: 1 }))
    caso.datos.consulta_id = await registrarConsulta(t, { ...comun, candidatos: opciones, resultado: 'aclaracion' })
    return ofrecerOpciones(t, opciones)
  }
  const articulo = await articuloPublicado(t, articuloIds[0]!)
  const consultaId = await registrarConsulta(t, {
    ...comun,
    articuloId: articulo.id,
    resultado: articulo.nivel === 'cliente' ? 'respondida' : 'escalada',
  })
  return iniciarArticulo(t, articulo, consultaId, { hechos: pasosHechos, acuse })
}

// ── Buscar el artículo ──────────────────────────────────────────────────────────────

interface Busqueda {
  eleccion: Eleccion
  candidatos: Candidato[]
  ms: number
}

async function buscar(t: Turno): Promise<Busqueda> {
  const inicio = performance.now()
  const { eleccion, candidatos } = await t.deps.motor.elegir(t.mensaje.texto)
  return { eleccion, candidatos, ms: Math.round(performance.now() - inicio) }
}

async function buscarProblema(t: Turno, busqueda?: Busqueda) {
  const { caso, mensaje, config } = t
  if (!busqueda && esSaludo(mensaje.texto)) return enviar(t, decir(t, 'mensaje_saludo'))
  const { eleccion, candidatos, ms } = busqueda ?? (await buscar(t))
  const comun = { candidatos, motor: t.deps.motor.nombre, ms }

  if (eleccion.tipo === 'ninguno') {
    caso.intentosFallidos += 1
    const escalarYa = caso.intentosFallidos >= config.maxIntentosFallidos
    await registrarConsulta(t, { ...comun, resultado: escalarYa ? 'escalada' : 'sin_respuesta' })
    await enviarAviso(t, null)
    if (escalarYa) return escalar(t, 'sin_articulo')
    return enviar(t, decir(t, 'mensaje_no_entendi'))
  }
  if (eleccion.tipo === 'aclarar') {
    caso.datos.consulta_id = await registrarConsulta(t, { ...comun, resultado: 'aclaracion' })
    return ofrecerOpciones(t, eleccion.opciones)
  }
  const articulo = await articuloPublicado(t, eleccion.articuloId)
  const consultaId = await registrarConsulta(t, {
    ...comun,
    articuloId: articulo.id,
    resultado: articulo.nivel === 'cliente' ? 'respondida' : 'escalada',
  })
  return iniciarArticulo(t, articulo, consultaId)
}

async function ofrecerOpciones(t: Turno, opciones: Candidato[]) {
  t.caso.datos.esperando = 'aclaracion'
  t.caso.datos.opciones = opciones.map((o) => o.articuloId)
  const lista = opciones.map((o, i) => `${i + 1}. ${o.titulo}`).join('\n')
  return enviar(t, `${decir(t, 'mensaje_aclaracion')}\n\n${lista}`)
}

async function elegirOpcion(t: Turno) {
  const opciones = t.caso.datos.opciones ?? []
  const numero = numeroElegido(t.mensaje.texto, opciones.length)
  if (numero === null) return buscarProblema(t) // lo contó con otras palabras
  const articulo = await articuloPublicado(t, opciones[numero - 1]!)
  const consultaId = t.caso.datos.consulta_id
  if (consultaId) await t.deps.registro.actualizarConsulta(consultaId, { articuloId: articulo.id })
  return iniciarArticulo(t, articulo, consultaId)
}

async function mostrarMenu(t: Turno) {
  const categorias = await t.deps.conocimiento.categoriasMenu()
  if (categorias.length === 0) return escalar(t, 'sin_articulo')
  t.caso.datos.esperando = 'menu'
  t.caso.datos.categorias = categorias.map((c) => c.id)
  const lista = categorias.map((c, i) => `${i + 1}. ${c.textoMenu}`).join('\n')
  return enviar(t, `${decir(t, 'mensaje_menu')}\n\n${lista}`)
}

async function elegirCategoria(t: Turno) {
  const categorias = t.caso.datos.categorias ?? []
  const numero = numeroElegido(t.mensaje.texto, categorias.length)
  if (numero === null) return buscarProblema(t)
  const articulos = await t.deps.conocimiento.articulosDeCategoria(categorias[numero - 1]!)
  const comun = { candidatos: articulos, motor: 'menu', ms: 0 }
  if (articulos.length === 0) {
    await registrarConsulta(t, { ...comun, resultado: 'escalada' })
    return escalar(t, 'sin_articulo')
  }
  if (articulos.length > 1) {
    t.caso.datos.consulta_id = await registrarConsulta(t, { ...comun, resultado: 'aclaracion' })
    return ofrecerOpciones(t, articulos)
  }
  const articulo = await articuloPublicado(t, articulos[0]!.articuloId)
  const consultaId = await registrarConsulta(t, {
    ...comun,
    articuloId: articulo.id,
    resultado: articulo.nivel === 'cliente' ? 'respondida' : 'escalada',
  })
  return iniciarArticulo(t, articulo, consultaId)
}

// ── Seguir el artículo ──────────────────────────────────────────────────────────────

interface YaDicho {
  // Pasos que el cliente ya había hecho antes de que el bot se los pidiera.
  hechos?: number[]
  acuse?: string
}

async function iniciarArticulo(
  t: Turno,
  articulo: Articulo,
  consultaId: string | undefined,
  { hechos = [], acuse = '' }: YaDicho = {},
) {
  const { caso } = t
  ponerArticulo(t, articulo, hechos)
  caso.datos.consulta_id = consultaId
  await enviarAviso(t, articulo)

  if (articulo.nivel !== 'cliente' || (articulo.pasos.length === 0 && !articulo.respuestaCorta)) {
    if (articulo.respuestaCorta) await enviar(t, articulo.respuestaCorta)
    return escalar(t, 'requiere_persona')
  }
  const pendientes = articulo.pasos.filter((p) => !hechos.includes(p.orden))
  // Ya había probado todo antes de escribir: no se le pide que lo repita.
  if (articulo.pasos.length > 0 && pendientes.length === 0) return noFunciono(t, acuse)
  const inicio = [acuse || decir(t, 'frase_entendido'), articulo.respuestaCorta].filter(Boolean).join(' ')
  if (pendientes.length > 0) return enviarRevisiones(t, articulo, pendientes, inicio)
  caso.datos.esperando = 'verificacion'
  return enviar(t, `${inicio}\n\n${t.config.textos.pregunta_resuelto}`)
}

function ponerArticulo({ caso }: Turno, articulo: Articulo, hechos: number[]) {
  caso.articuloId = articulo.id
  caso.categoriaId = articulo.categoriaId
  caso.pasoActual = null
  caso.intentosFallidos = 0
  caso.datos.hechos = hechos
  delete caso.datos.insistido
  delete caso.datos.consulta_id
  delete caso.datos.opciones
  delete caso.datos.categorias
}

// Todas las revisiones van en un solo mensaje: el cliente las hace juntas y responde una vez.
// La pregunta es siempre la del primer paso del artículo, que habla del problema completo.
async function enviarRevisiones(t: Turno, articulo: Articulo, pasos: Paso[], inicio: string) {
  const pregunta = preguntaDelCaso(t, articulo)
  t.caso.pasoActual = pasos.at(-1)!.orden
  t.caso.datos.esperando = 'verificacion'
  if (pasos.length === 1) return enviar(t, [inicio, pasos[0]!.instruccion, pregunta].join('\n\n'))
  const lista = pasos.map((p, i) => `${i + 1}. ${p.instruccion}`).join('\n')
  const titulo = t.caso.datos.insistido ? [] : [decir(t, 'frase_revisar')]
  return enviar(t, [inicio, ...titulo, lista, `${decir(t, 'frase_al_terminar')} ${pregunta}`].join('\n\n'))
}

function preguntaDelCaso(t: Turno, articulo: Articulo | null): string {
  return articulo?.pasos[0]?.verificacion ?? t.config.textos.pregunta_resuelto
}

// No quedó claro si se resolvió ("sí está conectado", "ok"): se repite la pregunta una vez.
async function repetirPregunta(t: Turno, articulo: Articulo | null) {
  t.caso.intentosFallidos += 1
  if (t.caso.intentosFallidos >= t.config.maxIntentosFallidos) return escalar(t, 'no_funciono')
  return enviar(t, `${decir(t, 'mensaje_pedir_si_o_no')} ${preguntaDelCaso(t, articulo)}`)
}

async function noFunciono(t: Turno, acuse = '') {
  const consultaId = t.caso.datos.consulta_id
  if (consultaId) await t.deps.registro.actualizarConsulta(consultaId, { util: false })
  return escalar(t, 'no_funciono', acuse)
}

// Sin IA: solo se distingue un "sí", un "no" y otro problema conocido.
async function verificar(t: Turno) {
  const { caso } = t
  const articulo = await articuloDelCaso(t)
  const respuesta = respuestaSiNo(t.mensaje.texto, preguntaDelCaso(t, articulo))
  if (respuesta === null && !empiezaConfirmando(t.mensaje.texto) && limpiar(t.mensaje.texto).split(' ').length >= 3) {
    // ¿Está contando otro problema? Si coincide con otro artículo, se sigue con ese.
    // Un mensaje que empieza con "sí" o "ya" responde a la pregunta: ahí no se busca.
    const busqueda = await buscar(t)
    const { eleccion } = busqueda
    const mismo = eleccion.tipo === 'articulo' && eleccion.articuloId === caso.articuloId
    if (esOtroProblema(busqueda) && !mismo) {
      caso.intentosFallidos = 0
      return buscarProblema(t, busqueda)
    }
  }
  if (respuesta === null) return repetirPregunta(t, articulo)
  caso.intentosFallidos = 0
  if (respuesta === 'si') return resolver(t)

  // Casos que empezaron cuando los pasos iban de uno en uno: se envían los que faltan.
  const actual = caso.pasoActual
  const siguientes = actual === null ? [] : (articulo?.pasos.filter((p) => p.orden > actual) ?? [])
  if (articulo && siguientes.length > 0) return enviarRevisiones(t, articulo, siguientes, decir(t, 'frase_siguiente_paso'))
  return noFunciono(t)
}

async function resolver(t: Turno) {
  if (t.caso.datos.consulta_id) await t.deps.registro.actualizarConsulta(t.caso.datos.consulta_id, { util: true })
  cerrar(t.caso, 'resuelto_bot', t.ahora)
  await enviar(t, decir(t, 'mensaje_resuelto'))
  await t.deps.mensajero.cambiarEstado(t.mensaje.conversacionId, 'resolved')
}

// ── Pasar a un asesor ───────────────────────────────────────────────────────────────

// La conversación pasa al asesor de inmediato y, en el mismo mensaje, se piden los datos del
// artículo (código de pantalla, ciudad…): el cliente los manda mientras espera y el asesor los
// ve llegar. El bot ya no escribe después. Si el cliente pidió un asesor, no se pide nada.
async function escalar(t: Turno, motivo: Motivo, acuse = '') {
  const { caso, config } = t
  const articulo = await articuloDelCaso(t)
  const pedirDatos = motivo === 'no_funciono' || motivo === 'requiere_persona'
  const yaEnvioArchivo = caso.datos.mensajes?.some((m) => m.adjuntos) ?? false
  const datos = pedirDatos ? (articulo?.datosAPedir ?? []).filter((d) => d !== 'foto' || !yaEnvioArchivo) : []

  caso.estado = 'escalado'
  caso.motivo = motivo
  caso.escaladoEn = t.ahora.toISOString()
  delete caso.datos.esperando
  if (datos.length > 0) caso.datos.pedir = datos
  caso.resumen = armarResumen(caso, articulo, motivo)

  const partes = [[acuse, decir(t, 'mensaje_escalamiento')].filter(Boolean).join(' ')]
  if (fueraDeHorario(config.horario, t.ahora)) partes.push(decir(t, 'mensaje_fuera_de_horario'))
  if (datos.length > 0) {
    partes.push(decir(t, 'mensaje_antes_de_datos'), datos.map((dato) => `• ${preguntaDeDato(t, dato)}`).join('\n'))
  }
  await enviar(t, partes.join('\n\n'))
  await t.deps.mensajero.notaPrivada(t.mensaje.conversacionId, caso.resumen)
  await t.deps.mensajero.cambiarEstado(t.mensaje.conversacionId, 'open')
}

function esOtroProblema({ eleccion, candidatos }: Busqueda): boolean {
  const mejor = Math.max(0, ...candidatos.map((c) => c.puntaje))
  return eleccion.tipo !== 'ninguno' && mejor >= PUNTAJE_OTRO_PROBLEMA
}

function preguntaDeDato(t: Turno, dato: string): string {
  return t.config.preguntasDatos[dato] ?? dato.replaceAll('_', ' ')
}

// Si algo falla, el cliente no se queda sin respuesta: pasa a un asesor.
async function escalarPorError(conversacionId: number, caso: Caso | null, textos: Textos, deps: Dependencias, ahora: Date) {
  const intentar = async (accion: () => Promise<void>) => {
    try {
      await accion()
    } catch (error) {
      deps.registrarError?.(`Conversación ${conversacionId}: al pasar a un asesor: ${error instanceof Error ? error.message : 'error'}`)
    }
  }
  await intentar(() => deps.mensajero.enviarTexto(conversacionId, textos.mensaje_error))
  await intentar(() => deps.mensajero.notaPrivada(conversacionId, '🤖 El bot tuvo un error y pasó la conversación a un asesor. Revisar los registros del servidor.'))
  await intentar(() => deps.mensajero.cambiarEstado(conversacionId, 'open'))
  if (caso && (caso.estado === 'bot' || caso.estado === 'escalado')) {
    caso.estado = 'escalado'
    caso.motivo = 'error_bot'
    caso.escaladoEn = ahora.toISOString()
    delete caso.datos.esperando
    caso.resumen = armarResumen(caso, null, 'error_bot')
    await intentar(() => deps.registro.guardarCaso(caso))
  }
}

// ── Avisos, artículos y registro ────────────────────────────────────────────────────

// Aviso activo que aplica al artículo; sin artículo, solo los generales.
export function avisoQueAplica(avisos: Aviso[], articulo: Articulo | null): Aviso | null {
  const aplica = (aviso: Aviso) => {
    if (!articulo) return aviso.categoriaId === null && aviso.ambito === 'general'
    if (aviso.categoriaId !== null) return aviso.categoriaId === articulo.categoriaId
    return aviso.ambito === 'general' || articulo.ambito === 'general' || aviso.ambito === articulo.ambito
  }
  return avisos.find(aplica) ?? null
}

async function enviarAviso(t: Turno, articulo: Articulo | null) {
  if (t.caso.datos.aviso_enviado) return
  const aviso = avisoQueAplica(await t.deps.conocimiento.avisosActivos(), articulo)
  if (!aviso) return
  t.caso.datos.aviso_enviado = true
  await enviar(t, aviso.mensaje)
}

async function articuloPublicado(t: Turno, id: string): Promise<Articulo> {
  const articulo = await t.deps.conocimiento.articulo(id)
  if (!articulo) throw new Error(`el artículo ${id} no está publicado`)
  return articulo
}

async function articuloDelCaso(t: Turno): Promise<Articulo | null> {
  return t.caso.articuloId ? t.deps.conocimiento.articulo(t.caso.articuloId) : null
}

async function registrarConsulta(
  t: Turno,
  datos: { resultado: Resultado; motor: string; candidatos?: Candidato[]; articuloId?: string | null; ms?: number },
): Promise<string> {
  return t.deps.registro.registrarConsulta({
    casoId: t.caso.id,
    mensajeId: t.mensaje.id,
    texto: t.mensaje.texto,
    candidatos: datos.candidatos ?? [],
    articuloId: datos.articuloId ?? null,
    resultado: datos.resultado,
    motor: datos.motor,
    ms: datos.ms ?? 0,
  })
}

// El texto de sistema, en una de sus formas. Se elige con el id del mensaje: así cambia de un
// mensaje a otro sin depender del azar (las pruebas saben qué esperar).
function decir(t: Turno, clave: keyof Textos): string {
  const formas = t.config.variantes[clave]
  return formas[Math.abs(t.mensaje.id) % formas.length] ?? t.config.textos[clave]
}

function enviar(t: Turno, texto: string) {
  t.caso.datos.ultimo_bot = texto.slice(0, 1500)
  return t.deps.mensajero.enviarTexto(t.mensaje.conversacionId, texto)
}
