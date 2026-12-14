import { useState } from 'react'
import { Campo } from '../../components/Campo'
import { CampoSeleccion } from '../../components/CampoSeleccion'
import { FORMA_PAGO_OTRA, FORMAS_PAGO, LARGO_MAXIMO_FORMA_PAGO } from '@cotizador/nucleo/config/condiciones'
import type { FechasEscritas, FechasResueltas } from '@cotizador/nucleo/domain/fechas'

interface Props {
  fechas: FechasResueltas
  diasValidez: number
  formaPago: string
  errorFormaPago?: string
  /** true después de intentar generar: muestra el error aunque el campo no se haya tocado. */
  mostrarTodos: boolean
  onCambioFechas: (cambio: FechasEscritas) => void
  onCambioFormaPago: (formaPago: string) => void
}

/** Card 3: fecha de emisión, validez y forma de pago. */
export function CardDetalle({
  fechas,
  diasValidez,
  formaPago,
  errorFormaPago,
  mostrarTodos,
  onCambioFechas,
  onCambioFormaPago,
}: Props) {
  /** true = se escogió "Otra" y la forma de pago se escribe a mano. */
  const [otraFormaPago, setOtraFormaPago] = useState(() => !FORMAS_PAGO.includes(formaPago))
  const [formaPagoTocada, setFormaPagoTocada] = useState(false)

  function elegirFormaPago(opcion: string) {
    const otra = opcion === FORMA_PAGO_OTRA
    setOtraFormaPago(otra)
    onCambioFormaPago(otra ? '' : opcion)
  }

  return (
    <section className="card" aria-labelledby="titulo-detalle">
      <h2 id="titulo-detalle" className="card__titulo">
        <span className="card__numero">3</span> Detalle
      </h2>

      <div className="campos-dobles">
        <Campo
          etiqueta="Fecha de emisión"
          type="date"
          max="2099-12-31"
          valor={fechas.textos.emision}
          onCambio={(emision) => onCambioFechas({ emision })}
          error={fechas.errores.emision}
        />
        <Campo
          etiqueta="Válida hasta"
          type="date"
          min={fechas.textos.emision}
          max="2099-12-31"
          valor={fechas.textos.validaHasta}
          onCambio={(validaHasta) => onCambioFechas({ validaHasta })}
          error={fechas.errores.validaHasta}
          ayuda={`Normalmente, ${diasValidez} días desde la emisión`}
        />
      </div>

      <CampoSeleccion
        etiqueta="Forma de pago"
        valor={otraFormaPago ? FORMA_PAGO_OTRA : formaPago}
        opciones={[...FORMAS_PAGO, FORMA_PAGO_OTRA]}
        onCambio={elegirFormaPago}
      />
      {otraFormaPago && (
        <Campo
          etiqueta="Forma de pago personalizada"
          valor={formaPago}
          onCambio={onCambioFormaPago}
          onBlur={() => setFormaPagoTocada(true)}
          error={mostrarTodos || formaPagoTocada ? errorFormaPago : undefined}
          maxLength={LARGO_MAXIMO_FORMA_PAGO}
          autoComplete="off"
          // Solo al acabar de escoger "Otra"; no al volver a editar una ya escrita.
          autoFocus={!formaPago}
        />
      )}
    </section>
  )
}
