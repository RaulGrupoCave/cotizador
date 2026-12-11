import { useState } from 'react'
import { Campo } from '../../components/Campo'
import { CampoTexto } from '../../components/CampoTexto'
import { LARGO_MAXIMO_OBSERVACION } from '@cotizador/nucleo/domain/cotizacion'
import type { Ejecutivo } from '@cotizador/nucleo/domain/tipos'
import type { ErroresDatosCotizacion } from '@cotizador/nucleo/domain/validaciones'

type CampoAsesor = keyof ErroresDatosCotizacion

interface Props {
  ejecutivo: Ejecutivo
  formaPago: string
  observacion: string
  errores: ErroresDatosCotizacion
  /** true después de intentar generar: muestra todos los errores aunque el campo no se haya tocado. */
  mostrarTodos: boolean
  onCambioEjecutivo: (ejecutivo: Ejecutivo) => void
  onCambioFormaPago: (formaPago: string) => void
  onCambioObservacion: (observacion: string) => void
}

/** Card 3: quién hace la cotización (sale en el encabezado y el pie del PDF), forma de pago y observación. */
export function CardAsesor({
  ejecutivo,
  formaPago,
  observacion,
  errores,
  mostrarTodos,
  onCambioEjecutivo,
  onCambioFormaPago,
  onCambioObservacion,
}: Props) {
  const [tocados, setTocados] = useState<Partial<Record<CampoAsesor, boolean>>>({})

  const errorDe = (campo: CampoAsesor) => (mostrarTodos || tocados[campo] ? errores[campo] : undefined)
  const tocar = (campo: CampoAsesor) => () => setTocados((t) => ({ ...t, [campo]: true }))

  return (
    <section className="card" aria-labelledby="titulo-asesor">
      <h2 id="titulo-asesor" className="card__titulo">
        <span className="card__numero">3</span> Asesor, pago y observación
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
      <Campo
        etiqueta="Forma de pago"
        valor={formaPago}
        onCambio={onCambioFormaPago}
        onBlur={tocar('formaPago')}
        error={errorDe('formaPago')}
        autoComplete="off"
      />
      <CampoTexto
        etiqueta="Observación (opcional)"
        valor={observacion}
        onCambio={onCambioObservacion}
        ayuda="Tiempo de entrega, condiciones u otra observación general. Sale en el PDF debajo de los totales."
        maxLength={LARGO_MAXIMO_OBSERVACION}
        rows={3}
        autoCapitalize="sentences"
      />
    </section>
  )
}
