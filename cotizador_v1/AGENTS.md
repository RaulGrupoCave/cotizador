# AGENTS.md — Cotizador v1 (Grupo Cave)

Lineamientos para cualquier agente (Claude, Codex, Copilot, etc.) o persona que trabaje en este repositorio.
Antes de empezar, leer también [PLAN.md](PLAN.md) (qué se va a hacer y en qué orden) y [MEMORY.md](MEMORY.md) (hechos y decisiones que siempre hay que tener presentes).

## 1. Qué es este proyecto

Aplicación web para **generar cotizaciones en PDF**. Un usuario:

1. **Escoge la empresa** que emite la cotización. Son 4: **Duocell, DuoPrint, Positronics y TechLed**; cada una tiene su propio logo, datos, color y lista de precios.
2. **Ingresa los datos del cliente**: nombre / razón social, cédula o RUC, dirección y correo (opcional).
3. **Agrega los productos o servicios** a cotizar, tomados de la lista de precios de la empresa escogida (cantidad y una **descripción opcional por producto**) y, para clientes especiales, el **precio especial total a cobrar** — nunca un % de descuento.
4. **Ingresa sus datos de asesor** (nombre, correo, teléfono), la forma de pago y una **observación** general opcional; el asesor se recuerda en el dispositivo.
5. **Revisa la previsualización y genera/descarga/comparte el PDF** de la cotización con los datos y precios de esa empresa.

Además hay un **bot de WhatsApp** (`servidor/`) que arma la misma cotización conversando paso a paso y envía **el mismo PDF**. Detalle en [PLAN_CHATWOOT.md](PLAN_CHATWOOT.md) y MEMORY.md.

La app debe poder **instalarse como ícono en la pantalla de inicio del celular** (PWA) y usarse desde ahí como si fuera una app nativa. El uso principal es desde el teléfono.

Esta es la **versión 1 (v1)**: el objetivo es que funcione de punta a punta de forma simple. Nada de sobre-ingeniería.

## 2. Stack técnico

| Área | Elección |
|---|---|
| Build / dev server | Vite 8 |
| UI | React 19 + TypeScript (React Compiler activado vía Babel) |
| Gestor de paquetes | **pnpm** (no usar npm ni yarn; existe `pnpm-lock.yaml`) |
| PWA | `vite-plugin-pwa` (manifest + service worker) |
| PDF | `jsPDF` + `jspdf-autotable`, en el navegador y cargado bajo demanda (`src/features/pdf/`) |
| Persistencia v1 | App: local en el dispositivo (IndexedDB / localStorage), sin backend |
| Bot de WhatsApp | `servidor/`: Node 24 + `tsx`, `node:http`, SQLite (`node:sqlite`); canal Meta directo o Chatwoot |
| Lint | ESLint (`pnpm lint`) |

Comandos:

```powershell
pnpm install
pnpm dev
pnpm build
pnpm lint
pnpm test
pnpm preview
pnpm servidor      # bot de WhatsApp (necesita servidor/.env)
pnpm bot:probar    # simulador del bot en la consola
```

## 3. Estructura de carpetas (objetivo)

```
src/
  main.tsx               # entrada
  App.tsx                # rutas / flujo de pasos
  config/
    empresas.ts          # catálogo de empresas emisoras (datos, web, logo, colores, validez)
    condiciones.ts       # forma de pago por defecto
    impuestos.ts         # % de IVA
    precios/             # listas/lista_producto_<empresa>.csv (una por empresa, la usan la app y el bot) + leerLista.ts
  domain/
    tipos.ts             # tipos: Empresa, Cliente, Ejecutivo, ItemCotizacion, Cotizacion, CotizacionLista
    calculos.ts          # subtotal, descuentos, IVA, total (funciones puras)
    cotizacion.ts        # armarCotizacion(): cotización final (app y bot)
    hoja.ts              # textos de la hoja compartidos por la previsualización y el PDF
    formato.ts           # fechas (hora de Ecuador), cantidades, nombres de archivo
    validaciones.ts      # cédula / RUC Ecuador, correo, datos del asesor
  features/
    empresa/             # pantalla de selección de empresa
    cliente/             # card 1: datos del cliente
    items/               # card 2: selección de productos y cantidades
    asesor/              # card 3: asesor, forma de pago y descripción
    cotizacion/          # pantalla, previsualización (HojaCotizacion) y vista final
    pdf/                 # plantilla (generarPdf.ts) y compartir
    historial/           # cotizaciones guardadas en el dispositivo
  storage/               # acceso a IndexedDB/localStorage
  components/            # componentes UI reutilizables (solo .tsx, sin CSS)
  styles/                # TODOS los estilos, agrupados (ver §4 "Estilos")
    main.css             # punto de entrada: importa todo en orden
    base/                # variables.css (colores, radios), globales.css (reset, layout)
    componentes/         # botones, card, campo, input-dinero, mensajes, logo-empresa
    empresa/             # pantalla de selección de empresa
    cotizacion/          # pantalla de cotización (barra) y previsualización
    items/               # buscador, productos agregados, resumen de precios
public/
  icons/                 # íconos PWA (192, 512, maskable, apple-touch-icon)
  logos/                 # <id>.png: logo de cada empresa, PNG sin fondo
servidor/                # bot de WhatsApp (conversación, canales, SQLite); usa src/config, src/domain y src/features/pdf
  .env.example           # variables: canales, EJECUTIVO_* (asesor de las cotizaciones del bot)
```

## 4. Reglas de trabajo

