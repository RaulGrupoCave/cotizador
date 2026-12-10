import { useState } from 'react'
import { Campo } from '../../components/Campo'
import { CampoTexto } from '../../components/CampoTexto'
import { LARGO_MAXIMO_DESCRIPCION } from '../../domain/cotizacion'
import type { Ejecutivo } from '../../domain/tipos'
import type { ErroresDatosCotizacion } from '../../domain/validaciones'

type CampoAsesor = keyof ErroresDatosCotizacion

interface Props {
  ejecutivo: Ejecutivo
  formaPago: string
  descripcion: string
  errores: ErroresDatosCotizacion
  /** true después de intentar generar: muestra todos los errores aunque el campo no se haya tocado. */
  mostrarTodos: boolean
  onCambioEjecutivo: (ejecutivo: Ejecutivo) => void
  onCambioFormaPago: (formaPago: string) => void
  onCambioDescripcion: (descripcion: string) => void
}

/** Card 3: quién hace la cotización (sale en el encabezado y el pie del PDF), forma de pago y descripción. */
export function CardAsesor({
  ejecutivo,
  formaPago,
  descripcion,
  errores,
  mostrarTodos,
  onCambioEjecutivo,
  onCambioFormaPago,
  onCambioDescripcion,
}: Props) {
  const [tocados, setTocados] = useState<Partial<Record<CampoAsesor, boolean>>>({})

  const errorDe = (campo: CampoAsesor) => (mostrarTodos || tocados[campo] ? errores[campo] : undefined)
  const tocar = (campo: CampoAsesor) => () => setTocados((t) => ({ ...t, [campo]: true }))

  return (
    <section className="card" aria-labelledby="titulo-asesor">
      <h2 id="titulo-asesor" className="card__titulo">
        <span className="card__numero">3</span> Asesor, pago y descripción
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
        etiqueta="Descripción (opcional)"
        valor={descripcion}
        onCambio={onCambioDescripcion}
        ayuda="Tiempo de entrega, detalles del trabajo u otras observaciones. Sale en el PDF debajo de los totales."
        maxLength={LARGO_MAXIMO_DESCRIPCION}
        rows={3}
        autoCapitalize="sentences"
      />
    </section>
  )
}
