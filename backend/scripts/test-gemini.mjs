import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { z } from 'zod';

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

// PNG válido de 2x2 píxeles (azul corporativo) para prueba multimodal sin dependencias externas
const TEST_IMAGE_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEklEQVR42mNkYPhfz8DAwMAAABQABwE4b5s9AAAAAElFTkSuQmCC';

function diagnoseGeminiError(err) {
  const status = err?.status ?? err?.statusCode ?? err?.response?.status;
  const message = String(err?.message || err || 'Error desconocido');

  console.error('\n❌ Error al conectar con Gemini:');
  if (status === 400 || status === 403 || /\b(400|403|API_KEY_INVALID|PERMISSION_DENIED)\b/i.test(message)) {
    console.error('  Diagnóstico [400/403]: Clave de API inválida, expirada o API Generative Language restringida.');
    console.error('  Acción: Verifica tu GEMINI_API_KEY en Google AI Studio (sin restricciones incompatibles).');
  } else if (status === 404 || /\b(404|NOT_FOUND)\b/i.test(message)) {
    console.error(`  Diagnóstico [404]: El modelo "${GEMINI_MODEL}" no está disponible para tu clave o región.`);
    console.error('  Acción: Prueba cambiando GEMINI_MODEL=gemini-3.8-flash en backend/.env.');
  } else if (status === 429 || /\b(429|RESOURCE_EXHAUSTED|quota)\b/i.test(message)) {
    console.error('  Diagnóstico [429]: Cuota excedida o límite de solicitudes por minuto alcanzado.');
    console.error('  Acción: Espera un minuto y vuelve a intentarlo, o revisa tu cuota en Google AI Studio.');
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

  // 2. Prueba multimodal (texto + imagen inline)
  const imgController = new AbortController();
  const imgTimer = setTimeout(() => imgController.abort(), GEMINI_TIMEOUT_MS);
  try {
    const imgRes = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            { text: 'Describe brevemente en español qué ves en esta imagen de prueba (color y formato).' },
            {
              inlineData: {
                mimeType: 'image/png',
                data: TEST_IMAGE_BASE64,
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
