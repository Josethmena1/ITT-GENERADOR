import { createClient } from '@supabase/supabase-js';
import { Router } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import { supabaseAdmin } from '../lib/supabaseAdmin.js';
import { requireAuth } from '../middleware/auth.js';
import { authLoginRateLimiter } from '../middleware/rateLimit.js';
import { BUCKETS, getSignedUrl } from '../services/storage.service.js';

export const authRouter = Router();

function createEphemeralAuthClient() {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

async function resolveEmailFromIdentifier(identifier: string): Promise<{
  email: string | null;
  inactive?: boolean;
}> {
  const trimmed = identifier.trim();
  if (trimmed.includes('@')) {
    const email = trimmed.toLowerCase();
    const { data: userRow } = await supabaseAdmin
      .from('usuarios')
      .select('email, activo')
      .ilike('email', email)
      .maybeSingle();

    if (userRow && !userRow.activo) {
      return { email: null, inactive: true };
    }
    return { email: userRow?.email || email };
  }

  const { data: userRow } = await supabaseAdmin
    .from('usuarios')
    .select('email, activo')
    .ilike('username', trimmed)
    .maybeSingle();

  if (!userRow) return { email: null };
  if (!userRow.activo) return { email: null, inactive: true };
  return { email: userRow.email };
}

authRouter.post('/login', authLoginRateLimiter, async (req, res) => {
  try {
    const body = z
      .object({
        identifier: z.string().trim().min(2, 'Ingresa tu correo electrónico o usuario.'),
        password: z.string().min(1, 'Ingresa tu contraseña.'),
      })
      .parse(req.body);

    const resolved = await resolveEmailFromIdentifier(body.identifier);
    if (resolved.inactive) {
      res.status(403).json({
        error: 'Tu usuario se encuentra desactivado. Contacta al administrador.',
      });
      return;
    }

    if (!resolved.email) {
      res.status(401).json({
        error: 'Usuario o contraseña incorrectos. Verifica tus datos e intenta nuevamente.',
      });
      return;
    }

    const authClient = createEphemeralAuthClient();
    const { data, error } = await authClient.auth.signInWithPassword({
      email: resolved.email,
      password: body.password,
    });

    if (error || !data.session) {
      res.status(401).json({
        error: 'Usuario o contraseña incorrectos. Verifica tus datos e intenta nuevamente.',
      });
      return;
    }

    res.json({
      session: {
        access_token: data.session.access_token,
        refresh_token: data.session.refresh_token,
      },
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    res.status(500).json({
      error: 'No pudimos iniciar sesión en este momento. Intenta nuevamente.',
    });
  }
});

authRouter.post('/recover', authLoginRateLimiter, async (req, res) => {
  try {
    const body = z
      .object({
        identifier: z.string().trim().min(2, 'Ingresa tu correo electrónico o usuario.'),
      })
      .parse(req.body);

    const resolved = await resolveEmailFromIdentifier(body.identifier);
    if (resolved.email) {
      const authClient = createEphemeralAuthClient();
      await authClient.auth
        .resetPasswordForEmail(resolved.email, {
          redirectTo: `${env.FRONTEND_URL}/restablecer-contrasena`,
        })
        .catch(() => {});
    }

    // Siempre responder igual para evitar enumeración de cuentas
    res.json({
      message:
        'Si tu cuenta está registrada, recibirás un enlace en tu correo para restablecer tu contraseña.',
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.issues[0]?.message || 'Ingresa tu correo o usuario.' });
      return;
    }
    res.status(500).json({
      error: 'No pudimos procesar la solicitud en este momento. Intenta en unos minutos.',
    });
  }
});

authRouter.get('/me', requireAuth, async (req, res) => {
  try {
    const { data: config } = await supabaseAdmin
      .from('configuracion')
      .select(
        'nombre_empresa, color_primario, color_secundario, fuente, logo_storage_path, pie_direccion, pie_telefono, pie_correo, pie_web'
      )
      .eq('id', 1)
      .single();

    let logoUrl = '/assets/logo.png';
    if (config?.logo_storage_path) {
      try {
        logoUrl = await getSignedUrl(BUCKETS.BRAND, config.logo_storage_path, 3600);
      } catch {
        logoUrl = '/assets/logo.png';
      }
    }

    res.json({
      user: req.user,
      branding: config
        ? {
            nombre_empresa: config.nombre_empresa,
            color_primario: config.color_primario,
            color_secundario: config.color_secundario,
            fuente: config.fuente,
            logo_url: logoUrl,
            pie_direccion: config.pie_direccion,
            pie_telefono: config.pie_telefono,
            pie_correo: config.pie_correo,
            pie_web: config.pie_web,
          }
        : null,
    });
  } catch {
    res.status(500).json({ error: 'No se pudo cargar el perfil del usuario.' });
  }
});
