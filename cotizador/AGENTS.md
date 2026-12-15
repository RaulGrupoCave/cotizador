# AGENTS.md — Cotizador v1 (Grupo Cave)

Lineamientos para cualquier agente (Claude, Codex, Copilot, etc.) o persona que trabaje en este repositorio.
Leer siempre [MEMORY.md](MEMORY.md) (hechos y decisiones que siempre hay que tener presentes). [PLAN.md](PLAN.md) (qué se va a hacer y en qué orden) se lee cuando la tarea toca una fase del plan o hay que marcar una casilla.

## 1. Qué es este proyecto

Aplicación web para **generar cotizaciones en PDF**. Un usuario:

1. **Escoge la empresa** que emite la cotización. Son 4: **Duocell, DuoPrint, Positronics y TechLed**; cada una tiene su propio logo, datos, color y lista de precios.
2. **Ingresa los datos del cliente**: nombre / razón social, cédula o RUC, dirección, teléfono y correo (estos dos opcionales).
3. **Agrega los productos o servicios** a cotizar, tomados de la lista de precios de la empresa escogida (cantidad y una **descripción opcional por producto**), **observaciones** y **términos y condiciones** opcionales y, para clientes especiales, el **precio especial total a cobrar** — nunca un % de descuento.
4. **Ingresa sus datos de asesor** (nombre, correo, teléfono), que se recuerdan en el dispositivo, y el detalle: fecha de emisión, validez y forma de pago.
5. **Revisa la previsualización y genera/descarga/comparte el PDF** de la cotización con los datos y precios de esa empresa.

Además hay un **bot de WhatsApp** (`bot/`) que arma la misma cotización conversando paso a paso y envía **el mismo PDF**. Lo usan **solo los vendedores** del grupo; una persona revisa las conversaciones en Chatwoot e interviene si hace falta. Detalle en [PLAN_CHATWOOT.md](PLAN_CHATWOOT.md) y MEMORY.md.

La app debe poder **instalarse como ícono en la pantalla de inicio del celular** (PWA) y usarse desde ahí como si fuera una app nativa. El uso principal es desde el teléfono.

Esta es la **versión 1 (v1)**: el objetivo es que funcione de punta a punta de forma simple. Nada de sobre-ingeniería.

**Estado (2026-12-14): en camino a producción** (PLAN.md, Fase 7), con las cuentas de la empresa. Ver las reglas en §4 "Producción e historial".

## 2. Stack técnico

| Área | Elección |
|---|---|
| Build / dev server | Vite 8 |
| UI | React 19 + TypeScript (React Compiler activado vía Babel) |
| Gestor de paquetes | **pnpm** (no usar npm ni yarn; existe `pnpm-lock.yaml`) |
| PWA | `vite-plugin-pwa` (manifest + service worker) |
| PDF | `jsPDF` + `jspdf-autotable`, plantilla en `nucleo/src/pdf/`; en la web se carga bajo demanda |
| Persistencia v1 | App: local en el dispositivo (localStorage); el historial de cotizaciones va al servidor del bot (`/api/cotizaciones`) |
| Bot de WhatsApp | `bot/`: Node 24 + `tsx`, `node:http`, SQLite (`node:sqlite`), IA con `@anthropic-ai/sdk`. Producción: por **Chatwoot propio**; el canal Meta directo queda en el código como alternativa |
| Lint | ESLint (`pnpm lint`) |

Comandos (desde la carpeta `cotizador/`):

```powershell
pnpm install
pnpm dev
pnpm build
pnpm lint
pnpm test
pnpm preview
pnpm servidor      # bot de WhatsApp (necesita bot/.env)
pnpm bot:probar    # simulador del bot en la consola
pnpm bot:probar-ia # mide la IA real con mensajes inventados (gasta saldo)
pnpm bot:conectar-meta <url>  # apunta el webhook de un número de Meta al bot
```

## 3. Estructura de carpetas

`cotizador/` es un **workspace de pnpm** con tres partes. La web y el bot **no se importan entre sí**: todo lo que comparten está en `nucleo/` y se importa como `@cotizador/nucleo/<ruta>` (ej. `@cotizador/nucleo/domain/tipos`), nunca con rutas relativas entre carpetas.

