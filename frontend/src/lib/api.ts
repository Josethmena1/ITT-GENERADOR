import { supabase } from './supabase';

const RAW_API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.trim();
export const API_URL = RAW_API_URL
  ? RAW_API_URL.replace(/\/+$/, '')
  : import.meta.env.DEV
    ? 'http://localhost:3001'
    : '';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.status = status;
  }
}

async function getAccessToken(): Promise<string> {
  if (!supabase) {
    throw new ApiError('Falta configurar Supabase en frontend/.env.', 500);
  }
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new ApiError('Tu sesión expiró. Inicia sesión nuevamente.', 401);
  }
  return token;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { isFormData?: boolean } = {}
): Promise<T> {
  const token = await getAccessToken();
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (!options.isFormData && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      'No pudimos comunicarnos con el servidor. Verifica tu conexión e intenta de nuevo.',
      0
    );
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(
      payload?.error || 'Ocurrió un problema al procesar la solicitud.',
      response.status
    );
  }

  return payload as T;
}

export async function apiFetchBlob(
  path: string,
  options: RequestInit = {}
): Promise<Blob> {
  const token = await getAccessToken();
  const headers = new Headers(options.headers);
  headers.set('Authorization', `Bearer ${token}`);

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError(
      'No pudimos comunicarnos con el servidor. Verifica tu conexión e intenta de nuevo.',
      0
    );
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new ApiError(
      payload?.error || 'Ocurrió un problema al generar el archivo.',
      response.status
    );
  }

  return response.blob();
}
