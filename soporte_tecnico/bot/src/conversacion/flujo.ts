// Atiende cada mensaje del cliente: abre o recupera el caso, decide qué responder y lo guarda.
// No conoce Chatwoot ni Supabase: recibe todo por "Dependencias" (así se prueba con dobles).
//
// Recorrido (PLAN.md): aviso activo → buscar artículo (o preguntar entre varios) →
// pasos uno por uno con "¿funcionó?" → cerrar, o pedir datos y pasar a un asesor.

import type { Eleccion, Motor } from '../motor/motor.ts'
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

export async function atenderMensaje(mensaje: MensajeEntrante, deps: Dependencias): Promise<void> {
  if (!(await deps.registro.marcarProcesado(mensaje.id))) return // Chatwoot reenvió un mensaje ya atendido
  const ahora = deps.ahora?.() ?? new Date()
  let textos: Textos = TEXTOS_POR_DEFECTO
  let caso: Caso | null = null
  try {
    const config = await deps.conocimiento.configuracion()
    textos = config.textos
    caso = await casoParaMensaje(mensaje, config, deps, ahora)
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

// El caso abierto de la conversación, o uno nuevo. null = no hace falta abrir uno.
async function casoParaMensaje(mensaje: MensajeEntrante, config: Configuracion, deps: Dependencias, ahora: Date) {
  const { registro } = deps
  let caso = await registro.casoAbierto(mensaje.conversacionId)
  if (caso?.estado === 'escalado') {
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
  if (pideAsesor(texto)) {
    await registrarConsulta(t, { resultado: 'escalada', articuloId: t.caso.articuloId, motor: MOTOR_PALABRA_CLAVE })
    return escalar(t, 'cliente_lo_pidio')
  }
  if (!t.caso.datos.saludado) return saludar(t)
  if (pideMenu(texto)) return mostrarMenu(t)
  const esperando = t.caso.datos.esperando ?? 'problema'
  if (esperando === 'datos') return recibirDato(t)
  if (!texto.trim() && !t.caso.datos.primer_mensaje) return enviar(t, decir(t, 'mensaje_solo_texto'))
  if (esperando === 'verificacion') return verificar(t)
  if (esperando === 'aclaracion') return elegirOpcion(t)
  if (esperando === 'menu') return elegirCategoria(t)
  return buscarProblema(t)
}

// La primera respuesta de cada caso es siempre el saludo, que pregunta el problema, dónde está
// la pantalla y qué plataforma usan. Si el cliente ya contó su problema, se guarda para buscar
// con eso cuando responda. (Si lo primero que pide es un asesor, se le pasa sin saludo.)
async function saludar(t: Turno) {
  const { caso, mensaje } = t
  caso.datos.saludado = true
  if (mensaje.texto.trim() && !esSaludo(mensaje.texto) && !pideMenu(mensaje.texto)) {
    recordarProblema(caso, mensaje.texto)
    caso.datos.primer_mensaje = mensaje.texto.trim().slice(0, 300)
  }
  return enviar(t, decir(t, 'mensaje_saludo'))
}

// ── Buscar el artículo ──────────────────────────────────────────────────────────────

interface Busqueda {
  // El texto con el que se buscó.
  texto: string
  eleccion: Eleccion
  candidatos: Candidato[]
  ms: number
}

async function buscar(t: Turno, texto = t.mensaje.texto): Promise<Busqueda> {
  const inicio = performance.now()
  const { eleccion, candidatos } = await t.deps.motor.elegir(texto)
  return { texto, eleccion, candidatos, ms: Math.round(performance.now() - inicio) }
}

// Busca con lo que el cliente contó antes del saludo, si contó algo; si eso no coincide con
// ningún artículo (o no hubo), con el mensaje de ahora. Va primero lo de antes porque la
// respuesta al saludo ("está en la av. Amazonas") se parece por casualidad a un artículo.
async function buscarConPrimerMensaje(t: Turno): Promise<Busqueda | undefined> {
  const primero = t.caso.datos.primer_mensaje
  delete t.caso.datos.primer_mensaje
  if (!primero) return undefined
  if (t.mensaje.texto.trim()) recordarProblema(t.caso, t.mensaje.texto)
  const busqueda = await buscar(t, primero)
  if (busqueda.eleccion.tipo !== 'ninguno' || !t.mensaje.texto.trim()) return busqueda
  return buscar(t)
}

async function buscarProblema(t: Turno, busqueda?: Busqueda) {
  const { caso, mensaje, config } = t
  busqueda ??= await buscarConPrimerMensaje(t)
  if (!busqueda && esSaludo(mensaje.texto)) return enviar(t, decir(t, 'mensaje_saludo'))
  if (!busqueda) recordarProblema(caso, mensaje.texto)
  const { texto, eleccion, candidatos, ms } = busqueda ?? (await buscar(t))
  const comun = { texto, candidatos, motor: t.deps.motor.nombre, ms }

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

// Lo que el cliente contó del problema, para la nota del asesor.
function recordarProblema(caso: Caso, texto: string) {
  const limpio = texto.trim().replace(/\s+/g, ' ').slice(0, 300)
  const anterior = caso.datos.problema
  if (!anterior) caso.datos.problema = limpio
  else if (anterior.length < 600 && !anterior.includes(limpio)) caso.datos.problema = `${anterior} / ${limpio}`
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

async function iniciarArticulo(t: Turno, articulo: Articulo, consultaId: string | undefined) {
  const { caso } = t
  caso.articuloId = articulo.id
  caso.categoriaId = articulo.categoriaId
  caso.pasoActual = null
  caso.intentosFallidos = 0
  caso.datos.consulta_id = consultaId
  delete caso.datos.opciones
  delete caso.datos.categorias
  // Los datos se piden por artículo: si el caso cambia de artículo, se vuelven a pedir.
  delete caso.datos.pedir
  delete caso.datos.respuesta_datos
  await enviarAviso(t, articulo)

  const [primero] = articulo.pasos
  if (articulo.nivel !== 'cliente' || (!primero && !articulo.respuestaCorta)) {
    if (articulo.respuestaCorta) await enviar(t, articulo.respuestaCorta)
    return escalar(t, 'requiere_persona')
  }
  if (primero) return enviarPaso(t, articulo, primero, true)
  caso.datos.esperando = 'verificacion'
  return enviar(t, `${decir(t, 'frase_entendido')} ${articulo.respuestaCorta}\n\n${t.config.textos.pregunta_resuelto}`)
}

// Un paso se escribe como lo diría una persona: sin "Paso 2 de 3". El primero empieza
// reconociendo el problema; los siguientes, con una frase de "probemos otra cosa".
async function enviarPaso(t: Turno, articulo: Articulo, paso: Paso, esElPrimero: boolean) {
  const partes: string[] = []
  if (esElPrimero) {
    partes.push([decir(t, 'frase_entendido'), articulo.respuestaCorta].filter(Boolean).join(' '))
    partes.push(paso.instruccion)
  } else {
    partes.push(`${decir(t, 'frase_siguiente_paso')} ${paso.instruccion}`)
  }
  partes.push(paso.verificacion ?? t.config.textos.pregunta_resuelto)
  t.caso.pasoActual = paso.orden
  t.caso.datos.esperando = 'verificacion'
  return enviar(t, partes.join('\n\n'))
}

async function verificar(t: Turno) {
  const { caso, config } = t
  const articulo = await articuloDelCaso(t)
  const pregunta = articulo?.pasos.find((p) => p.orden === caso.pasoActual)?.verificacion ?? config.textos.pregunta_resuelto
  const respuesta = respuestaSiNo(t.mensaje.texto, pregunta)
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
  if (respuesta === null) {
    caso.intentosFallidos += 1
    if (caso.intentosFallidos >= config.maxIntentosFallidos) return escalar(t, 'no_funciono')
    // No quedó claro si se resolvió ("sí está conectado", "ok"): se repite la pregunta.
    return enviar(t, `${decir(t, 'mensaje_pedir_si_o_no')} ${pregunta}`)
  }
  caso.intentosFallidos = 0
  if (respuesta === 'si') return resolver(t)

  const actual = caso.pasoActual
  const siguiente = actual === null ? undefined : articulo?.pasos.find((p) => p.orden > actual)
  if (articulo && siguiente) return enviarPaso(t, articulo, siguiente, false)
  if (caso.datos.consulta_id) await t.deps.registro.actualizarConsulta(caso.datos.consulta_id, { util: false })
  return escalar(t, 'no_funciono')
}

async function resolver(t: Turno) {
  if (t.caso.datos.consulta_id) await t.deps.registro.actualizarConsulta(t.caso.datos.consulta_id, { util: true })
  cerrar(t.caso, 'resuelto_bot', t.ahora)
  await enviar(t, decir(t, 'mensaje_resuelto'))
  await t.deps.mensajero.cambiarEstado(t.mensaje.conversacionId, 'resolved')
}

// ── Pasar a un asesor ───────────────────────────────────────────────────────────────

// Antes de escalar se piden los datos del artículo (código de pantalla, ciudad…), todos en
// un solo mensaje y una sola vez. Si el cliente pidió un asesor, no se pide nada.
async function escalar(t: Turno, motivo: Motivo) {
  const { caso } = t
  const articulo = await articuloDelCaso(t)
  const pedirDatos = motivo === 'no_funciono' || motivo === 'requiere_persona'
  if (articulo && pedirDatos && !caso.datos.pedir && articulo.datosAPedir.length > 0) {
    caso.datos.esperando = 'datos'
    caso.datos.pedir = [...articulo.datosAPedir]
    caso.datos.motivo_pendiente = motivo
    const preguntas = articulo.datosAPedir.map((dato) => `• ${preguntaDeDato(t, dato)}`).join('\n')
    return enviar(t, `${decir(t, 'mensaje_antes_de_datos')}\n\n${preguntas}`)
  }
  return escalarAhora(t, articulo, motivo)
}

// La respuesta a los datos pedidos. Sea cual sea, la conversación pasa al asesor: mientras
// el bot espera, la conversación no aparece en "Abiertas" y ningún asesor la ve.
async function recibirDato(t: Turno) {
  const { caso, mensaje } = t
  const motivo = caso.datos.motivo_pendiente ?? 'requiere_persona'
  let respuesta = mensaje.texto.trim().replace(/\s+/g, ' ').slice(0, 500)
  if (respuesta && (await cuentaOtroProblema(t))) {
    // No dio los datos: contó otro problema. Va con lo que escribió, no como dato.
    recordarProblema(caso, respuesta)
    respuesta = ''
  }
  if (mensaje.adjuntos > 0) {
    const archivos = `envió ${mensaje.adjuntos === 1 ? 'un archivo' : `${mensaje.adjuntos} archivos`} en la conversación`
    respuesta = respuesta ? `${respuesta} (${archivos})` : archivos.charAt(0).toUpperCase() + archivos.slice(1)
  }
  if (respuesta) caso.datos.respuesta_datos = respuesta
  return escalarAhora(t, await articuloDelCaso(t), motivo)
}

// ¿El mensaje describe un problema que el bot conoce? Si la búsqueda falla, se toma como que no.
async function cuentaOtroProblema(t: Turno): Promise<boolean> {
  if (limpiar(t.mensaje.texto).split(' ').length < 3) return false
  try {
    return esOtroProblema(await buscar(t))
  } catch {
    return false
  }
}

function esOtroProblema({ eleccion, candidatos }: Busqueda): boolean {
  const mejor = Math.max(0, ...candidatos.map((c) => c.puntaje))
  return eleccion.tipo !== 'ninguno' && mejor >= PUNTAJE_OTRO_PROBLEMA
}

function preguntaDeDato(t: Turno, dato: string): string {
  return t.config.preguntasDatos[dato] ?? dato.replaceAll('_', ' ')
}

async function escalarAhora(t: Turno, articulo: Articulo | null, motivo: Motivo) {
  const { caso, config } = t
  caso.estado = 'escalado'
  caso.motivo = motivo
  caso.escaladoEn = t.ahora.toISOString()
  delete caso.datos.esperando
  delete caso.datos.motivo_pendiente
  caso.resumen = armarResumen(caso, articulo, motivo)

  const fuera = fueraDeHorario(config.horario, t.ahora)
  const aviso = decir(t, 'mensaje_escalamiento')
  await enviar(t, fuera ? `${aviso}\n\n${decir(t, 'mensaje_fuera_de_horario')}` : aviso)
  await t.deps.mensajero.notaPrivada(t.mensaje.conversacionId, caso.resumen)
  await t.deps.mensajero.cambiarEstado(t.mensaje.conversacionId, 'open')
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
  datos: { resultado: Resultado; motor: string; texto?: string; candidatos?: Candidato[]; articuloId?: string | null; ms?: number },
): Promise<string> {
  return t.deps.registro.registrarConsulta({
    casoId: t.caso.id,
    mensajeId: t.mensaje.id,
    texto: datos.texto ?? t.mensaje.texto,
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
  return t.deps.mensajero.enviarTexto(t.mensaje.conversacionId, texto)
}
