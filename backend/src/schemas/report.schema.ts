import { Type, type Schema } from '@google/genai';
import { z } from 'zod';

export const DEFAULT_GEMINI_SYSTEM_PROMPT = `Eres un asistente que redacta informes técnicos formales para clientes de ITT INGENIERÍA. Recibirás los datos del servicio, notas del técnico y fotografías del trabajo.

Reglas estrictas:
1. Redacta en español, con tono profesional, objetivo y claro, en tercera persona.
2. Usa SOLO la información proporcionada; no inventes mediciones, fechas, nombres, marcas, códigos ni resultados.
3. Si falta un dato importante o no está disponible, escribe exactamente "No especificado".
4. Describe cada fotografía de forma objetiva según lo que se observa en la imagen y las notas del técnico, vinculándola exactamente con su id_imagen.
5. Devuelve únicamente JSON válido que cumpla exactamente con el esquema indicado.

[Referencia de estilo / Gema ITT INGENIERÍA: El administrador puede complementar estas instrucciones desde el panel de Administración agregando lineamientos internos y 2 o 3 ejemplos de informes de referencia.]`;

export const PhotoDescriptionSchema = z.object({
  id_imagen: z.string().min(1),
  descripcion_profesional: z.string().min(1),
});

export const GeneratedReportSchema = z.object({
  titulo: z.string().min(1),
  cliente: z.string().min(1),
  servicio_o_proyecto: z.string().min(1),
  sitio: z.string().min(1),
  fecha: z.string().min(1),
  tecnico_responsable: z.string().min(1),
  resumen_ejecutivo: z.string().min(1),
  actividades_realizadas: z.array(z.string().min(1)).min(1),
  hallazgos: z.array(z.string().min(1)),
  recomendaciones: z.array(z.string().min(1)),
  conclusiones: z.string().min(1),
  fotos: z.array(PhotoDescriptionSchema),
});

export type GeneratedReport = z.infer<typeof GeneratedReportSchema>;

export const GEMINI_REPORT_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    titulo: { type: Type.STRING, description: 'Título técnico formal del informe' },
    cliente: { type: Type.STRING, description: 'Nombre del cliente' },
    servicio_o_proyecto: { type: Type.STRING, description: 'Nombre del servicio o proyecto' },
    sitio: { type: Type.STRING, description: 'Sitio o ubicación del trabajo, o "No especificado"' },
    fecha: { type: Type.STRING, description: 'Fecha del servicio en formato legible o AAAA-MM-DD' },
    tecnico_responsable: { type: Type.STRING, description: 'Nombre del técnico responsable' },
    resumen_ejecutivo: { type: Type.STRING, description: 'Resumen ejecutivo claro en tercera persona' },
    actividades_realizadas: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Lista estructurada de actividades realizadas',
    },
    hallazgos: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Lista de hallazgos técnicos observados',
    },
    recomendaciones: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Lista de recomendaciones técnicas',
    },
    conclusiones: { type: Type.STRING, description: 'Conclusión técnica del servicio' },
    fotos: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id_imagen: { type: Type.STRING, description: 'ID exacto de la imagen recibida' },
          descripcion_profesional: {
            type: Type.STRING,
            description: 'Descripción técnica objetiva de la fotografía',
          },
        },
        required: ['id_imagen', 'descripcion_profesional'],
      },
    },
  },
  required: [
    'titulo',
    'cliente',
    'servicio_o_proyecto',
    'sitio',
    'fecha',
    'tecnico_responsable',
    'resumen_ejecutivo',
    'actividades_realizadas',
    'hallazgos',
    'recomendaciones',
    'conclusiones',
    'fotos',
  ],
};

export const EditableSectionSchema = z.enum([
  'resumen_ejecutivo',
  'actividades_realizadas',
  'hallazgos',
  'recomendaciones',
  'conclusiones',
]);

export type EditableSection = z.infer<typeof EditableSectionSchema>;
