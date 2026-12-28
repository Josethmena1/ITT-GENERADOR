import type { NextFunction, Request, Response } from 'express';
import { supabaseAdmin } from '../lib/supabaseAdmin.js';

export type UserRole = 'tecnico' | 'encargado' | 'admin';

export interface AuthenticatedUser {
  id: string;
  email: string;
  username?: string | null;
  nombre_completo: string;
  rol: UserRole;
  activo: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      accessToken?: string;
    }
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        error: 'Tu sesión no es válida o expiró. Por favor inicia sesión nuevamente.',
      });
      return;
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({
        error: 'Tu sesión no es válida. Por favor inicia sesión nuevamente.',
      });
      return;
    }

    const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token);
    if (authError || !authData.user) {
      res.status(401).json({
        error: 'Tu sesión expiró. Vuelve a iniciar sesión para continuar.',
      });
      return;
    }

    const { data: usuario, error: profileError } = await supabaseAdmin
      .from('usuarios')
      .select('id, email, username, nombre_completo, rol, activo')
      .eq('id', authData.user.id)
      .single();

    if (profileError || !usuario) {
      res.status(403).json({
        error: 'Tu cuenta aún no tiene un perfil asignado. Contacta al administrador.',
      });
      return;
    }

    if (!usuario.activo) {
      res.status(403).json({
        error: 'Tu usuario se encuentra desactivado. Contacta al administrador.',
      });
      return;
    }

    req.user = usuario as AuthenticatedUser;
    req.accessToken = token;
    next();
  } catch {
    res.status(500).json({
      error: 'No pudimos verificar tu sesión en este momento. Intenta de nuevo.',
    });
  }
}
