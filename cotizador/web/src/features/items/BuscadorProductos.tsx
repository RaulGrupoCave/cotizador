import { useId, useRef, useState, type KeyboardEvent } from 'react'
import { formatearDolares } from '@cotizador/nucleo/domain/dinero'
import type { Producto } from '@cotizador/nucleo/domain/tipos'
import { filtrarProductos } from '@cotizador/nucleo/domain/buscar'

interface Props {
  productos: Producto[]
  /** Códigos ya agregados a la cotización (se marcan en la lista). */
  agregados: Set<string>
  invalido?: boolean
  onSeleccionar: (producto: Producto) => void
}

/**
 * Input con lista desplegable (combobox): al enfocarlo muestra todos los productos;
 * al escribir filtra la lista. Se elige con toque/clic o con flechas + Enter.
 */
export function BuscadorProductos({ productos, agregados, invalido, onSeleccionar }: Props) {
  const id = useId()
  const idLista = `${id}-lista`
  const inputRef = useRef<HTMLInputElement>(null)
  const [consulta, setConsulta] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [activo, setActivo] = useState(0)

  const resultados = filtrarProductos(productos, consulta)
  const indiceActivo = Math.min(activo, Math.max(resultados.length - 1, 0))

  function elegir(producto: Producto) {
    onSeleccionar(producto)
    setConsulta('')
    setActivo(0)
    setAbierto(false)
    inputRef.current?.blur()
  }

  function alPresionarTecla(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setAbierto(true)
      setActivo((indiceActivo + 1) % Math.max(resultados.length, 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setAbierto(true)
      setActivo((indiceActivo - 1 + resultados.length) % Math.max(resultados.length, 1))
    } else if (e.key === 'Enter') {
      if (abierto && resultados[indiceActivo]) {
        e.preventDefault()
        elegir(resultados[indiceActivo])
      }
    } else if (e.key === 'Escape') {
      setAbierto(false)
    }
  }

  return (
    <div className="buscador">
      <label className="campo__etiqueta" htmlFor={id}>
        Agregar producto
      </label>
      <div className="buscador__caja">
        <svg className="buscador__icono" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="m20 20-4-4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          ref={inputRef}
          id={id}
          className="campo__input buscador__input"
          type="text"
          role="combobox"
          aria-expanded={abierto}
          aria-controls={idLista}
          aria-autocomplete="list"
          aria-activedescendant={abierto && resultados.length > 0 ? `${idLista}-${indiceActivo}` : undefined}
          aria-invalid={invalido ? true : undefined}
          placeholder="Escribe o elige un producto"
          autoComplete="off"
          enterKeyHint="search"
          value={consulta}
          onChange={(e) => {
            setConsulta(e.target.value)
            setActivo(0)
            setAbierto(true)
          }}
          onFocus={(e) => {
            setAbierto(true)
            // En celular el teclado tapa media pantalla: subir el buscador para que se vea la lista.
            const input = e.currentTarget
            if (window.matchMedia('(max-width: 640px)').matches) {
              setTimeout(() => input.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250)
            }
          }}
          onBlur={() => setAbierto(false)}
          onKeyDown={alPresionarTecla}
        />
      </div>

      {abierto && (
        <ul id={idLista} className="buscador__lista" role="listbox" aria-label="Productos">
          {resultados.length === 0 && <li className="buscador__vacio">No se encontró «{consulta.trim()}»</li>}
          {resultados.map((producto, i) => {
            const yaAgregado = agregados.has(producto.codigo)
            return (
              <li
                key={producto.codigo}
                id={`${idLista}-${i}`}
                role="option"
                aria-selected={i === indiceActivo}
                className={`buscador__opcion${i === indiceActivo ? ' buscador__opcion--activa' : ''}`}
                // mousedown + preventDefault: elegir antes de que el input pierda el foco y cierre la lista.
                onMouseDown={(e) => {
                  e.preventDefault()
                  elegir(producto)
                }}
                onMouseEnter={() => setActivo(i)}
              >
                <span className="buscador__nombre">
                  {producto.nombre}
                  {yaAgregado && <span className="buscador__agregado"> · Agregado (+1)</span>}
                </span>
                <span className="buscador__precio">
                  {formatearDolares(producto.precioCentavos)}
                  <span className="producto__unidad"> / {producto.unidad}</span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
