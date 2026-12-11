# MEMORY_historial.md — Cotizador

Historia y decisiones viejas sacadas de [MEMORY.md](MEMORY.md) el 2026-12-11 para que no se carguen en cada sesión. Leer solo si la tarea lo necesita.

## Decisiones viejas o ya superadas

| Fecha | Decisión |
|---|---|
| 2026-12-07 | ~~Las empresas emisoras son dos: DuoPrint y TechLed.~~ Reemplazado el 2026-12-10: son **cuatro** (ver abajo). |

## Bot de WhatsApp: por qué no se pudo probar con Chatwoot Cloud (2026-12-08)

- **Qué se hizo:** se creó el Agent Bot **Cotizador** en Chatwoot Cloud (cuenta 201551, Ajustes → Bots), se expuso el servidor local con un túnel de Cloudflare y se asignó el bot a la bandeja **Raume WhatsApp** (+593 98 573 6875).
- **Qué funcionó:** los mensajes de WhatsApp sí llegaban: Meta → Chatwoot → webhook del bot → el bot los procesaba.
- **Qué falló:** al responder, la API de Chatwoot devolvía **403 `API access is not enabled for this account`**. El token del bot era válido; lo que estaba bloqueado era la cuenta. Tampoco se pudo pasar la conversación a un asesor, porque eso también usa la API.
- **Causa:** **Chatwoot Cloud no habilita la API en cuentas sin plan activo.** La cuenta estaba sin plan: Ajustes → Facturación decía "Tu cuenta de facturación está siendo configurada". No es un error del código.
- **Riesgo que se evitó:** con el bot asignado, las conversaciones nuevas de clientes reales quedaban en "Pendientes" sin respuesta. Por eso el bot se **desconectó** de la bandeja Raume WhatsApp; el bot "Cotizador" sigue creado en Chatwoot pero sin bandeja.
- **Decisión del usuario:** conectar el bot **directo a la WhatsApp Cloud API de Meta**, sin Chatwoot. Así se probó con éxito el mismo día usando el número de prueba de Meta (+1 555 158 4194), con un webhook solo para ese número. El webhook de la app de Meta "PRUEBA AUTOMATICA" sigue apuntando a Chatwoot para el número de Raume: **no cambiarlo** sin decidirlo.
- **Para volver a Chatwoot:** activar un plan de pago en Chatwoot Cloud o pedir a su soporte que habilite la API, o instalar Chatwoot en un servidor propio. No hay que cambiar código: el canal Chatwoot sigue en `bot/` y se activa con `CHATWOOT_URL`.

## App de cotizaciones en producción (automatix.com.ec/cotizaciones), revisada el 2026-12-09

Sistema PHP aparte (no es este repo) que ya usa el grupo, con productos reales. Se revisó con la sesión del usuario, solo leyendo:
- **4 empresas** (Duocell, Duoprint, Positronics, Tech Led).
- **API de productos:** `api/buscar.php?tipo=productos&q=` devuelve JSON `id, codigo, nombre, descripcion, precio`. Solo funciona con la sesión del navegador (401 sin ella), devuelve máximo 15 resultados y no dice empresa, unidad ni IVA. No hay búsqueda de clientes (`tipo=clientes` devuelve una lista vacía).
- **Cotización nueva:** formulario POST multipart a `cotizacion_nueva.php`. El cliente se escribe a mano (nombre, ruc, dirección, teléfono, email). Cada ítem lleva descripción, detalle, cantidad, precio, descuento % y precio especial. También forma de pago, fechas de emisión y validez, IVA, observaciones, términos, fotos y documentos.
- **Conclusión:** no hay una API que el bot pueda usar sin la contraseña de una persona. Para conectarlos hace falta una API con clave en el sistema PHP. Plan en `plan-api-automatix.md`.
- **Descartado:** que el bot entre con el usuario y contraseña de una persona y llene el formulario web. Se rompe con cualquier cambio en la página y obliga a guardar una contraseña real.
- **Diferencias con este proyecto:**
  - El sistema tiene descuento % y precio especial **por producto**. Aquí el precio especial es sobre el total (app) y el bot no da descuentos.
  - La numeración la lleva el sistema (`DUO-0088`…); aquí es propia (`DP-000001`, `DP-W-000001`).
- **Problemas de seguridad vistos de paso** (avisar a quien mantiene el sistema):
  - La búsqueda de productos mete `p.nombre` en la página con `innerHTML` sin escaparlo (posible XSS).
  - `q=%%` se pasa al `LIKE` sin escapar.
  - No se vio un token CSRF en el formulario de cotización.
- **Credenciales:** el usuario escribió su contraseña de producción en el chat del 2026-12-09. Se le recomendó cambiarla. **Nunca** guardar credenciales en este repo ni en la memoria.
- **Lista de productos extraída el 2026-12-10**: **92 productos**, todos con código `GD-xxx`, sacados con el buscador del propio formulario. El buscador no dice a qué empresa pertenece cada producto (parece un solo catálogo para las 4 empresas). Faltan los IDs 17, 38, 62–64, 82, 92, 97 y 99–102 (probablemente borrados o inactivos). Las descripciones muy largas de mantenimiento quedaron resumidas.
- **Al revisar el sistema:** no probar rutas adivinadas (el sistema de permisos lo bloquea como acceso no autorizado). Solo usar lo que la app muestra o lo que diga quien la mantiene.
