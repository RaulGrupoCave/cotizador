import { useId, type SelectHTMLAttributes } from 'react'

interface Props extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'onChange'> {
  etiqueta: string
  valor: string
  opciones: string[]
  onCambio: (valor: string) => void
}

/** Lista desplegable con etiqueta (usa el selector propio del celular). */
export function CampoSeleccion({ etiqueta, valor, opciones, onCambio, ...resto }: Props) {
  const id = useId()
  return (
    <div className="campo">
      <label className="campo__etiqueta" htmlFor={id}>
        {etiqueta}
      </label>
      <select
        id={id}
        className="campo__input campo__input--seleccion"
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        {...resto}
      >
        {opciones.map((opcion) => (
          <option key={opcion} value={opcion}>
            {opcion}
          </option>
        ))}
      </select>
    </div>
  )
}
