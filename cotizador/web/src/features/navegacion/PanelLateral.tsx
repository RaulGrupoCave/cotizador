import { useRef } from 'react'
import { useEstadoHistorial } from '../../storage/historial'

export type Seccion = 'cotizar' | 'historial'

interface Props {
  seccion: Seccion
  onCambio: (seccion: Seccion) => void
}

const SECCIONES: { id: Seccion; texto: string; icono: string }[] = [
  { id: 'cotizar', texto: 'Nueva cotización', icono: 'M12 5v14M5 12h14' },
  { id: 'historial', texto: 'Historial', icono: 'M12 7v5l3 2M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4v4.5h4.5' },
]

/** Panel para escoger entre cotizar y ver el historial: fijo en computadora, con botón ☰ en celular. */
export function PanelLateral({ seccion, onCambio }: Props) {
  const menu = useRef<HTMLDialogElement>(null)

  function escoger(nueva: Seccion) {
    menu.current?.close()
    onCambio(nueva)
  }

  return (
    <>
      <aside className="panel-lateral">
        <span className="panel-lateral__titulo">Cotizador</span>
        <Opciones seccion={seccion} onEscoger={escoger} />
      </aside>

      <header className="barra-menu">
        <button type="button" className="barra-menu__boton" aria-label="Abrir menú" onClick={() => menu.current?.showModal()}>
          ☰
        </button>
        <span className="panel-lateral__titulo">Cotizador</span>
      </header>

      {/* <dialog> ya da el foco atrapado y el cierre con Esc; tocar fuera también lo cierra. */}
      <dialog
        ref={menu}
        className="menu-celular"
        aria-label="Menú"
        onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      >
        <div className="menu-celular__contenido">
          <div className="menu-celular__encabezado">
            <span className="panel-lateral__titulo">Cotizador</span>
            <button type="button" className="barra-menu__boton" aria-label="Cerrar menú" onClick={() => menu.current?.close()}>
              ✕
            </button>
          </div>
          <Opciones seccion={seccion} onEscoger={escoger} />
        </div>
      </dialog>
    </>
  )
}

function Opciones({ seccion, onEscoger }: { seccion: Seccion; onEscoger: (seccion: Seccion) => void }) {
  const { pendientes } = useEstadoHistorial()
  return (
    <nav className="opciones-menu" aria-label="Secciones">
      {SECCIONES.map(({ id, texto, icono }) => (
        <button
          key={id}
          type="button"
          className="opciones-menu__opcion"
          aria-current={seccion === id ? 'page' : undefined}
          onClick={() => onEscoger(id)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={icono} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {texto}
          {id === 'historial' && pendientes.length > 0 && (
            <span className="opciones-menu__pendientes" title="Cotizaciones sin subir" aria-label={`${pendientes.length} sin subir`}>
              {pendientes.length}
            </span>
          )}
        </button>
      ))}
    </nav>
  )
}
