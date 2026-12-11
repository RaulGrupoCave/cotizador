import { useState } from 'react'
import { buscarEmpresa } from '@cotizador/nucleo/config/empresas'
import type { IdEmpresa } from '@cotizador/nucleo/domain/tipos'
import { SeleccionEmpresa } from './features/empresa/SeleccionEmpresa'
import { PantallaCotizacion } from './features/cotizacion/PantallaCotizacion'
import { guardarUltimaEmpresa, leerUltimaEmpresa } from './storage/preferencias'

function App() {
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

  return (
    <main className="contenedor">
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
        />
      ) : (
        <SeleccionEmpresa ultimaEmpresa={ultimaEmpresa} onSeleccionar={seleccionar} />
      )}
    </main>
  )
}

export default App
