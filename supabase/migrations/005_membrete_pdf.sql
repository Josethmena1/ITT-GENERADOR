-- Migración 005: Membrete corporativo en PDF (plantilla de fondo para informes)
-- Ejecutar en el SQL Editor de Supabase

alter table public.configuracion
  add column if not exists membrete_pdf_storage_path text,
  add column if not exists membrete_pdf_filename text,
  add column if not exists membrete_margen_top integer not null default 110,
  add column if not exists membrete_margen_bottom integer not null default 95,
  add column if not exists membrete_margen_left integer not null default 48,
  add column if not exists membrete_margen_right integer not null default 48,
  add column if not exists membrete_mostrar_paginacion boolean not null default true;

-- Permitir archivos PDF (hasta 15 MB) en el bucket privado brand-assets
update storage.buckets
set
  file_size_limit = 15728640,
  allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'application/pdf']
where id = 'brand-assets';
