import type { CotizacionLista } from '@cotizador/nucleo/domain/tipos'
import { TEXTO_PROBLEMA, useEstadoHistorial } from '../../storage/historial'
import { AccionesEntrega } from '../pdf/AccionesEntrega'
import { HojaCotizacion } from './HojaCotizacion'

interface Props {
  cotizacion: CotizacionLista
  /** Identificador en el historial, para saber si ya se guardó en el servidor. */
  idHistorial: string
  onEditar: () => void
  onNueva: () => void
  onAbrirHistorial: () => void
}

/** Después de "Generar cotización": solo la previsualización y las acciones para entregarla. */
export function VistaCotizacionGenerada({ cotizacion, idHistorial, onEditar, onNueva, onAbrirHistorial }: Props) {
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

      <HojaCotizacion cotizacion={cotizacion} />

      <AccionesEntrega cotizacion={cotizacion} />
      <EstadoGuardado id={idHistorial} onAbrirHistorial={onAbrirHistorial} />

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

/** Dice si la cotización ya está en el historial común o sigue solo en este dispositivo. */
function EstadoGuardado({ id, onAbrirHistorial }: { id: string; onAbrirHistorial: () => void }) {
  const { pendientes, subiendo, problema } = useEstadoHistorial()
  if (!pendientes.some((p) => p.id === id)) {
    return (
      <p className="estado-guardado" role="status">
        ✓ Guardada en el historial
      </p>
    )
  }
  if (subiendo || !problema) {
    return (
      <p className="estado-guardado" role="status">
        Guardando en el historial…
      </p>
    )
  }
  return (
    <div className="mensaje mensaje--aviso" role="status">
      Todavía no está en el historial. {TEXTO_PROBLEMA[problema]} Quedó guardada en este dispositivo y se subirá después.{' '}
      <button type="button" className="mensaje__accion" onClick={onAbrirHistorial}>
        Abrir historial
      </button>
    </div>
  )
}
