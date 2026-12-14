import { CampoTexto } from '../../components/CampoTexto'
import { LARGO_MAXIMO_OBSERVACION, LARGO_MAXIMO_TERMINOS } from '@cotizador/nucleo/domain/cotizacion'

interface Props {
  observacion: string
  terminos: string
  onCambioObservacion: (observacion: string) => void
  onCambioTerminos: (terminos: string) => void
}

/** Card 5: textos generales de la cotización, los dos opcionales. Salen en el PDF debajo de los totales. */
export function CardObservaciones({ observacion, terminos, onCambioObservacion, onCambioTerminos }: Props) {
  return (
    <section className="card" aria-labelledby="titulo-observaciones">
      <h2 id="titulo-observaciones" className="card__titulo">
        <span className="card__numero">5</span> Observación y condiciones
      </h2>

      <CampoTexto
        etiqueta="Observaciones (opcional)"
        valor={observacion}
        onCambio={onCambioObservacion}
        ayuda="Tiempo de entrega, detalles del trabajo u otra observación general."
        maxLength={LARGO_MAXIMO_OBSERVACION}
        rows={3}
        autoCapitalize="sentences"
      />
      <CampoTexto
        etiqueta="Términos y condiciones (opcional)"
        valor={terminos}
        onCambio={onCambioTerminos}
        ayuda="Garantía, cambios, anticipos u otras condiciones de esta cotización."
        maxLength={LARGO_MAXIMO_TERMINOS}
        rows={4}
        autoCapitalize="sentences"
      />
    </section>
  )
}
