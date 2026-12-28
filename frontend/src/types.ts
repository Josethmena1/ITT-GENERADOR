export type UserRole = 'tecnico' | 'encargado' | 'admin';

export interface UserProfile {
  id: string;
  email: string;
  username?: string | null;
  nombre_completo: string;
  rol: UserRole;
  activo: boolean;
}

export interface BrandingConfig {
  nombre_empresa: string;
  color_primario: string;
  color_secundario: string;
  fuente: string;
  logo_url: string;
  pie_direccion: string;
  pie_telefono: string;
  pie_correo: string;
  pie_web: string;
}

export interface ClientItem {
  id: string;
  nombre: string;
  contacto?: string | null;
  correo?: string | null;
  telefono?: string | null;
  activo?: boolean;
}

export interface GeneratedReportContent {
  titulo: string;
  cliente: string;
  servicio_o_proyecto: string;
  sitio: string;
  fecha: string;
  tecnico_responsable: string;
  resumen_ejecutivo: string;
  actividades_realizadas: string[];
  hallazgos: string[];
  recomendaciones: string[];
  conclusiones: string;
  fotos: Array<{
    id_imagen: string;
    descripcion_profesional: string;
  }>;
}

export interface ReportImage {
  id: string;
  informe_id: string;
  storage_path: string;
  mime_type: string;
  tamano_bytes: number;
  nota_tecnico: string | null;
  descripcion_ia: string | null;
  orden: number;
  signed_url: string;
}

export interface ReportVersion {
  id: string;
  numero_version: number;
  nombre_archivo: string;
  generado_por: string;
  created_at: string;
}

export interface ReportRecord {
  id: string;
  cliente_id: string | null;
  cliente_nombre: string;
  servicio_o_proyecto: string;
  sitio: string;
  fecha_servicio: string;
  equipos_intervenidos: string | null;
  autor_id: string;
  actividades_texto_original: string;
  contenido_json_editado: GeneratedReportContent | null;
  estado: 'borrador' | 'finalizado';
  version_actual: number;
  enviado_al_cliente: string | null;
  created_at: string;
  updated_at: string;
  autor?: {
    id: string;
    nombre_completo: string;
    email: string;
  } | null;
}
