-- Migración 002: Políticas Row Level Security (RLS) y Storage privado
-- Ejecutar después de 001_initial_schema.sql

-- Funciones auxiliares SECURITY DEFINER para evitar recursión en RLS
create or replace function public.get_my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select rol from public.usuarios
  where id = auth.uid() and activo = true
  limit 1;
$$;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists(
    select 1 from public.usuarios
    where id = auth.uid() and activo = true
  );
$$;

-- Habilitar RLS en todas las tablas
alter table public.usuarios enable row level security;
alter table public.clientes enable row level security;
alter table public.informes enable row level security;
alter table public.imagenes enable row level security;
alter table public.versiones_informe enable row level security;
alter table public.configuracion enable row level security;
alter table public.registro_actividad enable row level security;

-- USUARIOS
drop policy if exists "usuarios_select_own_or_admin" on public.usuarios;
create policy "usuarios_select_own_or_admin" on public.usuarios
  for select using (
    id = auth.uid()
    or public.get_my_role() in ('admin', 'encargado')
  );

drop policy if exists "usuarios_admin_all" on public.usuarios;
create policy "usuarios_admin_all" on public.usuarios
  for all using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

-- CLIENTES
drop policy if exists "clientes_select_active_users" on public.clientes;
create policy "clientes_select_active_users" on public.clientes
  for select using (public.is_active_user());

drop policy if exists "clientes_insert_tecnico_admin" on public.clientes;
create policy "clientes_insert_tecnico_admin" on public.clientes
  for insert with check (public.get_my_role() in ('tecnico', 'admin'));

drop policy if exists "clientes_update_delete_admin" on public.clientes;
create policy "clientes_update_delete_admin" on public.clientes
  for update using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

drop policy if exists "clientes_delete_admin" on public.clientes;
create policy "clientes_delete_admin" on public.clientes
  for delete using (public.get_my_role() = 'admin');

-- INFORMES
drop policy if exists "informes_tecnico_own" on public.informes;
create policy "informes_tecnico_own" on public.informes
  for all using (
    public.get_my_role() = 'tecnico' and autor_id = auth.uid()
  )
  with check (
    public.get_my_role() = 'tecnico' and autor_id = auth.uid()
  );

drop policy if exists "informes_encargado_select_finalized" on public.informes;
create policy "informes_encargado_select_finalized" on public.informes
  for select using (
    public.get_my_role() = 'encargado' and estado = 'finalizado'
  );

-- El encargado solo puede marcar/desmarcar enviado_al_cliente mediante validación en backend
-- y RLS adicional aquí garantiza que no edite otros campos desde cliente directo.
drop policy if exists "informes_admin_all" on public.informes;
create policy "informes_admin_all" on public.informes
  for all using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

-- IMAGENES
drop policy if exists "imagenes_tecnico_own" on public.imagenes;
create policy "imagenes_tecnico_own" on public.imagenes
  for all using (
    public.get_my_role() = 'tecnico' and exists (
      select 1 from public.informes i
      where i.id = imagenes.informe_id and i.autor_id = auth.uid()
    )
  )
  with check (
    public.get_my_role() = 'tecnico' and exists (
      select 1 from public.informes i
      where i.id = imagenes.informe_id and i.autor_id = auth.uid()
    )
  );

drop policy if exists "imagenes_encargado_select_finalized" on public.imagenes;
create policy "imagenes_encargado_select_finalized" on public.imagenes
  for select using (
    public.get_my_role() = 'encargado' and exists (
      select 1 from public.informes i
      where i.id = imagenes.informe_id and i.estado = 'finalizado'
    )
  );

drop policy if exists "imagenes_admin_all" on public.imagenes;
create policy "imagenes_admin_all" on public.imagenes
  for all using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

-- VERSIONES_INFORME
drop policy if exists "versiones_tecnico_select_own" on public.versiones_informe;
create policy "versiones_tecnico_select_own" on public.versiones_informe
  for select using (
    public.get_my_role() = 'tecnico' and exists (
      select 1 from public.informes i
      where i.id = versiones_informe.informe_id and i.autor_id = auth.uid()
    )
  );

drop policy if exists "versiones_encargado_select_finalized" on public.versiones_informe;
create policy "versiones_encargado_select_finalized" on public.versiones_informe
  for select using (
    public.get_my_role() = 'encargado' and exists (
      select 1 from public.informes i
      where i.id = versiones_informe.informe_id and i.estado = 'finalizado'
    )
  );

drop policy if exists "versiones_admin_all" on public.versiones_informe;
create policy "versiones_admin_all" on public.versiones_informe
  for all using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

-- CONFIGURACION
drop policy if exists "configuracion_select_active" on public.configuracion;
create policy "configuracion_select_active" on public.configuracion
  for select using (public.is_active_user());

drop policy if exists "configuracion_admin_update" on public.configuracion;
create policy "configuracion_admin_update" on public.configuracion
  for all using (public.get_my_role() = 'admin')
  with check (public.get_my_role() = 'admin');

-- REGISTRO_ACTIVIDAD (solo lectura para admin; inserción desde backend service role)
drop policy if exists "registro_actividad_admin_select" on public.registro_actividad;
create policy "registro_actividad_admin_select" on public.registro_actividad
  for select using (public.get_my_role() = 'admin');

-- BUCKETS DE STORAGE PRIVADOS
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('report-images', 'report-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('report-pdfs', 'report-pdfs', false, 20971520, array['application/pdf']),
  ('brand-assets', 'brand-assets', false, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Sin políticas públicas de storage: todas las lecturas/escrituras pasan por URLs firmadas desde el backend
-- o políticas explícitas de administrador para brand-assets.
drop policy if exists "storage_brand_admin" on storage.objects;
create policy "storage_brand_admin" on storage.objects
  for all using (
    bucket_id = 'brand-assets' and public.get_my_role() = 'admin'
  )
  with check (
    bucket_id = 'brand-assets' and public.get_my_role() = 'admin'
  );
