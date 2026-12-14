// Tipos del dominio que usa la conversación. Sin dependencias de Chatwoot ni de Supabase.

export type EstadoCaso = 'bot' | 'escalado' | 'resuelto_bot' | 'resuelto_asesor' | 'abandonado'

export type Motivo = 'cliente_lo_pidio' | 'sin_articulo' | 'no_funciono' | 'requiere_persona' | 'error_bot'

export type Resultado = 'respondida' | 'aclaracion' | 'sin_respuesta' | 'escalada'

// Qué respuesta del cliente espera el bot.
export type Esperando = 'problema' | 'aclaracion' | 'menu' | 'verificacion'

// Un mensaje del cliente, guardado para la nota del asesor.
export interface MensajeGuardado {
  texto: string
  adjuntos?: number
}

// Lo que se guarda en casos.datos.
export interface DatosCaso {
  esperando?: Esperando
  // Todo lo que dijo el cliente (va en la nota para el asesor).
  mensajes?: MensajeGuardado[]
  // Lo último que escribió el bot: sin eso no se entiende un "sí" o un "no".
  ultimo_bot?: string
  // Pasos del artículo que el cliente dice que ya hizo o descartó.
  hechos?: number[]
  // El bot ya le recordó una vez los pasos que le faltaban.
  insistido?: boolean
  molesto?: boolean
  // El bot ya envió el saludo de este caso (siempre es su primera respuesta).
  saludado?: boolean
  // Artículos o categorías que se le ofrecieron con número.
  opciones?: string[]
  categorias?: string[]
  // Datos que se le pidieron al cliente al pasarlo al asesor (codigo_pantalla, ciudad…).
  // La respuesta ya no la recibe el bot: la ve el asesor en la conversación.
  pedir?: string[]
  // Consulta con la que se eligió el artículo (para marcar si le sirvió).
  consulta_id?: string
  aviso_enviado?: boolean
  ultima_actividad?: string
}

export interface Caso {
  id: string
  conversacionId: number
  inboxId: number
  estado: EstadoCaso
  categoriaId: string | null
  articuloId: string | null
  pasoActual: number | null
  intentosFallidos: number
  motivo: Motivo | null
  resumen: string | null
  datos: DatosCaso
  abiertoEn: string
  escaladoEn: string | null
  cerradoEn: string | null
}

export type Nivel = 'cliente' | 'asesor' | 'tecnico_en_sitio'

export interface Paso {
  orden: number
  instruccion: string
  verificacion: string | null
}

export interface Articulo {
  id: string
  codigo: string
  titulo: string
  categoriaId: string
  ambito: string
  respuestaCorta: string | null
  nivel: Nivel
  datosAPedir: string[]
  // Ordenados por "orden".
  pasos: Paso[]
}

// Un artículo publicado con lo necesario para reconocer el problema.
export interface ArticuloCompleto extends Articulo {
  problema: string
  cuandoAplica: string | null
}

export interface Candidato {
  articuloId: string
  codigo: string
  titulo: string
  puntaje: number
}

export interface Categoria {
  id: string
  textoMenu: string
}

export interface Aviso {
  mensaje: string
  ambito: string
  categoriaId: string | null
}

// Horario de los asesores: {"zona": "America/Guayaquil", "dias": {"lun": ["08:30", "17:30"]}}.
export interface Horario {
  zona: string
  dias: Partial<Record<string, [string, string]>>
}

export interface Configuracion {
  textos: Textos
  // Formas distintas de decir cada texto, para no repetir siempre la misma frase.
  variantes: Record<keyof Textos, string[]>
  preguntasDatos: Record<string, string>
  maxIntentosFallidos: number
  minutosParaAbandono: number
  horario: Horario | null
}

export interface Textos {
  mensaje_saludo: string
  frase_saludo: string
  mensaje_no_entendi: string
  mensaje_escalamiento: string
  mensaje_fuera_de_horario: string
  mensaje_resuelto: string
  mensaje_pedir_si_o_no: string
  mensaje_aclaracion: string
  mensaje_menu: string
  mensaje_antes_de_datos: string
  mensaje_solo_texto: string
  mensaje_error: string
  pregunta_resuelto: string
  frase_entendido: string
  frase_siguiente_paso: string
  frase_revisar: string
  frase_al_terminar: string
  frase_te_falta: string
  mensaje_espera: string
}

// Un mensaje del cliente, ya sin los detalles de Chatwoot.
export interface MensajeEntrante {
  id: number
  conversacionId: number
  inboxId: number
  texto: string
  // Cantidad de archivos adjuntos (fotos, audios…).
  adjuntos: number
}

export interface NuevaConsulta {
  casoId: string
  mensajeId: number
  texto: string
  candidatos: Candidato[]
  articuloId: string | null
  resultado: Resultado
  motor: string
  ms: number
}

// Lectura de la base de conocimiento (solo artículos publicados).
export interface Conocimiento {
  articulo(id: string): Promise<Articulo | null>
  articulosPublicados(): Promise<ArticuloCompleto[]>
  buscar(texto: string): Promise<Candidato[]>
  categoriasMenu(): Promise<Categoria[]>
  articulosDeCategoria(categoriaId: string): Promise<Candidato[]>
  avisosActivos(): Promise<Aviso[]>
  configuracion(): Promise<Configuracion>
}

// Lo que el bot guarda: casos, consultas y mensajes ya atendidos.
export interface Registro {
  // false si el mensaje ya se había procesado.
  marcarProcesado(mensajeId: number): Promise<boolean>
  casoAbierto(conversacionId: number): Promise<Caso | null>
  crearCaso(conversacionId: number, inboxId: number): Promise<Caso>
  guardarCaso(caso: Caso): Promise<void>
  registrarConsulta(consulta: NuevaConsulta): Promise<string>
  actualizarConsulta(id: string, cambios: { articuloId?: string; util?: boolean }): Promise<void>
}

// Lo que el bot necesita del canal (Chatwoot).
export interface Mensajero {
  enviarTexto(conversacionId: number, texto: string): Promise<void>
  notaPrivada(conversacionId: number, texto: string): Promise<void>
  cambiarEstado(conversacionId: number, estado: 'open' | 'resolved'): Promise<void>
}
