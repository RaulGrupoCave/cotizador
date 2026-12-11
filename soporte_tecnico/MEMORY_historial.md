# MEMORY_historial.md — Soporte técnico

Historia y decisiones viejas sacadas de [MEMORY.md](MEMORY.md) el 2026-12-11 para que no se carguen en cada sesión. Leer solo si la tarea lo necesita.

## Decisiones viejas o ya superadas

| Fecha | Decisión |
|---|---|
| 2026-12-09 | **Supabase real revisado** (`pnpm probar:supabase`, solo lectura): `public` no tiene tablas y `soporte` no existe. No hay tablas de clientes ni pantallas: el grupo C se crea en la Fase 5. |
| 2026-12-09 | **Migraciones de la Fase 1 escritas** en `supabase/migrations/` (4 archivos) y seed de ejemplo en `supabase/seed/01_ejemplo.sql`. Probadas en un Postgres 18 local temporal (también con `supabase db push --db-url` local). Aplicadas después por el usuario (ver más abajo). |
| 2026-12-09 | Seed 03 enviado a Supabase por el usuario. En remoto hay 5 artículos publicados. |
| 2026-12-09 | Seed 04 (configuración) enviado a Supabase por el usuario; el remoto está al día. |
| 2026-12-09 | **Cómo probar contra una copia local sin `supabase start`**: Postgres 18 temporal (`initdb` en una carpeta temporal, con el esquema `extensions` y los roles `anon`, `authenticated`, `service_role`), `supabase db push --db-url "…?sslmode=disable" --include-seed`, la imagen `public.ecr.aws/supabase/postgrest` (ya está en Docker) apuntando a `host.docker.internal`, y un proxy que quite `/rest/v1`. En esa copia hay que dar `grant usage on schema extensions to service_role`; si no, `buscar_articulos` falla con "function similarity does not exist". En Supabase ese permiso viene de fábrica. |
| 2026-12-09 | Mientras `soporte` no esté expuesto en la API, el bot se probó contra una **copia local en Docker** (contenedores `soporte-prueba-db` con `pgvector/pgvector:pg16` y `soporte-prueba-rest` con PostgREST, red `soporte-prueba`, solo en 127.0.0.1 y con contraseña) más un proxy que quita `/rest/v1`. El primer intento, con `initdb` y acceso sin contraseña, fue rechazado por los permisos de la sesión. |
