import { useState } from 'react'
import { Campo } from '../../components/Campo'
import { CampoSeleccion } from '../../components/CampoSeleccion'
import { FORMA_PAGO_OTRA, FORMAS_PAGO, LARGO_MAXIMO_FORMA_PAGO } from '@cotizador/nucleo/config/condiciones'
import type { Ejecutivo } from '@cotizador/nucleo/domain/tipos'
import type { ErroresDatosCotizacion } from '@cotizador/nucleo/domain/validaciones'

type CampoAsesor = keyof ErroresDatosCotizacion

interface Props {
  ejecutivo: Ejecutivo
  formaPago: string
  errores: ErroresDatosCotizacion
  /** true después de intentar generar: muestra todos los errores aunque el campo no se haya tocado. */
  mostrarTodos: boolean
  onCambioEjecutivo: (ejecutivo: Ejecutivo) => void
  onCambioFormaPago: (formaPago: string) => void
}

/** Card 3: quién hace la cotización (sale en el encabezado y el pie del PDF) y forma de pago. */
export function CardAsesor({
  ejecutivo,
  formaPago,
  errores,
  mostrarTodos,
  onCambioEjecutivo,
  onCambioFormaPago,
}: Props) {
  const [tocados, setTocados] = useState<Partial<Record<CampoAsesor, boolean>>>({})

  /** true = se escogió "Otra" y la forma de pago se escribe a mano. */
  const [otraFormaPago, setOtraFormaPago] = useState(() => !FORMAS_PAGO.includes(formaPago))

  const errorDe = (campo: CampoAsesor) => (mostrarTodos || tocados[campo] ? errores[campo] : undefined)
  const tocar = (campo: CampoAsesor) => () => setTocados((t) => ({ ...t, [campo]: true }))

  function elegirFormaPago(opcion: string) {
    const otra = opcion === FORMA_PAGO_OTRA
    setOtraFormaPago(otra)
    onCambioFormaPago(otra ? '' : opcion)
  }

  return (
    <section className="card" aria-labelledby="titulo-asesor">
      <h2 id="titulo-asesor" className="card__titulo">
        <span className="card__numero">3</span> Asesor y forma de pago
      </h2>

      <Campo
        etiqueta="Tu nombre (ejecutivo)"
        valor={ejecutivo.nombre}
        onCambio={(nombre) => onCambioEjecutivo({ ...ejecutivo, nombre })}
        onBlur={tocar('nombre')}
        error={errorDe('nombre')}
        autoComplete="name"
        autoCapitalize="words"
      />
      <Campo
        etiqueta="Tu correo"
        valor={ejecutivo.correo}
        onCambio={(correo) => onCambioEjecutivo({ ...ejecutivo, correo })}
        onBlur={tocar('correo')}
        error={errorDe('correo')}
        type="email"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
      />
      <Campo
        etiqueta="Tu teléfono (opcional)"
        valor={ejecutivo.telefono}
        onCambio={(telefono) => onCambioEjecutivo({ ...ejecutivo, telefono })}
        ayuda="Si lo dejas vacío, se usa el teléfono de la empresa"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
      />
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
          onBlur={tocar('formaPago')}
          error={errorDe('formaPago')}
          maxLength={LARGO_MAXIMO_FORMA_PAGO}
          autoComplete="off"
          // Solo al acabar de escoger "Otra"; no al volver a editar una ya escrita.
          autoFocus={!formaPago}
        />
      )}
    </section>
  )
}