### Generales
- **Idioma**: la interfaz, los textos del PDF, los comentarios y los nombres de dominio van en **español** (ej. `Cotizacion`, `cliente.direccion`). Código de infraestructura genérico puede ir en inglés.
- **Mobile first**: diseñar primero para pantallas de ~360–430 px de ancho. Botones y campos grandes (mín. 44 px de alto), teclado adecuado en cada input (`inputMode="numeric"` para cédula/RUC/teléfono, `type="email"` para correo).
- Mantener el alcance de v1. Si algo no está en [PLAN.md](PLAN.md), proponerlo antes de implementarlo.
- Cambios pequeños y enfocados. No reescribir archivos que no tienen que ver con la tarea.
- Antes de dar algo por terminado: `pnpm lint`, `pnpm test` y `pnpm build` deben pasar sin errores.

### Estilos
- **Todos los CSS viven en `src/styles/`**. Ni `src/components/` ni `src/features/` deben tener archivos `.css`, y los componentes **no importan CSS**.
- `src/styles/main.css` es el único CSS que se importa (en `src/main.tsx`) y hace `@import` de los demás en orden: base → componentes → pantallas.
- Agrupar por la misma área que el código: estilos de algo en `src/features/items/` van en `src/styles/items/`; de un componente reutilizable, en `src/styles/componentes/`.
- Archivo nuevo de estilos = crearlo en su grupo y agregar su `@import` en `main.css`.
- Colores y medidas siempre con las variables de `base/variables.css`; el color de la empresa llega como `--color-empresa`.

### Empresas y precios
- **Nunca** escribir datos de una empresa (nombre, RUC, logo, precios) directamente en componentes ni en el bot. Todo sale de `src/config/empresas.ts` y de las listas CSV de `src/config/precios/listas/`.
- Agregar una empresa nueva debe ser: agregar su entrada en la configuración + su lista de precios + su logo. Sin tocar la lógica.
- La empresa seleccionada determina: encabezado y logo del PDF, lista de precios disponible, colores del PDF, días de validez, condiciones/notas al pie y numeración de la cotización.
- Logos: PNG **sin fondo**, recortados al borde del dibujo, en `public/logos/<id>.png` (el logo ya trae el nombre de la empresa).

### Dinero y cálculos
- Toda la lógica de cálculo vive en `src/domain/calculos.ts` como **funciones puras** y testeables.
- Trabajar los montos en **centavos (enteros)** para evitar errores de punto flotante; formatear a dólares solo al mostrar.
- Moneda: **USD**. Formato: `$1.234,56` o `$1,234.56` — usar un solo formateador centralizado (`Intl.NumberFormat('es-EC', { style: 'currency', currency: 'USD' })`).
- El porcentaje de IVA es configurable (`src/config/impuestos.ts`), no quemado en los componentes.
- Descuentos: el usuario escribe el **precio especial total** (sin IVA) que se va a cobrar por toda la cotización; el descuento ($ y %) es la diferencia con el precio normal y se aplica **antes del IVA**. No hay precio especial por producto. No agregar inputs de porcentaje.

### Datos del cliente
- Validar **cédula ecuatoriana** (10 dígitos, algoritmo módulo 10) y **RUC** (13 dígitos, persona natural / sociedad privada / pública). Se acepta "Consumidor final" (`9999999999999`). Pasaporte: pendiente si el negocio lo pide.
- Los datos personales de clientes **no se envían a ningún servidor externo** desde la app; se quedan en el dispositivo. Excepción aprobada: el bot de WhatsApp los procesa en su propio servidor.
- Los datos del asesor no van en el código: en la app los escribe el asesor (se guardan en el dispositivo) y en el bot salen de `EJECUTIVO_*` en `servidor/.env`.
- No registrar datos personales en `console.log`.

### PDF
- Un solo componente/plantilla de PDF parametrizado por empresa, **el mismo para la app y el bot**; no duplicar plantillas por empresa ni por canal.
- El diseño copia el de las cotizaciones del sistema del grupo. Orden del PDF:
  1. Logo a la izquierda y, **a su derecha y a la misma altura** (alineados a la derecha): razón social, RUC, dirección, teléfono, **correo del asesor** y web.
  2. Franja **COTIZACIÓN** con el número en el color de la empresa.
  3. Cliente (nombre, RUC/cédula, dirección, correo) junto a **fecha de emisión, válida hasta, forma de pago y ejecutivo**.
  4. Tabla `# / Descripción / Cant. / P. unit. / Desc. / Subtotal`; la descripción de cada producto (si tiene) va debajo de su nombre, más pequeña y en gris.
  5. Subtotal, Descuento (solo si hay), IVA y franja **TOTAL USD**; **Observación** (si hay) y notas/condiciones si la empresa tiene.
  6. Pie: nombre, correo, teléfono y dirección del **asesor** + web de la empresa, y el nombre del cliente.
  7. Franja gris: "Cotización N° … - Generada el dd/mm/aaaa a las hh:mm" y razón social | RUC.
- Fechas y horas siempre en hora de Ecuador (`America/Guayaquil`), aunque el bot corra en otro servidor.
- Nombre del archivo: `Cotizacion-<EMPRESA>-<NUMERO>-<CLIENTE>.pdf` (sin espacios ni tildes).
- Botones de la vista final: **Enviar por WhatsApp**, **Descargar PDF**, **Enviar por correo**. En celular, WhatsApp y correo usan el menú Compartir (Web Share API) con el PDF adjunto; en computadora, descargan el PDF y abren WhatsApp Web / `mailto:` con el mensaje (`src/features/pdf/compartir.ts`).
- El PDF usa fuentes estándar: evitar caracteres fuera de Latin-1 (ej. `−`, `•`); `seguro()` en `generarPdf.ts` los reemplaza.
- La previsualización (`HojaCotizacion.tsx`) y el PDF deben mostrar lo mismo: si cambias uno, cambia el otro. Los textos comunes salen de `src/domain/hoja.ts`.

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
