// Acciones para entregar el PDF: descargar, WhatsApp y correo.
//
// Ni WhatsApp (wa.me) ni el correo (mailto:) permiten adjuntar archivos desde una web.
// Por eso:
//  - En celular se usa el menú "Compartir" del sistema (Web Share API) con el PDF adjunto;
//    ahí la persona elige WhatsApp o su app de correo.
//  - En computadora (o si el celular no puede compartir archivos) se descarga el PDF y se abre
//    WhatsApp Web / el programa de correo con el mensaje listo, para adjuntar el archivo descargado.

export type ResultadoEnvio = 'compartido' | 'cancelado' | 'descargado-y-abierto'

export function descargarArchivo(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = nombre
  document.body.appendChild(enlace)
  enlace.click()
  enlace.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** Solo en dispositivos táctiles: en computadora el menú de compartir del sistema es poco conocido. */
function puedeCompartirArchivo(archivo: File): boolean {
  const esTactil = window.matchMedia('(pointer: coarse)').matches
  return esTactil && typeof navigator.canShare === 'function' && navigator.canShare({ files: [archivo] })
}

async function compartirArchivo(archivo: File, titulo: string, texto: string): Promise<ResultadoEnvio> {
  try {
    await navigator.share({ files: [archivo], title: titulo, text: texto })
    return 'compartido'
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelado'
    throw error
  }
}

interface DatosEnvio {
  blob: Blob
  nombreArchivo: string
  asunto: string
  mensaje: string
}

export async function enviarPorWhatsapp({ blob, nombreArchivo, asunto, mensaje }: DatosEnvio): Promise<ResultadoEnvio> {
  const archivo = new File([blob], nombreArchivo, { type: 'application/pdf' })
  if (puedeCompartirArchivo(archivo)) return compartirArchivo(archivo, asunto, mensaje)

  descargarArchivo(blob, nombreArchivo)
  window.open(`https://wa.me/?text=${encodeURIComponent(mensaje)}`, '_blank', 'noopener')
  return 'descargado-y-abierto'
}

export async function enviarPorCorreo({ blob, nombreArchivo, asunto, mensaje }: DatosEnvio): Promise<ResultadoEnvio> {
  const archivo = new File([blob], nombreArchivo, { type: 'application/pdf' })
  if (puedeCompartirArchivo(archivo)) return compartirArchivo(archivo, asunto, mensaje)

  descargarArchivo(blob, nombreArchivo)
  window.location.href = `mailto:?subject=${encodeURIComponent(asunto)}&body=${encodeURIComponent(mensaje)}`
  return 'descargado-y-abierto'
}
