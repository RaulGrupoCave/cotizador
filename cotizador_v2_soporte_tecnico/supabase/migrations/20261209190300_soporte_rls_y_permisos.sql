-- Migración 4 — RLS y permisos.
--
-- RLS activado en todas las tablas y ninguna política: "anon" y "authenticated" no ven nada.
-- El bot entra con "service_role" (solo desde el servidor), que pasa por encima del RLS.
-- Las políticas para el panel llegan en la Fase 6.

alter table soporte.categorias           enable row level security;
alter table soporte.articulos            enable row level security;
alter table soporte.articulo_frases      enable row level security;
alter table soporte.articulo_pasos       enable row level security;
alter table soporte.articulo_medios      enable row level security;
alter table soporte.avisos               enable row level security;
alter table soporte.casos                enable row level security;
alter table soporte.consultas            enable row level security;
alter table soporte.mensajes_procesados  enable row level security;
alter table soporte.configuracion        enable row level security;

-- Nadie más que service_role entra al esquema.
revoke all on schema soporte from public, anon, authenticated;
revoke all on all tables in schema soporte from public, anon, authenticated;
revoke all on all functions in schema soporte from public, anon, authenticated;

grant usage on schema soporte to service_role;
grant select, insert, update, delete on all tables in schema soporte to service_role;
grant execute on all functions in schema soporte to service_role;

-- Lo mismo para las tablas y funciones que creen las próximas migraciones.
alter default privileges in schema soporte
  grant select, insert, update, delete on tables to service_role;
alter default privileges in schema soporte
  grant execute on functions to service_role;
