-- Migración 001: Esquema inicial de ITT GENERADOR
-- Ejecutar en el SQL Editor de Supabase

create extension if not exists "pgcrypto";

-- Función helper para actualizar updated_at automáticamente
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Usuarios (vinculado a auth.users)
create table if not exists public.usuarios (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  nombre_completo text not null,
  rol text not null check (rol in ('tecnico', 'encargado', 'admin')),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_usuarios_updated_at
  before update on public.usuarios
  for each row execute function public.set_updated_at();

-- 2. Clientes
create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  contacto text,
  correo text,
  telefono text,
  activo boolean not null default true,
  created_by uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_clientes_updated_at
  before update on public.clientes
  for each row execute function public.set_updated_at();

-- 3. Informes
create table if not exists public.informes (
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references public.clientes(id) on delete set null,
  cliente_nombre text not null,
  servicio_o_proyecto text not null,
  sitio text not null default '',
  fecha_servicio date not null default current_date,
  equipos_intervenidos text,
  autor_id uuid not null references public.usuarios(id) on delete restrict,
  actividades_texto_original text not null default '',
  contenido_json_editado jsonb,
  estado text not null default 'borrador' check (estado in ('borrador', 'finalizado')),
  version_actual integer not null default 0,
  enviado_al_cliente timestamptz,
  enviado_por uuid references public.usuarios(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_informes_autor on public.informes(autor_id);
create index if not exists idx_informes_estado on public.informes(estado);
create index if not exists idx_informes_fecha on public.informes(fecha_servicio desc);

create trigger trg_informes_updated_at
  before update on public.informes
  for each row execute function public.set_updated_at();

-- 4. Imágenes
create table if not exists public.imagenes (
  id uuid primary key default gen_random_uuid(),
  informe_id uuid not null references public.informes(id) on delete cascade,
  storage_path text not null,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  tamano_bytes integer not null check (tamano_bytes > 0 and tamano_bytes <= 5242880),
  nota_tecnico text,
  descripcion_ia text,
  orden integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_imagenes_informe on public.imagenes(informe_id, orden);

-- 5. Versiones de informe (inmutables tras finalizar)
create table if not exists public.versiones_informe (
  id uuid primary key default gen_random_uuid(),
  informe_id uuid not null references public.informes(id) on delete cascade,
  numero_version integer not null check (numero_version >= 1),
  contenido_snapshot jsonb not null,
  pdf_storage_path text not null,
  nombre_archivo text not null,
  generado_por uuid not null references public.usuarios(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (informe_id, numero_version)
);

create index if not exists idx_versiones_informe on public.versiones_informe(informe_id, numero_version desc);

-- 6. Configuración global (fila única id = 1)
create table if not exists public.configuracion (
  id integer primary key default 1 check (id = 1),
  nombre_empresa text not null default 'ITT INGENIERÍA',
  color_primario text not null default '#1E3A5F',
  color_secundario text not null default '#475569',
  fuente text not null default 'Inter',
  logo_storage_path text,
  pie_direccion text not null default 'Carrera 3D # 60 - 15 / Bogotá D.C - Colombia',
  pie_telefono text not null default '(+57) (1) 746 4645 / 745 1992',
  pie_correo text not null default 'info@ittingenieria.com / licitaciones@ittingenieria.com',
  pie_web text not null default 'www.ittingenieria.com',
  plantilla_html_custom text,
  gemini_system_prompt text not null default 'Eres un asistente que redacta informes técnicos formales para clientes de ITT INGENIERÍA. Recibirás los datos del servicio, notas del técnico y fotografías del trabajo. Reglas: redacta en español, con tono profesional y claro, en tercera persona. Usa SOLO la información proporcionada; no inventes mediciones, fechas, nombres ni resultados. Si falta un dato importante, escribe ''No especificado''. Describe cada fotografía de forma objetiva según lo que se ve y las notas del técnico. Devuelve únicamente JSON con el esquema indicado.',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.usuarios(id) on delete set null
);

insert into public.configuracion (id) values (1) on conflict (id) do nothing;

create trigger trg_configuracion_updated_at
  before update on public.configuracion
  for each row execute function public.set_updated_at();

-- 7. Registro de actividad (auditoría)
create table if not exists public.registro_actividad (
  id uuid primary key default gen_random_uuid(),
  informe_id uuid references public.informes(id) on delete set null,
  usuario_id uuid references public.usuarios(id) on delete set null,
  accion text not null,
  detalle jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_registro_actividad_informe on public.registro_actividad(informe_id, created_at desc);
create index if not exists idx_registro_actividad_fecha on public.registro_actividad(created_at desc);