```
cotizador/
  package.json           # comandos para todo (pnpm dev, test, lint, build, servidor…) + herramientas comunes
  pnpm-workspace.yaml    # web, bot, nucleo
  nucleo/                # @cotizador/nucleo — lo que comparten la página y el bot
    src/
      config/
        empresas.ts      # catálogo de empresas emisoras (datos, web, logo, colores, validez)
        condiciones.ts   # formas de pago que se pueden escoger (web y bot)
        impuestos.ts     # % de IVA
        precios/         # listas/lista_producto_<empresa>.csv (una por empresa) + leerLista.ts
        presentaciones/  # presentaciones.json (links de Canva que manda el bot; títulos y ciudades los edita el usuario) + leerPresentaciones.ts
      domain/
        tipos.ts         # tipos: Empresa, Cliente, Ejecutivo, ItemCotizacion, Cotizacion, CotizacionLista
        calculos.ts      # subtotal, descuentos, IVA, total (funciones puras)
        cotizacion.ts    # armarCotizacion(): cotización final (app y bot)
        historial.ts     # tipos y validación del historial común (bot y web)
        hoja.ts          # textos de la hoja compartidos por la previsualización y el PDF
        fechas.ts        # fecha de emisión y validez que cambia el vendedor (web y bot)
        formato.ts       # fechas (hora de Ecuador), cantidades, nombres de archivo
        validaciones.ts  # cédula / RUC Ecuador, correo, datos del asesor
        buscar.ts        # normalizar texto y filtrar productos (buscador de la web y bot)
      pdf/
        generarPdf.ts    # plantilla única del PDF (navegador y Node)
      disco.ts           # solo Node: carpetas de las listas y de public/, leer una lista del disco
    public/
      logos/             # <id>.png: logo de cada empresa, PNG sin fondo (la web los sirve en /logos/)
  web/                   # @cotizador/web — página de cotización (React + Vite)
    vite.config.ts       # incluye el plugin que sirve nucleo/public/ como si fuera web/public/
    public/              # favicon (y en v2 los íconos PWA)
    src/
      main.tsx           # entrada
      App.tsx            # flujo de pasos
      config/precios.ts  # carga las listas CSV del núcleo con import.meta.glob (Vite)
      features/
        empresa/         # pantalla de selección de empresa y card 1 (empresa escogida)
        asesor/          # datos del asesor, dentro del card 1
        cliente/         # card 2: datos del cliente
        items/           # card 4: buscador, productos y cantidades (entradas.ts)
        cotizacion/      # pantalla, card 3 (detalle: fechas y forma de pago), card 5 (observaciones y términos), previsualización (HojaCotizacion) y vista final
        pdf/             # AccionesEntrega y compartir.ts: descargar / WhatsApp / correo
        historial/       # lista y detalle de las cotizaciones del bot y de la web
        navegacion/      # panel lateral: Nueva cotización / Historial
      storage/           # localStorage (numeración, preferencias) e historial.ts (API del historial y pendientes de subir)
      components/        # componentes UI reutilizables (solo .tsx, sin CSS)
      styles/            # TODOS los estilos, agrupados (ver §4 "Estilos")
        main.css         # punto de entrada: importa todo en orden
        base/            # variables.css (colores, radios), globales.css (reset, layout)
        componentes/     # botones, card, campo, input-dinero, mensajes, logo-empresa
        empresa/         # pantalla de selección de empresa
        cotizacion/      # pantalla de cotización (barra) y previsualización
        items/           # buscador, productos agregados, resumen de precios
        navegacion/      # panel lateral y menú de celular
        historial/       # lista y detalle del historial
  bot/                   # @cotizador/bot — bot de WhatsApp (conversación, canales, SQLite)
    .env.example         # variables: canales, EJECUTIVO_* (teléfono del asesor en el PDF)
    Dockerfile           # se construye desde cotizador/: docker build -f bot/Dockerfile .
    datos/               # SQLite y PDFs de prueba (fuera de git)
```

## 4. Reglas de trabajo

