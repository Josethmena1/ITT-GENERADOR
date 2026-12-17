import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  GEMINI_API_KEY: z
    .string({ required_error: 'Falta GEMINI_API_KEY en backend/.env' })
    .min(1, 'GEMINI_API_KEY no puede estar vacía en backend/.env'),
  GEMINI_MODEL: z.string().min(1).default('gemini-4-hydrogen'),
  GEMINI_THINKING_LEVEL: z
    .enum(['MINIMAL', 'LOW', 'MEDIUM', 'HIGH'])
    .default('LOW'),
  GEMINI_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .positive('GEMINI_TIMEOUT_MS debe ser un número positivo')
    .default(60000),
  SUPABASE_URL: z
    .string({ required_error: 'Falta SUPABASE_URL en backend/.env' })
    .url('SUPABASE_URL debe ser una URL válida (ej. https://xxxx.supabase.co)'),
  SUPABASE_SERVICE_ROLE_KEY: z
    .string({ required_error: 'Falta SUPABASE_SERVICE_ROLE_KEY en backend/.env' })
    .min(1, 'SUPABASE_SERVICE_ROLE_KEY no puede estar vacía en backend/.env'),
  FRONTEND_URL: z
    .string()
    .url('FRONTEND_URL debe ser una URL válida')
    .default('http://localhost:5173'),
  PORT: z.coerce.number().int().positive().default(3001),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('\n❌ Error de configuración en variables de entorno del backend:');
  for (const issue of parsed.error.issues) {
    const campo = issue.path.join('.') || 'ENV';
    console.error(`  - ${campo}: ${issue.message}`);
  }
  console.error('\nRevisa el archivo backend/.env basándote en backend/.env.example.\n');
  process.exit(1);
}

export const env = parsed.data;
