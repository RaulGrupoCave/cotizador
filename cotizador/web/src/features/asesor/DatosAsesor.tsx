import { useState } from 'react'
import { Campo } from '../../components/Campo'
import type { Ejecutivo } from '@cotizador/nucleo/domain/tipos'
import type { ErroresDatosCotizacion } from '@cotizador/nucleo/domain/validaciones'

type CampoAsesor = 'nombre' | 'correo'

interface Props {
  ejecutivo: Ejecutivo
  errores: ErroresDatosCotizacion
  /** true después de intentar generar: muestra todos los errores aunque el campo no se haya tocado. */
  mostrarTodos: boolean
  onCambio: (ejecutivo: Ejecutivo) => void
}

/**
 * Quién hace la cotización (sale en el encabezado y el pie del PDF, y en el historial).
 * Se recuerda en el dispositivo: si ya está completo se ve en una línea y se abre con "Cambiar".
 */
export function DatosAsesor({ ejecutivo, errores, mostrarTodos, onCambio }: Props) {
  const [editando, setEditando] = useState(() => Boolean(errores.nombre || errores.correo))
  const [tocados, setTocados] = useState<Partial<Record<CampoAsesor, boolean>>>({})

  const errorDe = (campo: CampoAsesor) => (mostrarTodos || tocados[campo] ? errores[campo] : undefined)
  const tocar = (campo: CampoAsesor) => () => setTocados((t) => ({ ...t, [campo]: true }))

  if (!editando) {
    return (
      <div className="asesor-resumen">
        <div className="asesor-resumen__datos">
          Asesor: <strong>{ejecutivo.nombre}</strong>
          <span>{[ejecutivo.correo, ejecutivo.telefono].filter(Boolean).join(' · ')}</span>
        </div>
        <button type="button" className="asesor-resumen__cambiar" onClick={() => setEditando(true)} aria-label="Cambiar asesor">
          Cambiar
        </button>
      </div>
    )
  }

  return (
    <>
      <Campo
        etiqueta="Tu nombre (asesor)"
        valor={ejecutivo.nombre}
        onCambio={(nombre) => onCambio({ ...ejecutivo, nombre })}
        onBlur={tocar('nombre')}
        error={errorDe('nombre')}
        autoComplete="name"
        autoCapitalize="words"
      />
      <Campo
        etiqueta="Tu correo"
        valor={ejecutivo.correo}
        onCambio={(correo) => onCambio({ ...ejecutivo, correo })}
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
        onCambio={(telefono) => onCambio({ ...ejecutivo, telefono })}
        ayuda="Si lo dejas vacío, se usa el teléfono de la empresa"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
      />
    </>
  )
}
