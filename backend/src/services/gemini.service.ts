import { GoogleGenAI, ThinkingLevel, Type, type Part, type Schema } from '@google/genai';
import { z } from 'zod';
import { env } from '../config/env.js';
import {
  DEFAULT_GEMINI_SYSTEM_PROMPT,
  GEMINI_REPORT_RESPONSE_SCHEMA,
  GeneratedReportSchema,
  type EditableSection,
  type GeneratedReport,
} from '../schemas/report.schema.js';

const ai = new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });

const THINKING_LEVEL_MAP: Record<typeof env.GEMINI_THINKING_LEVEL, ThinkingLevel> = {
  MINIMAL: ThinkingLevel.MINIMAL,
  LOW: ThinkingLevel.LOW,
  MEDIUM: ThinkingLevel.MEDIUM,
  HIGH: ThinkingLevel.HIGH,
};

export class AppServiceError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 500) {
    super(message);
    this.statusCode = statusCode;
  }
}

export interface ReportImageInput {
  id: string;
  mimeType: string;
  buffer: Buffer;
  notaTecnico?: string | null;
}

export interface ReportGenerationInput {
  cliente: string;
  servicio_o_proyecto: string;
  sitio: string;
  fecha_servicio: string;
  equipos_intervenidos?: string | null;
  tecnico_responsable: string;
  actividades_texto_original: string;
  images: ReportImageInput[];
  systemPrompt?: string | null;
}

function isTransientCapacityError(err: unknown): { is429: boolean; is503: boolean } {
  const e = err as { status?: number; statusCode?: number; message?: string };
  const status = e?.status ?? e?.statusCode;
  const msg = String(e?.message || '');
  return {
    is429: status === 429 || /\b(429|RESOURCE_EXHAUSTED|quota)\b/i.test(msg),
    is503: status === 503 || /\b(503|UNAVAILABLE|high demand)\b/i.test(msg),
  };
}

function isAuthOrModelError(err: unknown): AppServiceError | null {
  const e = err as { status?: number; statusCode?: number; message?: string };
  const status = e?.status ?? e?.statusCode;
  const msg = String(e?.message || '');
  if (/Unable to process input image/i.test(msg)) {
    return new AppServiceError(
      'Una de las imágenes adjuntas no pudo ser procesada. Prueba reemplazándola por otra foto en JPG o PNG.',
      400
    );
  }
  if (
    status === 403 ||
    /\b(403|API_KEY_INVALID|PERMISSION_DENIED)\b/i.test(msg) ||
    (status === 400 && /API key/i.test(msg))
  ) {
    return new AppServiceError(
      'El servicio de redacción automática no está disponible por configuración. Contacta al administrador.',
      503
    );
  }
  if (status === 404 || /\b(404|NOT_FOUND)\b/i.test(msg)) {
    return new AppServiceError(
      'El modelo de redacción configurado no está disponible en este momento. Contacta al administrador.',
      503
    );
  }
  if ((err as Error)?.name === 'AbortError' || /abort|timeout/i.test(msg)) {
    return new AppServiceError(
      'La redacción tomó más tiempo de lo normal. Tus datos y fotos se guardaron; por favor intenta de nuevo.',
      504
    );
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGeminiWithRetry<T>(
  fn: (signal: AbortSignal) => Promise<T>,
  validateFn: (rawText: string) => T
): Promise<T> {
  let rateLimitRetried = false;
  let schemaRetried = false;

  while (true) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.GEMINI_TIMEOUT_MS);

    try {
      const result = await fn(controller.signal);
      clearTimeout(timer);
      return result;
    } catch (err) {
      clearTimeout(timer);

      if (err instanceof SyntaxError || err instanceof z.ZodError) {
        if (!schemaRetried) {
          schemaRetried = true;
          continue;
        }
        throw new AppServiceError(
          'No pudimos estructurar tu informe automáticamente. Conservamos toda tu información para que intentes de nuevo.',
          502
        );
      }

      const transient = isTransientCapacityError(err);
      if (transient.is429 || transient.is503) {
        if (!rateLimitRetried) {
          rateLimitRetried = true;
          await sleep(4000);
          continue;
        }
        throw new AppServiceError(
          transient.is503
            ? 'El servicio de redacción tiene alta demanda temporal. Tus datos están guardados; intenta de nuevo en unos segundos.'
            : 'Hay muchas solicitudes en este momento, intenta de nuevo en un minuto.',
          transient.is503 ? 503 : 429
        );
      }

      const mapped = isAuthOrModelError(err);
      if (mapped) {
        throw mapped;
      }

      throw new AppServiceError(
        'Ocurrió un problema de conexión al redactar tu informe. Tus datos están guardados; intenta nuevamente.',
        502
      );
    }
  }
}

