import { supabaseAdmin } from '../lib/supabaseAdmin.js';

export type AuditAction =
  | 'crear'
  | 'editar'
  | 'generar_ia'
  | 'regenerar_seccion'
  | 'finalizar'
  | 'nueva_version'
  | 'descargar_pdf'
  | 'marcar_enviado'
  | 'desmarcar_enviado'
  | 'admin_usuario'
  | 'admin_cliente'
  | 'admin_config';

export async function logActivity(params: {
  informeId?: string | null;
  usuarioId?: string | null;
  accion: AuditAction;
  detalle?: Record<string, unknown>;
}): Promise<void> {
  try {
    await supabaseAdmin.from('registro_actividad').insert({
      informe_id: params.informeId ?? null,
      usuario_id: params.usuarioId ?? null,
      accion: params.accion,
      detalle: params.detalle ?? {},
    });
  } catch {
    // No interrumpir el flujo principal si falla la escritura de auditoría
    console.warn('[audit] No se pudo registrar actividad:', params.accion);
  }
}
