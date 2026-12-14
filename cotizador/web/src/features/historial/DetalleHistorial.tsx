import { useEffect, useState, type CSSProperties } from 'react'
import { buscarEmpresa } from '@cotizador/nucleo/config/empresas'
import { formatearDolares } from '@cotizador/nucleo/domain/dinero'
import { formatearFecha, formatearHora } from '@cotizador/nucleo/domain/formato'
import { abrirGuardada, type CotizacionGuardada, type DetalleCotizacion } from '@cotizador/nucleo/domain/historial'
import type { CotizacionLista } from '@cotizador/nucleo/domain/tipos'
import { leerDelHistorial, problemaDe, TEXTO_PROBLEMA } from '../../storage/historial'
import { HojaCotizacion } from '../cotizacion/HojaCotizacion'
import { AccionesEntrega } from '../pdf/AccionesEntrega'

interface Props {
  id: string
  /** Si aún no se sube al servidor, la copia de este dispositivo. */
  pendiente?: CotizacionGuardada
  onVolver: () => void
}

/** `hoja` se arma una sola vez: si cambiara en cada render, el PDF se volvería a generar. */
interface Cargada extends DetalleCotizacion {
  hoja: CotizacionLista | null
}

const cargar = (detalle: DetalleCotizacion): Cargada => ({ ...detalle, hoja: abrirGuardada(detalle.cotizacion) })

/** Una cotización del historial: la hoja tal como se envió y los botones para volver a entregar el PDF. */
export function DetalleHistorial({ id, pendiente, onVolver }: Props) {
  const [cargada, setCargada] = useState<Cargada | null>(() =>
    pendiente ? cargar({ cotizacion: pendiente, enlaceConversacion: null }) : null,
  )
  const [error, setError] = useState<string | null>(null)
  const falta = cargada === null

  useEffect(() => {
    if (!falta) return
    let activo = true
    leerDelHistorial(id).then(
      (detalle) => activo && setCargada(cargar(detalle)),
      (e: unknown) => activo && setError(TEXTO_PROBLEMA[problemaDe(e)]),
    )
    return () => {
      activo = false
    }
  }, [id, falta])

  const c = cargada?.cotizacion
  const empresa = buscarEmpresa(c?.empresaId)

  return (
    <div className="pantalla-cotizacion" style={{ '--color-empresa': empresa?.color ?? 'var(--texto)' } as CSSProperties}>
      <header className="barra">
        <button type="button" className="barra__volver" onClick={onVolver} aria-label="Volver al historial">
          ←
        </button>
        <div className="barra__textos">
          <span className="barra__empresa">{c?.numero ?? 'Cotización'}</span>
          {c && <span className="barra__subtitulo">{c.origen === 'bot' ? 'Hecha por el bot de WhatsApp' : 'Hecha en la página web'}</span>}
        </div>
      </header>

      {error && (
        <p className="mensaje mensaje--error" role="alert">
          {error}
        </p>
      )}
      {falta && !error && <p className="historial__vacio">Cargando cotización…</p>}

      {cargada && (
        <section className="card">
          {cargada.hoja ? (
            <>
              <HojaCotizacion cotizacion={cargada.hoja} />
              <AccionesEntrega cotizacion={cargada.hoja} />
            </>
          ) : (
            <DatosAntiguos cotizacion={cargada.cotizacion} />
          )}
          {cargada.enlaceConversacion && (
            <a className="boton boton--secundario boton--enlace" href={cargada.enlaceConversacion} target="_blank" rel="noreferrer">
              Ver la conversación en Chatwoot
            </a>
          )}
        </section>
      )}
    </div>
  )
}

/** Cotizaciones del bot anteriores al 14/12/2026: solo se guardaban la empresa, la fecha y los totales. */
function DatosAntiguos({ cotizacion: c }: { cotizacion: CotizacionGuardada }) {
  const fecha = new Date(c.fecha)
  const datos: [string, string][] = [
    ['Empresa', buscarEmpresa(c.empresaId)?.nombreComercial ?? c.empresaId],
    ['Fecha', `${formatearFecha(fecha)} ${formatearHora(fecha)}`],
    ['Subtotal', formatearDolares(c.subtotalCentavos)],
    ['IVA', formatearDolares(c.ivaCentavos)],
    ['Total', formatearDolares(c.totalCentavos)],
  ]
  return (
    <>
      <p>Esta cotización es de antes de que el bot guardara el cliente y los productos. Solo quedaron estos datos:</p>
      <dl className="datos-antiguos">
        {datos.map(([nombre, valor]) => (
          <div key={nombre}>
            <dt>{nombre}</dt>
            <dd>{valor}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}