### Generales
- **Idioma**: la interfaz, los textos del PDF, los comentarios y los nombres de dominio van en **español** (ej. `Cotizacion`, `cliente.direccion`). Código de infraestructura genérico puede ir en inglés.
- **Mobile first**: diseñar primero para pantallas de ~360–430 px de ancho. Botones y campos grandes (mín. 44 px de alto), teclado adecuado en cada input (`inputMode="numeric"` para cédula/RUC/teléfono, `type="email"` para correo).
- Mantener el alcance de v1. Si algo no está en [PLAN.md](PLAN.md), proponerlo antes de implementarlo.
- Cambios pequeños y enfocados. No reescribir archivos que no tienen que ver con la tarea.
- Antes de dar algo por terminado: `pnpm lint`, `pnpm test` y `pnpm build` deben pasar sin errores.

### Producción e historial
- **Historial obligatorio:** siempre se tiene que poder revisar **qué hizo el bot y para quién**. Ningún cambio puede quitar o saltarse ese historial. Tiene dos partes:
  - **Conversaciones completas** (mensajes, PDF enviados e intervenciones de personas): en Chatwoot.
  - **Registro de cotizaciones** del bot (SQLite): número, fecha, empresa, vendedor, cliente, productos, totales y conversación de Chatwoot.
- **Acceso fácil:** el historial se consulta desde una pantalla (sección Historial de la página web: bot y web juntos), sin entrar al servidor ni usar comandos.
- **Intervención humana:** una persona puede leer cualquier conversación y responder desde Chatwoot. Mientras la atiende una persona, el bot no responde en esa conversación.
- **No borrar** conversaciones ni registros, y respaldarlos a diario (base y adjuntos de Chatwoot, y datos del bot).
- **Pruebas separadas de producción:** otro número, otro `.env` y otra base. Nunca probar con el número ni los datos de producción.
- **IA (Haiku 5.5, `bot/ia.ts` y `bot/agente.ts`):** solo ayuda a **interpretar** lo que escribe el vendedor. Productos, precios, cálculos y numeración salen siempre del código y de las listas; nunca de la IA. El vendedor confirma el resumen con *SÍ* antes del PDF, y si la IA falla el bot sigue con la interpretación por reglas.

### Estilos
- **Todos los CSS viven en `web/src/styles/`**. Ni `web/src/components/` ni `web/src/features/` deben tener archivos `.css`, y los componentes **no importan CSS**.
- `web/src/styles/main.css` es el único CSS que se importa (en `web/src/main.tsx`) y hace `@import` de los demás en orden: base → componentes → pantallas.
- Agrupar por la misma área que el código: estilos de algo en `web/src/features/items/` van en `web/src/styles/items/`; de un componente reutilizable, en `web/src/styles/componentes/`.
- Archivo nuevo de estilos = crearlo en su grupo y agregar su `@import` en `main.css`.
- Colores y medidas siempre con las variables de `base/variables.css`; el color de la empresa llega como `--color-empresa`.

### Empresas y precios
- **Nunca** escribir datos de una empresa (nombre, RUC, logo, precios) directamente en componentes ni en el bot. Todo sale de `nucleo/src/config/empresas.ts` y de las listas CSV de `nucleo/src/config/precios/listas/`.
- Agregar una empresa nueva debe ser: agregar su entrada en la configuración + su lista de precios + su logo. Sin tocar la lógica.
- La empresa seleccionada determina: encabezado y logo del PDF, lista de precios disponible, colores del PDF, días de validez, condiciones/notas al pie y numeración de la cotización.
- Logos: PNG **sin fondo**, recortados al borde del dibujo, en `nucleo/public/logos/<id>.png` (el logo ya trae el nombre de la empresa).

### Dinero y cálculos
- Toda la lógica de cálculo vive en `nucleo/src/domain/calculos.ts` como **funciones puras** y testeables.
- Trabajar los montos en **centavos (enteros)** para evitar errores de punto flotante; formatear a dólares solo al mostrar.
- Moneda: **USD**. Formato: `$1.234,56` o `$1,234.56` — usar un solo formateador centralizado (`Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' })`).
- El porcentaje de IVA es configurable (`nucleo/src/config/impuestos.ts`), no quemado en los componentes.
- Descuentos: el usuario escribe el **precio especial total** (sin IVA) que se va a cobrar por toda la cotización; el descuento ($ y %) es la diferencia con el precio normal y se aplica **antes del IVA**. No hay precio especial por producto. No agregar inputs de porcentaje.

