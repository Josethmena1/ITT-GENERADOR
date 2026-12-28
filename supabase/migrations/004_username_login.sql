-- Migración 004: Soporte de nombre de usuario único para iniciar sesión
-- Ejecutar en el SQL Editor de Supabase

alter table public.usuarios
  add column if not exists username text;

create unique index if not exists idx_usuarios_username_unique
  on public.usuarios (lower(username))
  where username is not null;

grant select, insert, update, delete on public.usuarios to authenticated;
grant all on public.usuarios to service_role;
