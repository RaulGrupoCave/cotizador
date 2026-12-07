import { useEffect, useState } from 'react'
import { formatearDolares } from '../../domain/dinero'
import type { CotizacionLista } from '../../domain/tipos'
import { descargarArchivo, enviarPorCorreo, enviarPorWhatsapp, type ResultadoEnvio } from '../pdf/compartir'
import { HojaCotizacion } from './HojaCotizacion'

interface Props {
  cotizacion: CotizacionLista
  onEditar: () => void
  onNueva: () => void
}

interface PdfListo {
  blob: Blob
  nombre: string
}

type Aviso = { tipo: 'ok' | 'error'; texto: string }

function textoMensaje(c: CotizacionLista): string {
  return [
    `Hola, le envío la cotización ${c.numero} de ${c.empresa.nombreComercial}.`,
    `Cliente: ${c.cliente.nombre.trim()}`,
    `Total: ${formatearDolares(c.totales.totalCentavos)} (IVA incluido)`,
  ].join('\n')
}

/** Después de "Generar cotización": solo la previsualización y las acciones para entregarla. */
export function VistaCotizacionGenerada({ cotizacion, onEditar, onNueva }: Props) {
  const [pdf, setPdf] = useState<PdfListo | null>(null)
  const [errorPdf, setErrorPdf] = useState(false)
  const [aviso, setAviso] = useState<Aviso | null>(null)

  // El PDF se prepara apenas se muestra la vista, así los botones responden al instante
  // (los celulares exigen que "Compartir" se llame justo después del toque).
  useEffect(() => {
    let activo = true
    import('../pdf/generarPdf')
      .then(async ({ generarPdfCotizacion, nombreArchivoPdf }) => {
        const blob = await generarPdfCotizacion(cotizacion)
        if (activo) setPdf({ blob, nombre: nombreArchivoPdf(cotizacion) })
      })
      .catch(() => {
        if (activo) setErrorPdf(true)
      })
    return () => {
      activo = false
    }
  }, [cotizacion])

  const datosEnvio = pdf && {
    blob: pdf.blob,
    nombreArchivo: pdf.nombre,
    asunto: `Cotización ${cotizacion.numero} - ${cotizacion.empresa.nombreComercial}`,
    mensaje: textoMensaje(cotizacion),
  }

  async function ejecutar(accion: () => Promise<ResultadoEnvio>, destino: string) {
    setAviso(null)
    try {
      const resultado = await accion()
      if (resultado === 'descargado-y-abierto') {
        setAviso({ tipo: 'ok', texto: `Se descargó el PDF. Adjúntalo en ${destino}.` })
      }
    } catch {
      setAviso({ tipo: 'error', texto: 'No se pudo compartir. Prueba con "Descargar PDF".' })
    }
  }

  function descargar() {
    if (!pdf) return
    descargarArchivo(pdf.blob, pdf.nombre)
    setAviso({ tipo: 'ok', texto: `PDF descargado: ${pdf.nombre}` })
  }

  const preparando = !pdf && !errorPdf

  return (
    <section className="card cotizacion-generada" aria-labelledby="titulo-generada">
      <div className="cotizacion-generada__encabezado">
        <span className="cotizacion-generada__check" aria-hidden="true">
          ✓
        </span>
        <div>
          <h2 id="titulo-generada" className="card__titulo">
            Cotización generada
          </h2>
          <span className="cotizacion-generada__numero">N.º {cotizacion.numero}</span>
        </div>
      </div>

      <HojaCotizacion
        empresa={cotizacion.empresa}
        cliente={cotizacion.cliente}
        lineas={cotizacion.lineas}
        totales={cotizacion.totales}
        ivaPorcentaje={cotizacion.ivaPorcentaje}
        fecha={cotizacion.fecha}
        numero={cotizacion.numero}
      />

      {errorPdf && (
        <p className="mensaje mensaje--error" role="alert">
          No se pudo crear el PDF. Vuelve a intentarlo con "Editar cotización".
        </p>
      )}
      {aviso && (
        <p className={`mensaje mensaje--${aviso.tipo === 'ok' ? 'ok' : 'error'}`} role="status">
          {aviso.texto}
        </p>
      )}

      <div className="acciones">
        <button
          type="button"
          className="boton-accion boton-accion--whatsapp"
          disabled={!datosEnvio}
          onClick={() => datosEnvio && ejecutar(() => enviarPorWhatsapp(datosEnvio), 'el chat de WhatsApp')}
        >
          <IconoChat />
          Enviar por WhatsApp
        </button>
        <button type="button" className="boton-accion boton-accion--descargar" disabled={!pdf} onClick={descargar}>
          <IconoDescarga />
          {preparando ? 'Preparando PDF…' : 'Descargar PDF'}
        </button>
        <button
          type="button"
          className="boton-accion boton-accion--correo"
          disabled={!datosEnvio}
          onClick={() => datosEnvio && ejecutar(() => enviarPorCorreo(datosEnvio), 'el correo')}
        >
          <IconoCorreo />
          Enviar por correo
        </button>
      </div>

      <div className="acciones-secundarias">
        <button type="button" className="boton boton--secundario" onClick={onEditar}>
          Editar cotización
        </button>
        <button type="button" className="boton boton--secundario" onClick={onNueva}>
          Nueva cotización
        </button>
      </div>
    </section>
  )
}

function IconoChat() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="boton-accion__icono">
      <path
        d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.8-2-1-1 1a4 4 0 0 1-2.2-2.2l1-1-1-2L9 8.5Z"
        fill="currentColor"
      />
    </svg>
  )
}

function IconoDescarga() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="boton-accion__icono">
      <path d="M12 4v11m0 0-4.5-4.5M12 15l4.5-4.5M5 20h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function IconoCorreo() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="boton-accion__icono">
      <rect x="3" y="5" width="18" height="14" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="m4 7 8 6 8-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  )
}