### Datos del cliente
- Validar **cédula ecuatoriana** (10 dígitos, algoritmo módulo 10) y **RUC** (13 dígitos, persona natural / sociedad privada / pública). Se acepta "Consumidor final" (`9999999999999`). Pasaporte: pendiente si el negocio lo pide.
- Los datos personales de clientes **no se envían a ningún servidor externo**. La app solo los manda al **servidor propio** (historial común, protegido con `CLAVE_HISTORIAL`). Excepción aprobada: el bot de WhatsApp los procesa y los guarda (historial) en el servidor propio, junto con Chatwoot. A la IA (Anthropic) solo le llegan el nombre y la dirección, si van en el mensaje; cédula/RUC, teléfonos y correos se tapan antes (`taparDatos()`). Enviar algo más necesita aprobación aparte.
- Los datos del asesor no van en el código: en la app los escribe el asesor (se guardan en el dispositivo) y en el bot salen de `EJECUTIVO_*` en `bot/.env`.
- No registrar datos personales en `console.log` ni en los logs del servidor: el historial va en la base de datos, no en los logs.

### PDF
- Un solo componente/plantilla de PDF parametrizado por empresa, **el mismo para la app y el bot**; no duplicar plantillas por empresa ni por canal.
- El diseño copia el de las cotizaciones del sistema del grupo. Orden del PDF:
  1. Logo a la izquierda y, **a su derecha y a la misma altura** (alineados a la derecha): razón social, RUC, dirección, teléfono, **correo del asesor** y web.
  2. Franja **COTIZACIÓN** con el número en el color de la empresa.
  3. Cliente (nombre, RUC/cédula, dirección, teléfono, correo) junto a **fecha de emisión, válida hasta, forma de pago y ejecutivo**.
  4. Tabla `# / Descripción / Cant. / P. unit. / Desc. / Subtotal`; la descripción de cada producto (si tiene) va debajo de su nombre, más pequeña y en gris.
  5. Subtotal, Descuento (solo si hay), IVA y franja **TOTAL USD**; **Observaciones** y **Términos y condiciones** (si hay) y notas/condiciones si la empresa tiene.
  6. Pie: nombre, correo, teléfono y dirección del **asesor** + web de la empresa, y el nombre del cliente.
  7. Franja gris: "Cotización N° … - Generada el dd/mm/aaaa a las hh:mm" y razón social | RUC.
- Fechas y horas siempre en hora de Ecuador (`America/Guayaquil`), aunque el bot corra en otro servidor.
- Nombre del archivo: `Cotizacion-<EMPRESA>-<NUMERO>-<CLIENTE>.pdf` (sin espacios ni tildes).
- Botones de la vista final: **Enviar por WhatsApp**, **Descargar PDF**, **Enviar por correo**. En celular, WhatsApp y correo usan el menú Compartir (Web Share API) con el PDF adjunto; en computadora, descargan el PDF y abren WhatsApp Web / `mailto:` con el mensaje (`web/src/features/pdf/compartir.ts`).
- El PDF usa fuentes estándar: evitar caracteres fuera de Latin-1 (ej. `−`, `•`); `seguro()` en `generarPdf.ts` los reemplaza.
- La previsualización (`HojaCotizacion.tsx`) y el PDF deben mostrar lo mismo: si cambias uno, cambia el otro. Los textos comunes salen de `nucleo/src/domain/hoja.ts`.

### PWA
- Mantener `manifest` con `name`, `short_name`, `icons` (192, 512, maskable), `display: "standalone"`, `theme_color`, `background_color`, `start_url`.
- Incluir `apple-touch-icon` y metas para iOS (Safari no usa todo el manifest).
- La app debe abrir y funcionar **sin conexión** después de la primera carga.

### Git
- Rama principal: `main`. Commits en español, descriptivos y pequeños.
- No subir secretos, `.env`, ni datos reales de clientes.

## 5. Documentos del proyecto

- [PLAN.md](PLAN.md): fases, tareas y criterios de aceptación de la v1. **Actualizar las casillas** al completar tareas.
- [MEMORY.md](MEMORY.md): decisiones tomadas, supuestos, pendientes por confirmar con el negocio. **Agregar ahí** toda decisión nueva que otros agentes deban conocer.