export async function generateStructuredReport(
  input: ReportGenerationInput
): Promise<GeneratedReport> {
  const systemInstruction = (input.systemPrompt || '').trim() || DEFAULT_GEMINI_SYSTEM_PROMPT;
  const thinkingLevel = THINKING_LEVEL_MAP[env.GEMINI_THINKING_LEVEL];

  const textContext = [
    'DATOS DEL SERVICIO:',
    `- Cliente: ${input.cliente}`,
    `- Servicio o proyecto: ${input.servicio_o_proyecto}`,
    `- Sitio o ubicación: ${input.sitio?.trim() || 'No especificado'}`,
    `- Fecha del servicio: ${input.fecha_servicio || 'No especificado'}`,
    `- Equipos intervenidos: ${input.equipos_intervenidos?.trim() || 'No especificado'}`,
    `- Técnico responsable: ${input.tecnico_responsable}`,
    '',
    'NOTAS DEL TÉCNICO SOBRE LAS ACTIVIDADES REALIZADAS:',
    input.actividades_texto_original.trim(),
    '',
    input.images.length > 0
      ? `FOTOGRAFÍAS ADJUNTAS (${input.images.length}): Usa exactamente estos id_imagen en el arreglo "fotos":`
      : 'FOTOGRAFÍAS ADJUNTAS: Ninguna. Devuelve un arreglo "fotos" vacío [].',
    ...input.images.map(
      (img, idx) =>
        `  ${idx + 1}. id_imagen="${img.id}" | Nota del técnico: ${img.notaTecnico?.trim() || 'Sin nota adicional'}`
    ),
  ].join('\n');

  const parts: Part[] = [{ text: textContext }];

  for (const img of input.images) {
    parts.push({
      text: `Fotografía con id_imagen="${img.id}" (nota del técnico: ${img.notaTecnico?.trim() || 'Sin nota'}).`,
    });
    parts.push({
      inlineData: {
        mimeType: img.mimeType,
        data: img.buffer.toString('base64'),
      },
    });
  }

  return callGeminiWithRetry(
    async (signal) => {
      const response = await ai.models.generateContent({
        model: env.GEMINI_MODEL,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: GEMINI_REPORT_RESPONSE_SCHEMA,
          thinkingConfig: { thinkingLevel },
          maxOutputTokens: 8192,
          abortSignal: signal,
        },
      });

      const rawText = response.text?.trim() || '';
      const parsedJson = JSON.parse(rawText);
      const validated = GeneratedReportSchema.parse(parsedJson);

      // Asegurar correspondencia exacta de id_imagen si existen fotos
      if (input.images.length > 0) {
        const mapDesc = new Map(
          validated.fotos.map((f) => [f.id_imagen, f.descripcion_profesional])
        );
        validated.fotos = input.images.map((img) => ({
          id_imagen: img.id,
          descripcion_profesional:
            mapDesc.get(img.id) ||
            img.notaTecnico?.trim() ||
            'Evidencia fotográfica del servicio realizado.',
        }));
      }

      return validated;
    },
    (raw) => GeneratedReportSchema.parse(JSON.parse(raw))
  );
}

export async function regenerateReportSection(params: {
  section: EditableSection;
  currentReport: GeneratedReport;
  originalNotes: string;
  instruction?: string;
  systemPrompt?: string | null;
}): Promise<string | string[]> {
  const systemInstruction = (params.systemPrompt || '').trim() || DEFAULT_GEMINI_SYSTEM_PROMPT;
  const thinkingLevel = THINKING_LEVEL_MAP[env.GEMINI_THINKING_LEVEL];
  const isArraySection =
    params.section === 'actividades_realizadas' ||
    params.section === 'hallazgos' ||
    params.section === 'recomendaciones';

  const schema: Schema = isArraySection
    ? {
        type: Type.OBJECT,
        properties: {
          valor: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['valor'],
      }
    : {
        type: Type.OBJECT,
        properties: {
          valor: { type: Type.STRING },
        },
        required: ['valor'],
      };

  const zodValidator = isArraySection
    ? z.object({ valor: z.array(z.string().min(1)) })
    : z.object({ valor: z.string().min(1) });

  const prompt = [
    `Reescribe únicamente la sección "${params.section}" del siguiente informe técnico.`,
    params.instruction?.trim()
      ? `Indicaciones adicionales del técnico: ${params.instruction.trim()}`
      : 'Mejora la claridad, redacción formal y precisión técnica manteniendo estrictamente los hechos.',
    '',
    'Notas originales del técnico:',
    params.originalNotes,
    '',
    'Contenido actual del informe:',
    JSON.stringify(params.currentReport, null, 2),
  ].join('\n');

  return callGeminiWithRetry(
    async (signal) => {
      const response = await ai.models.generateContent({
        model: env.GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: schema,
          thinkingConfig: { thinkingLevel },
          maxOutputTokens: 4096,
          abortSignal: signal,
        },
      });
      const raw = response.text?.trim() || '';
      const parsed = zodValidator.parse(JSON.parse(raw));
      return parsed.valor;
    },
    (raw) => zodValidator.parse(JSON.parse(raw)).valor
  );
}
