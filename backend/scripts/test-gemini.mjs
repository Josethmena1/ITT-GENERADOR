import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const geminiEnvSchema = z.object({
  GEMINI_API_KEY: z
    .string({ required_error: 'Falta GEMINI_API_KEY en backend/.env' })
    .min(1, 'GEMINI_API_KEY no puede estar vacía en backend/.env'),
  GEMINI_MODEL: z.string().min(1).default('gemini-4-hydrogen'),
  GEMINI_THINKING_LEVEL: z
    .enum(['MINIMAL', 'LOW', 'MEDIUM', 'HIGH'])
    .default('LOW'),
  GEMINI_TIMEOUT_MS: z.coerce.number().int().positive().default(60000),
});

const parsed = geminiEnvSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('\n❌ Error en variables de entorno para probar Gemini:');
  for (const issue of parsed.error.issues) {
    console.error(`  - ${issue.path.join('.') || 'ENV'}: ${issue.message}`);
  }
  console.error('\nAgrega tu clave de Google AI Studio en backend/.env y vuelve a ejecutar:\n  node --env-file=.env scripts/test-gemini.mjs\n');
  process.exit(1);
}

const { GEMINI_API_KEY, GEMINI_MODEL, GEMINI_THINKING_LEVEL, GEMINI_TIMEOUT_MS } = parsed.data;

const THINKING_MAP = {
  MINIMAL: ThinkingLevel.MINIMAL,
  LOW: ThinkingLevel.LOW,
  MEDIUM: ThinkingLevel.MEDIUM,
  HIGH: ThinkingLevel.HIGH,
};

function diagnoseGeminiError(err) {
  const status = err?.status ?? err?.statusCode ?? err?.response?.status;
  const message = String(err?.message || err || 'Error desconocido');

  console.error('\n❌ Error al conectar con Gemini:');
  if (/Unable to process input image/i.test(message)) {
    console.error('  Diagnóstico [400]: La imagen enviada no pudo ser procesada (formato o dimensiones demasiado pequeñas).');
  } else if (
    status === 403 ||
    /\b(403|API_KEY_INVALID|PERMISSION_DENIED)\b/i.test(message) ||
    (status === 400 && /API key/i.test(message))
  ) {
    console.error('  Diagnóstico [400/403]: Clave de API inválida, expirada o API Generative Language restringida.');
    console.error('  Acción: Verifica tu GEMINI_API_KEY en Google AI Studio (sin restricciones incompatibles).');
  } else if (status === 400) {
    console.error('  Diagnóstico [400]: Solicitud inválida enviada al modelo.');
    console.error(`  Detalle seguro: ${message.slice(0, 240)}`);
  } else if (status === 404 || /\b(404|NOT_FOUND)\b/i.test(message)) {
    console.error(`  Diagnóstico [404]: El modelo "${GEMINI_MODEL}" no está disponible para tu clave o región.`);
    console.error('  Acción: Prueba cambiando GEMINI_MODEL=gemini-3.8-flash en backend/.env.');
  } else if (status === 429 || /\b(429|RESOURCE_EXHAUSTED|quota)\b/i.test(message)) {
    console.error('  Diagnóstico [429]: Cuota excedida o límite de solicitudes por minuto alcanzado.');
    console.error('  Acción: Espera un minuto y vuelve a intentarlo, o revisa tu cuota en Google AI Studio.');
  } else if (status === 503 || /\b(503|UNAVAILABLE|high demand)\b/i.test(message)) {
    console.error('  Diagnóstico [503]: El modelo presenta alta demanda temporal en Google AI Studio.');
    console.error('  Acción: Reintenta en unos segundos o prueba temporalmente GEMINI_MODEL=gemini-3.8-flash.');
  } else if (err?.name === 'AbortError' || /abort|timeout/i.test(message)) {
    console.error(`  Diagnóstico [Timeout]: La solicitud superó los ${GEMINI_TIMEOUT_MS} ms configurados.`);
  } else {
    console.error(`  Detalle seguro: ${message.slice(0, 300)}`);
  }
}

async function runTests() {
  const ai = new GoogleGenAI({ apiKey: GEMINI_API_KEY });
  const thinkingLevel = THINKING_MAP[GEMINI_THINKING_LEVEL];

  console.log(`🔎 Probando conexión con Google AI Studio...`);
  console.log(`   Modelo: ${GEMINI_MODEL} | Thinking: ${GEMINI_THINKING_LEVEL} | Timeout: ${GEMINI_TIMEOUT_MS} ms`);

  // 1. Prueba de texto simple
  const textController = new AbortController();
  const textTimer = setTimeout(() => textController.abort(), GEMINI_TIMEOUT_MS);
  try {
    const textRes = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: 'Responde brevemente en español: confirma que la conexión con ITT GENERADOR funciona.',
      config: {
        thinkingConfig: { thinkingLevel },
        abortSignal: textController.signal,
      },
    });
    console.log('\n✅ 1/2 Prueba de texto exitosa:');
    console.log('   Respuesta:', textRes.text?.trim());
  } finally {
    clearTimeout(textTimer);
  }

  // 2. Prueba multimodal (usando src/assets/logo.png real)
  const logoPath = path.resolve(__dirname, '../src/assets/logo.png');
  const testImageBase64 = fs.readFileSync(logoPath).toString('base64');

  const imgController = new AbortController();
  const imgTimer = setTimeout(() => imgController.abort(), GEMINI_TIMEOUT_MS);
  try {
    const imgRes = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            { text: 'Describe brevemente en español qué ves en esta imagen de prueba (texto, colores y símbolo).' },
            {
              inlineData: {
                mimeType: 'image/png',
                data: testImageBase64,
              },
            },
          ],
        },
      ],
      config: {
        thinkingConfig: { thinkingLevel },
        abortSignal: imgController.signal,
      },
    });
    console.log('\n✅ 2/2 Prueba multimodal con imagen exitosa:');
    console.log('   Respuesta:', imgRes.text?.trim());
  } finally {
    clearTimeout(imgTimer);
  }

  console.log('\n🎉 Todas las pruebas de Gemini finalizaron correctamente.');
}

runTests().catch((err) => {
  diagnoseGeminiError(err);
  process.exit(1);
});
