import { useState } from 'react'
import { Campo } from '../../components/Campo'
import type { Cliente } from '@cotizador/nucleo/domain/tipos'
import type { ErroresCliente } from '@cotizador/nucleo/domain/validaciones'

type CampoCliente = keyof ErroresCliente

interface Props {
  cliente: Cliente
  errores: ErroresCliente
  /** true después de intentar generar: muestra todos los errores aunque el campo no se haya tocado. */
  mostrarTodos: boolean
  onCambio: (cliente: Cliente) => void
}

export function CardCliente({ cliente, errores, mostrarTodos, onCambio }: Props) {
  const [tocados, setTocados] = useState<Partial<Record<CampoCliente, boolean>>>({})

  const errorDe = (campo: CampoCliente) => (mostrarTodos || tocados[campo] ? errores[campo] : undefined)
  const tocar = (campo: CampoCliente) => () => setTocados((t) => ({ ...t, [campo]: true }))

  return (
    <section className="card" aria-labelledby="titulo-cliente">
      <h2 id="titulo-cliente" className="card__titulo">
        <span className="card__numero">1</span> Datos del cliente
      </h2>

      <Campo
        etiqueta="Nombre o razón social"
        valor={cliente.nombre}
        onCambio={(nombre) => onCambio({ ...cliente, nombre })}
        onBlur={tocar('nombre')}
        error={errorDe('nombre')}
        autoComplete="off"
        autoCapitalize="words"
      />
      <Campo
        etiqueta="RUC o cédula"
        valor={cliente.identificacion}
        onCambio={(v) => onCambio({ ...cliente, identificacion: v.replace(/\D/g, '').slice(0, 13) })}
        onBlur={tocar('identificacion')}
        error={errorDe('identificacion')}
        ayuda="13 dígitos para RUC, 10 para cédula"
        inputMode="numeric"
        autoComplete="off"
      />
      <Campo
        etiqueta="Dirección"
        valor={cliente.direccion}
        onCambio={(direccion) => onCambio({ ...cliente, direccion })}
        onBlur={tocar('direccion')}
        error={errorDe('direccion')}
        autoComplete="off"
      />
      <Campo
        etiqueta="Correo (opcional)"
        valor={cliente.correo ?? ''}
        onCambio={(correo) => onCambio({ ...cliente, correo })}
        onBlur={tocar('correo')}
        error={errorDe('correo')}
        type="email"
        inputMode="email"
        autoComplete="off"
        autoCapitalize="none"
      />
    </section>
  )
}
