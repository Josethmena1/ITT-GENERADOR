-- Migración 003: Permisos de esquema y tablas para service_role y authenticated
-- (Las políticas RLS de 002_rls_and_storage.sql siguen restringiendo cada fila por rol)

grant usage on schema public to anon, authenticated, service_role;

grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all routines in schema public to service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
