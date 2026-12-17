import { supabaseAdmin } from '../lib/supabaseAdmin.js';

export const BUCKETS = {
  IMAGES: 'report-images',
  PDFS: 'report-pdfs',
  BRAND: 'brand-assets',
} as const;

export function sanitizeFilenameSegment(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 50) || 'SinDato';
}

export function buildReportPdfFilename(
  cliente: string,
  servicio: string,
  fecha: string
): string {
  const safeCliente = sanitizeFilenameSegment(cliente);
  const safeServicio = sanitizeFilenameSegment(servicio);
  const safeFecha = /^\d{4}-\d{2}-\d{2}$/.test(fecha)
    ? fecha
    : new Date().toISOString().slice(0, 10);
  return `ITT_${safeCliente}_${safeServicio}_${safeFecha}.pdf`;
}

export async function uploadPrivateFile(params: {
  bucket: string;
  path: string;
  buffer: Buffer;
  contentType: string;
  upsert?: boolean;
}): Promise<void> {
  const { error } = await supabaseAdmin.storage
    .from(params.bucket)
    .upload(params.path, params.buffer, {
      contentType: params.contentType,
      upsert: params.upsert ?? false,
    });

  if (error) {
    throw new Error(`Error al subir archivo a almacenamiento: ${error.message}`);
  }
}

export async function downloadPrivateFile(
  bucket: string,
  path: string
): Promise<Buffer> {
  const { data, error } = await supabaseAdmin.storage
    .from(bucket)
    .download(path);

  if (error || !data) {
    throw new Error(`No se pudo descargar el archivo del almacenamiento.`);
  }

  const arrayBuffer = await data.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export async function getSignedUrl(
  bucket: string,
  path: string,
  expiresInSeconds = 3600,
  downloadFilename?: string
): Promise<string> {
  const options = downloadFilename ? { download: downloadFilename } : undefined;
  const { data, error } = await supabaseAdmin.storage
    .from(bucket)
    .createSignedUrl(path, expiresInSeconds, options);

  if (error || !data?.signedUrl) {
    throw new Error('No se pudo generar el enlace temporal de acceso.');
  }

  return data.signedUrl;
}

export async function removePrivateFile(
  bucket: string,
  path: string
): Promise<void> {
  const { error } = await supabaseAdmin.storage.from(bucket).remove([path]);
  if (error) {
    throw new Error('No se pudo eliminar el archivo del almacenamiento.');
  }
}
