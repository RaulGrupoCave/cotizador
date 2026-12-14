import { useEffect, useId, useState, type CSSProperties } from 'react'
import { Campo } from '../../components/Campo'
import { buscarEmpresa, EMPRESAS } from '@cotizador/nucleo/config/empresas'
import { formatearDolares } from '@cotizador/nucleo/domain/dinero'
import { formatearFecha, formatearHora } from '@cotizador/nucleo/domain/formato'
import type { ResumenCotizacion } from '@cotizador/nucleo/domain/historial'
import {
  guardarClaveHistorial,
  listarHistorial,
  problemaDe,
  subirPendientes,
  TEXTO_PROBLEMA,
  useEstadoHistorial,
  type ProblemaHistorial,
} from '../../storage/historial'
import { DetalleHistorial } from './DetalleHistorial'
import { filtrarCotizaciones, SIN_FILTROS, unirConPendientes, type Filtros } from './lista'

/** Cuántas se muestran de una vez; "Mostrar más" agrega otras tantas. */
const POR_PAGINA = 50

/** Todas las cotizaciones hechas por el bot y por la página web. */
export function PantallaHistorial() {
  const { pendientes, problema: problemaSubida } = useEstadoHistorial()
  const [delServidor, setDelServidor] = useState<ResumenCotizacion[]>([])
  const [cargando, setCargando] = useState(true)
  const [problema, setProblema] = useState<ProblemaHistorial | null>(null)
  /** Se incrementa para volver a pedir la lista. */
  const [intento, setIntento] = useState(0)
  const [filtros, setFiltros] = useState<Filtros>(SIN_FILTROS)
  const [visibles, setVisibles] = useState(POR_PAGINA)
  const [abierta, setAbierta] = useState<string | null>(null)

  useEffect(() => {
    let activo = true
    // Primero se sube lo pendiente, para que la lista ya lo traiga.
    subirPendientes()
      .then(listarHistorial)
      .then(
        (lista) => {
          if (!activo) return
          setDelServidor(lista)
          setProblema(null)
        },
        (error: unknown) => {
          if (!activo) return
          setDelServidor([])
          setProblema(problemaDe(error))
        },
      )
      .finally(() => {
        if (activo) setCargando(false)
      })
    return () => {
      activo = false
    }
    // También al cambiar lo pendiente: lo que se acaba de subir ya viene en la lista del servidor.
  }, [intento, pendientes.length])

  function recargar() {
    setCargando(true)
    setIntento((n) => n + 1)
  }

  function cambiarClave(clave: string) {
    guardarClaveHistorial(clave)
    recargar()
  }

  function cambiarFiltros(cambios: Partial<Filtros>) {
    setFiltros((actual) => ({ ...actual, ...cambios }))
    setVisibles(POR_PAGINA)
  }

  function abrir(id: string | null) {
    setAbierta(id)
    window.scrollTo(0, 0)
  }

  if (abierta) {
    return <DetalleHistorial key={abierta} id={abierta} pendiente={pendientes.find((p) => p.id === abierta)} onVolver={() => abrir(null)} />
  }

  const pideClave = problema === 'sin-clave' || problema === 'clave-incorrecta'
  const todas = unirConPendientes(delServidor, pendientes)
  const filtradas = filtrarCotizaciones(todas, filtros)
  const sinSubir = new Set(pendientes.map((p) => p.id))

  return (
    <section className="historial">
      <header className="historial__encabezado">
        <div>
          <h1>Historial</h1>
          <p>Cotizaciones hechas por el bot y por la página web.</p>
        </div>
        <button type="button" className="boton boton--secundario" onClick={recargar} disabled={cargando}>
          {cargando ? 'Cargando…' : 'Actualizar'}
        </button>
      </header>

      {pideClave && <FormularioClave incorrecta={problema === 'clave-incorrecta'} cargando={cargando} onGuardar={cambiarClave} />}

      {problema && !pideClave && (
        <p className="mensaje mensaje--error" role="alert">
          {TEXTO_PROBLEMA[problema]} {pendientes.length > 0 && 'Abajo solo se ven las de este dispositivo que faltan subir.'}
        </p>
      )}

      {!problema && problemaSubida && pendientes.length > 0 && (
        <p className="mensaje mensaje--error" role="alert">
          {pendientes.length === 1 ? 'Una cotización sigue' : `${pendientes.length} cotizaciones siguen`} sin subir:{' '}
          {TEXTO_PROBLEMA[problemaSubida]}
        </p>
      )}

      {todas.length > 0 && (
        <>
          <div className="historial__filtros">
            <Campo
              etiqueta="Buscar"
              type="search"
              placeholder="Cliente, RUC, número o vendedor"
              valor={filtros.texto}
              onCambio={(texto) => cambiarFiltros({ texto })}
            />
            <Selector
              etiqueta="Empresa"
              valor={filtros.empresaId}
              opciones={[['', 'Todas'], ...EMPRESAS.map((e) => [e.id, e.nombreComercial] as const)]}
              onCambio={(empresaId) => cambiarFiltros({ empresaId })}
            />
            <Selector
              etiqueta="Hecha por"
              valor={filtros.origen}
              opciones={[
                ['', 'Bot y web'],
                ['bot', 'Bot'],
                ['web', 'Página web'],
              ]}
              onCambio={(origen) => cambiarFiltros({ origen })}
            />
          </div>

          <p className="historial__cuenta" role="status">
            {filtradas.length === 1 ? '1 cotización' : `${filtradas.length} cotizaciones`}
          </p>

          <ul className="historial__lista">
            {filtradas.slice(0, visibles).map((c) => (
              <li key={c.id}>
                <Fila cotizacion={c} sinSubir={sinSubir.has(c.id)} onAbrir={() => abrir(c.id)} />
              </li>
            ))}
          </ul>

          {filtradas.length > visibles && (
            <button type="button" className="boton boton--secundario" onClick={() => setVisibles((n) => n + POR_PAGINA)}>
              Mostrar más
            </button>
          )}
        </>
      )}

      {todas.length === 0 && !problema && (
        <p className="historial__vacio">{cargando ? 'Cargando cotizaciones…' : 'Todavía no hay cotizaciones.'}</p>
      )}

      {!problema && !cargando && (
        <button type="button" className="historial__olvidar" onClick={() => cambiarClave('')}>
          Olvidar la clave en este dispositivo
        </button>
      )}
    </section>
  )
}

