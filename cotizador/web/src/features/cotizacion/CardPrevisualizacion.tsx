import type { ComponentProps } from 'react'
import { HojaCotizacion } from './HojaCotizacion'

interface Props extends ComponentProps<typeof HojaCotizacion> {
  mensajeError?: string
  onGenerar: () => void
}

/** Card 6, mientras se edita: vista previa + botón "Generar cotización". */
export function CardPrevisualizacion({ mensajeError, onGenerar, ...hoja }: Props) {
  return (
    <section className="card" aria-labelledby="titulo-previsualizacion">
      <h2 id="titulo-previsualizacion" className="card__titulo">
        <span className="card__numero">6</span> Previsualización
      </h2>

      <HojaCotizacion {...hoja} />

      {mensajeError && (
        <p className="mensaje mensaje--error" role="status">
          {mensajeError}
        </p>
      )}

      <button type="button" className="boton boton--principal" onClick={onGenerar}>
        Generar cotización
      </button>
    </section>
  )
}
