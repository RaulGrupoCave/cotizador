import { useId, type TextareaHTMLAttributes } from 'react'

interface Props extends Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'onChange'> {
  etiqueta: string
  valor: string
  onCambio: (valor: string) => void
  ayuda?: string
}

/** Texto de varias líneas con etiqueta y ayuda (mismo estilo que `Campo`). */
export function CampoTexto({ etiqueta, valor, onCambio, ayuda, ...resto }: Props) {
  const id = useId()
  const idAyuda = `${id}-ayuda`

  return (
    <div className="campo">
      <label className="campo__etiqueta" htmlFor={id}>
        {etiqueta}
      </label>
      <textarea
        id={id}
        className="campo__input campo__input--texto"
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        aria-describedby={ayuda ? idAyuda : undefined}
        {...resto}
      />
      {ayuda && (
        <span id={idAyuda} className="campo__ayuda">
          {ayuda}
        </span>
      )}
    </div>
  )
}
