import { useState } from 'react'
import { buscarEmpresa } from '@cotizador/nucleo/config/empresas'
import type { IdEmpresa } from '@cotizador/nucleo/domain/tipos'
import { SeleccionEmpresa } from './features/empresa/SeleccionEmpresa'
import { PantallaCotizacion } from './features/cotizacion/PantallaCotizacion'
import { PantallaHistorial } from './features/historial/PantallaHistorial'
import { PanelLateral, type Seccion } from './features/navegacion/PanelLateral'
import { guardarUltimaEmpresa, leerUltimaEmpresa } from './storage/preferencias'

function App() {
  const [seccion, setSeccion] = useState<Seccion>('cotizar')
  const [ultimaEmpresa, setUltimaEmpresa] = useState<IdEmpresa | null>(leerUltimaEmpresa)
  const [empresaId, setEmpresaId] = useState<IdEmpresa | null>(null)
  /** Se incrementa para empezar una cotización nueva desde cero con la misma empresa. */
  const [cotizacionNro, setCotizacionNro] = useState(0)
  const empresa = buscarEmpresa(empresaId)

  function seleccionar(id: IdEmpresa) {
    guardarUltimaEmpresa(id)
    setUltimaEmpresa(id)
    setEmpresaId(id)
    window.scrollTo(0, 0)
  }

  function cambiarSeccion(nueva: Seccion) {
    setSeccion(nueva)
    window.scrollTo(0, 0)
  }

  return (
    <div className="app">
      <PanelLateral seccion={seccion} onCambio={cambiarSeccion} />
      <main className="contenedor">
        {/* Se oculta en vez de quitarse: al ver el historial no se pierde la cotización que se está llenando. */}
        <div hidden={seccion !== 'cotizar'}>
          {empresa ? (
            // key: al cambiar de empresa se reinicia el formulario (cada una tiene sus propios productos).
            <PantallaCotizacion
              key={`${empresa.id}-${cotizacionNro}`}
              empresa={empresa}
              onCambiarEmpresa={() => setEmpresaId(null)}
              onNuevaCotizacion={() => {
                setCotizacionNro((n) => n + 1)
                window.scrollTo(0, 0)
              }}
              onAbrirHistorial={() => cambiarSeccion('historial')}
            />
          ) : (
            <SeleccionEmpresa ultimaEmpresa={ultimaEmpresa} onSeleccionar={seleccionar} />
          )}
        </div>
        {seccion === 'historial' && <PantallaHistorial />}
      </main>
    </div>
  )
}

export default App
