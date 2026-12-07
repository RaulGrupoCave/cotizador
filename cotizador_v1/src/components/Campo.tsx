import { useId, type InputHTMLAttributes } from 'react'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  etiqueta: string
  valor: string
  onCambio: (valor: string) => void
  error?: string
  ayuda?: string
}

/** Input con etiqueta, ayuda y mensaje de error accesible. */
export function Campo({ etiqueta, valor, onCambio, error, ayuda, ...resto }: Props) {
  const id = useId()
  const idMensaje = `${id}-mensaje`
  const mensaje = error ?? ayuda

  return (
    <div className="campo">
      <label className="campo__etiqueta" htmlFor={id}>
        {etiqueta}
      </label>
      <input
        id={id}
        className="campo__input"
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={mensaje ? idMensaje : undefined}
        {...resto}
      />
      {mensaje && (
        <span id={idMensaje} className={error ? 'campo__error' : 'campo__ayuda'}>
          {mensaje}
        </span>
      )}
    </div>
  )
}
