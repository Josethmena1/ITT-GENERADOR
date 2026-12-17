import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { supabaseAdmin } from '../lib/supabaseAdmin.js';
import { BUCKETS, getSignedUrl } from '../services/storage.service.js';

export const authRouter = Router();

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
