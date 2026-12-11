# Bots de WhatsApp — Grupo Cave

Dos proyectos **independientes** que atienden por WhatsApp a través de Chatwoot. Están en el mismo repositorio porque son del mismo tema, pero **no comparten código**: un cambio en uno no afecta al otro.

```
bots_whatsapp/
├── cotizador/          Cotizador interno: página web + bot para vendedores (v1 lista para desplegar)
│   ├── web/            Página de cotización (React + Vite)
│   ├── bot/            Bot de WhatsApp: el vendedor pide la cotización y recibe el PDF
│   └── nucleo/         Lo que comparten la página y el bot: empresas, precios, cálculos, plantilla del PDF, logos
├── soporte_tecnico/    Bot de soporte técnico para pantallas de publicidad (en construcción)
│   ├── bot/            Bot de primera respuesta (Chatwoot + Supabase)
│   ├── contenido/      Artículos de la base de conocimiento
│   ├── supabase/       Esquema y datos de la base
│   └── soporte_tecnico/  Plantilla Vite reservada para el futuro panel
└── chatwoot_local/     Chatwoot en Docker para probar los dos bots en esta PC
```

## Cotizador

Los empleados que venden arman una cotización en la página o escribiendo al bot por WhatsApp, y reciben un **PDF** para compartir con su cliente. Las 4 empresas del grupo (Duocell, DuoPrint, Positronics, TechLed) tienen su logo, datos y lista de precios.

Comandos desde `cotizador/` (pnpm):

```powershell
pnpm install
```

```powershell
pnpm dev
```

```powershell
pnpm servidor
```

```powershell
pnpm test
```

Lineamientos: [cotizador/AGENTS.md](cotizador/AGENTS.md) · Plan: [cotizador/PLAN.md](cotizador/PLAN.md) · Decisiones: [cotizador/MEMORY.md](cotizador/MEMORY.md) · Bot: [cotizador/bot/README.md](cotizador/bot/README.md)

## Soporte técnico

Cuando un cliente escribe por un problema con una pantalla publicitaria o con la plataforma que las administra, el bot contesta con la solución guardada en Supabase y pasa la conversación a un asesor en Chatwoot cuando hace falta.

Comandos desde `soporte_tecnico/bot/`:

```powershell
pnpm install
```

```powershell
pnpm bot:dev
```

```powershell
pnpm test
```

Lineamientos: [soporte_tecnico/AGENTS.md](soporte_tecnico/AGENTS.md) · Plan: [soporte_tecnico/PLAN.md](soporte_tecnico/PLAN.md) · Decisiones: [soporte_tecnico/MEMORY.md](soporte_tecnico/MEMORY.md)

## Chatwoot local

Para probar los bots con WhatsApp sin un servidor. Ver [chatwoot_local/README.md](chatwoot_local/README.md).

```powershell
cd chatwoot_local
```

```powershell
docker compose up -d
```

## Claves

Cada parte tiene su `.env` (fuera de git) y un `.env.example` con las variables que necesita:

- `cotizador/bot/.env`
- `soporte_tecnico/bot/.env`
- `chatwoot_local/.env`

Nunca subir claves, `.env` ni datos reales de clientes.