function Fila({ cotizacion: c, sinSubir, onAbrir }: { cotizacion: ResumenCotizacion; sinSubir: boolean; onAbrir: () => void }) {
  const empresa = buscarEmpresa(c.empresaId)
  const fecha = new Date(c.fecha)
  return (
    <button type="button" className="fila-historial" style={{ '--color-empresa': empresa?.color } as CSSProperties} onClick={onAbrir}>
      <span className="fila-historial__linea">
        <strong>{c.cliente ?? 'Cliente no registrado'}</strong>
        <strong className="fila-historial__total">{formatearDolares(c.totalCentavos)}</strong>
      </span>
      <span className="fila-historial__linea">
        <span className="fila-historial__numero">{c.numero}</span>
        <span className={`etiqueta-origen etiqueta-origen--${c.origen}`}>{c.origen === 'bot' ? 'Bot' : 'Web'}</span>
        {sinSubir && <span className="etiqueta-origen etiqueta-origen--pendiente">Sin subir</span>}
      </span>
      <span className="fila-historial__datos">
        {[empresa?.nombreComercial ?? c.empresaId, `${formatearFecha(fecha)} ${formatearHora(fecha)}`, c.vendedor].filter(Boolean).join(' · ')}
      </span>
    </button>
  )
}

function FormularioClave({ incorrecta, cargando, onGuardar }: { incorrecta: boolean; cargando: boolean; onGuardar: (clave: string) => void }) {
  const [clave, setClave] = useState('')
  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault()
        if (clave.trim()) onGuardar(clave)
      }}
    >
      <Campo
        etiqueta="Clave del historial"
        type="password"
        autoComplete="current-password"
        valor={clave}
        onCambio={setClave}
        error={incorrecta ? TEXTO_PROBLEMA['clave-incorrecta'] : undefined}
        ayuda="Se escribe una sola vez en cada dispositivo. Pídela a quien administra el cotizador."
      />
      <button type="submit" className="boton boton--principal" disabled={cargando}>
        {cargando ? 'Revisando…' : 'Ver historial'}
      </button>
    </form>
  )
}

interface PropsSelector<T extends string> {
  etiqueta: string
  valor: T
  opciones: (readonly [T, string])[]
  onCambio: (valor: T) => void
}

function Selector<T extends string>({ etiqueta, valor, opciones, onCambio }: PropsSelector<T>) {
  const id = useId()
  return (
    <div className="campo">
      <label className="campo__etiqueta" htmlFor={id}>
        {etiqueta}
      </label>
      <select id={id} className="campo__input" value={valor} onChange={(e) => onCambio(e.target.value as T)}>
        {opciones.map(([id, texto]) => (
          <option key={id} value={id}>
            {texto}
          </option>
        ))}
      </select>
    </div>
  )
}
