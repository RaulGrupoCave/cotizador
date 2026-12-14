# Plan-bot.md — Llevar al bot los campos nuevos de la página web

Escrito el 2026-12-14, después de reorganizar la página web. **Completado el 2026-12-14**: la web, el núcleo y el bot están listos. Al publicar, ver la sección "Al publicar".

## Qué cambió en la web

| Card | Campos |
|---|---|
| 1. Empresa | Empresa escogida (y los datos del asesor) |
| 2. Datos del cliente | Nombre / Empresa, RUC / CI, Dirección, **Teléfono** (opcional, nuevo), Correo electrónico (opcional) |
| 3. Detalle | **Fecha de emisión** y **Válida hasta** (ahora se pueden cambiar), Forma de pago |
| 4. Productos | Igual que antes |
| 5. Observación y condiciones | Observaciones, **Términos y condiciones** (opcional, nuevo; los escribe el vendedor) |

## Qué ya está hecho en el núcleo (no repetir)

- `armarCotizacion()` (`nucleo/src/domain/cotizacion.ts`) acepta, todos opcionales:
  - `cliente.telefono`
  - `terminos` (máximo `LARGO_MAXIMO_TERMINOS` = 1500 caracteres)
  - `fechaEmision` (si falta, es `fecha`) y `validaHasta` (si falta, emisión + días de validez de la empresa)
- `esTelefonoValido()` en `nucleo/src/domain/validaciones.ts`: de 7 a 15 dígitos; acepta espacios, guiones, paréntesis y `+`.
- El PDF ya muestra el teléfono del cliente, las fechas y los términos (debajo de las observaciones), solo si hay. El título "Observación" pasó a **"Observaciones"**, también en los PDF del bot.
- `CotizacionLista.fecha` es el momento en que se generó (pie del PDF y orden del historial); `fechaEmision` es la fecha que se muestra como emisión.
- El historial (`nucleo/src/domain/historial.ts`) tiene `fechaEmision`, `terminos` y `cliente.telefono`. Son opcionales en el tipo porque las cotizaciones antiguas no los traen.

Antes de estas tareas el bot funcionaba igual que siempre: no pedía estos datos, y sus PDF salían con la fecha del día y sin teléfono ni términos.

## Tareas

### 1. Teléfono del cliente (`bot/conversacion.ts`)

- [x] Agregar `telefono?: string` a `Borrador.cliente` y a `DatosClienteBot`.
- [x] `interpretarCliente()`: reconocer el teléfono dentro del mismo mensaje de los datos del cliente, con etiqueta ("Teléfono:", "Tel:", "Telf:", "Celular:", "Cel:") o sin ella.
- [x] **Cuidado: un celular (`0991234567`) tiene 10 dígitos, igual que una cédula.** Hoy, si llegan dos números de 10 dígitos, el segundo se pierde. Regla propuesta:
  - Con etiqueta, manda la etiqueta.
  - Sin etiqueta, si hay dos números, la identificación es el que pasa `validarIdentificacion()`; si pasan los dos, el primero. El otro es el teléfono.
  - Con un solo número, sigue siendo la identificación (para no aceptar un teléfono como cédula, se valida igual que hoy).
  - Un número corto (7 a 9 dígitos) o que empieza con `+` es teléfono, no parte de la dirección.
- [x] Validarlo con `esTelefonoValido()`. Si está mal, pedir todos los datos otra vez, como con el correo.
- [x] `preguntaSiguiente('cliente')`: agregar la línea "Teléfono (si no tiene, no lo escribas)" y ponerlo en el ejemplo, con un número ficticio.
- [x] `resumen()`: mostrar el teléfono si hay.

### 2. Términos y condiciones (`bot/conversacion.ts`)

- [x] Agregar `terminos?: string` al `Borrador` y el paso `'terminos'` al tipo `Paso`, a `PASOS_TEXTO_LIBRE` y a `preguntaSiguiente()`.
- [x] Lugar propuesto: **observación → términos → forma de pago**. Son opcionales: *NO* los salta (palabras como las de `PALABRAS_SIN_OBSERVACION`, más "sin términos" y "sin condiciones").
- [x] Limpiar con `limpiarTexto(mensaje, LARGO_MAXIMO_TERMINOS)` y avisar si se pasa del máximo, igual que en la observación.
- [x] La pregunta de la observación hoy pone "condiciones del trabajo" como ejemplo: cambiarlo para que no se confunda con los términos.
- [x] `resumen()`: mostrarlos si hay.

### 3. Fecha de emisión y validez

- [x] **Confirmar con el usuario** si el bot debe preguntarlas. **Decisión (2026-12-14): no las pregunta, pero se pueden cambiar desde el resumen con la palabra *FECHAS*.** Propuesta original: no preguntarlas, para no alargar la conversación; usar hoy y los días de validez de la empresa (lo que ya hace) y mostrar "Válida hasta" en el resumen.
- [x] Si se deben poder cambiar: aceptar `dd/mm/aaaa`, en hora de Ecuador, y no permitir una validez anterior a la emisión. La regla ya está en la web (`web/src/features/cotizacion/fechas.ts`); como el bot no puede importar de `web/`, se movió a `nucleo/src/domain/fechas.ts`.

### 4. Generar la cotización (`bot/cotizar.ts`)

- [x] `generarCotizacion()` copia los campos del cliente uno por uno: pasar también `telefono`, y `terminos` a `armarCotizacion()`.

### 5. Guardar en el historial (`bot/almacen.ts`) — obligatorio

Sin esto, el PDF saldría con los datos nuevos pero el historial los perdería.

- [x] Agregar a `COLUMNAS_NUEVAS`: `cliente_telefono TEXT`, `terminos TEXT` y `fecha_emision TEXT`. `ampliarTabla()` las agrega sola a una base que ya existe; no borrar ni recrear tablas.
- [x] Agregarlas a `FilaCotizacion`, al `INSERT` (`insertarCotizacion`: columnas, signos `?` y valores en el mismo orden) y a lo que devuelve `leerCotizacion()`.
- [x] Las cotizaciones de la web no necesitan cambios aquí: se guardan completas en JSON (`cotizaciones_web`).

### 6. Pruebas y documentos

- [x] `bot/servidor.test.ts`: cédula y celular en el mismo mensaje (en los dos órdenes, con y sin etiqueta), teléfono mal escrito, cliente sin teléfono, términos escritos y saltados, y un borrador guardado antes de este cambio.
- [x] `bot/historial.test.ts`: agregar teléfono, términos y una fecha de emisión distinta a la cotización de prueba (`lista()`). La prueba "el detalle permite volver a armar la misma hoja" falla si falta alguna columna.
- [x] Probar con `pnpm bot:probar` y revisar el PDF en `bot/datos/pdfs`.
- [x] Actualizar `bot/README.md` ("Cómo conversa"), MEMORY.md y PLAN.md.
- [x] `pnpm lint`, `pnpm test` y `pnpm build` sin errores. No usar datos reales de clientes.

## Al publicar

**Reiniciar el bot antes de publicar la web nueva**, aunque todavía no se hayan hecho estas tareas. El servidor del bot recibe el historial de la web: con el código viejo acepta las cotizaciones, pero descarta sin avisar el teléfono, los términos y la fecha de emisión.

## Listo cuando

Una cotización hecha por el bot con teléfono y términos muestra lo mismo en el resumen, en el PDF y al abrirla desde el Historial de la página web; y un vendedor que no los escribe puede terminar igual que hoy.
