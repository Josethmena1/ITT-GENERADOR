import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from './auth.js';

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({
        error: 'Debes iniciar sesión para realizar esta acción.',
      });
      return;
    }

    if (!allowedRoles.includes(req.user.rol)) {
      res.status(403).json({
        error: 'No tienes permisos suficientes para acceder a esta función.',
      });
      return;
    }

    next();
  };
}
