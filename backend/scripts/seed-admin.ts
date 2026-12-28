import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';

const seedEnvSchema = z.object({
  SUPABASE_URL: z.string().url('SUPABASE_URL inválida en backend/.env'),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1, 'Falta SUPABASE_SERVICE_ROLE_KEY en backend/.env'),
});

const parsedEnv = seedEnvSchema.safeParse(process.env);
if (!parsedEnv.success) {
  console.error('❌ Error de variables de entorno:', parsedEnv.error.issues.map((i) => i.message).join(', '));
  process.exit(1);
}

function getArg(name: string): string | undefined {
  const idx = process.argv.indexOf(`--${name}`);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  return undefined;
}

const email = getArg('email') || process.env.ADMIN_EMAIL;
const username = (getArg('username') || process.env.ADMIN_USERNAME)?.trim().toLowerCase() || null;
const password = getArg('password') || process.env.ADMIN_PASSWORD;
const nombreCompleto = getArg('name') || process.env.ADMIN_NAME || 'Administrador ITT';

if (!email || !password || password.length < 8) {
  console.error(
    '\nUso:\n  npm run seed:admin -- --email admin@ittingenieria.com --password "TuPasswordSegura123" --name "Nombre Admin"\n'
  );
  console.error('La contraseña debe tener al menos 8 caracteres.');
  process.exit(1);
}

const supabase = createClient(
  parsedEnv.data.SUPABASE_URL,
  parsedEnv.data.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

async function main() {
  const { data: created, error: createError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { nombre_completo: nombreCompleto },
  });

  if (createError || !created.user) {
    console.error('❌ No se pudo crear el usuario en Supabase Auth:', createError?.message);
    process.exit(1);
  }

  const { error: profileError } = await supabase.from('usuarios').upsert({
    id: created.user.id,
    email,
    username,
    nombre_completo: nombreCompleto,
    rol: 'admin',
    activo: true,
  });

  if (profileError) {
    console.error('❌ Usuario creado en Auth pero falló insertar en public.usuarios:', profileError.message);
    process.exit(1);
  }

  console.log(`✅ Administrador creado correctamente: ${email} (${nombreCompleto})`);
}

main().catch((err) => {
  console.error('❌ Error inesperado:', err instanceof Error ? err.message : err);
  process.exit(1);
});
