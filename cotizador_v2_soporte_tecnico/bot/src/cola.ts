// Procesa los eventos de una misma conversación en orden, uno a la vez (cola en memoria).
// Conversaciones distintas avanzan en paralelo. Copiado de la v1.

export function crearCola() {
  const colas = new Map<number, Promise<void>>()
  return (conversacionId: number, tarea: () => Promise<void>) => {
    const anterior = colas.get(conversacionId) ?? Promise.resolve()
    const siguiente = anterior.then(tarea, tarea).catch(() => {})
    colas.set(conversacionId, siguiente)
    void siguiente.then(() => {
      if (colas.get(conversacionId) === siguiente) colas.delete(conversacionId)
    })
  }
}
