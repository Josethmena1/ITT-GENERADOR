import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { env } from '../config/env.js';
import { supabaseAdmin } from '../lib/supabaseAdmin.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/requireRole.js';
import { DEFAULT_GEMINI_SYSTEM_PROMPT } from '../schemas/report.schema.js';
import { logActivity } from '../services/audit.service.js';
import { inspectLetterheadPdf } from '../services/pdf.service.js';
import {
  BUCKETS,
  getSignedUrl,
  removePrivateFile,
  uploadPrivateFile,
} from '../services/storage.service.js';

export const adminRouter = Router();
adminRouter.use(requireAuth, requireRole('admin'));

const logoUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)) {
      cb(new Error('El logo debe ser PNG, JPG o WEBP.'));
      return;
    }
    cb(null, true);
  },
});

const letterheadPdfUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype !== 'application/pdf') {
      cb(new Error('El membrete debe ser un archivo PDF (.pdf).'));
      return;
    }
    cb(null, true);
  },
});

async function buildConfigResponse(data: Record<string, unknown>) {
  let logoUrl = '/assets/logo.png';
  const logoPath = typeof data.logo_storage_path === 'string' ? data.logo_storage_path : null;
  if (logoPath) {
    try {
      logoUrl = await getSignedUrl(BUCKETS.BRAND, logoPath, 3600);
    } catch {
      logoUrl = '/assets/logo.png';
    }
  }

  let membretePdfUrl: string | null = null;
  const pdfPath =
    typeof data.membrete_pdf_storage_path === 'string'
      ? data.membrete_pdf_storage_path
      : null;
  if (pdfPath) {
    try {
      membretePdfUrl = await getSignedUrl(BUCKETS.BRAND, pdfPath, 3600);
    } catch {
      membretePdfUrl = null;
    }
  }

  return {
    ...data,
    logo_url: logoUrl,
    membrete_pdf_url: membretePdfUrl,
    membrete_margen_top:
      typeof data.membrete_margen_top === 'number' ? data.membrete_margen_top : 110,
    membrete_margen_bottom:
      typeof data.membrete_margen_bottom === 'number' ? data.membrete_margen_bottom : 95,
    membrete_margen_left:
      typeof data.membrete_margen_left === 'number' ? data.membrete_margen_left : 48,
    membrete_margen_right:
      typeof data.membrete_margen_right === 'number' ? data.membrete_margen_right : 48,
    membrete_mostrar_paginacion:
      typeof data.membrete_mostrar_paginacion === 'boolean'
        ? data.membrete_mostrar_paginacion
        : true,
  };
}

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[a-z0-9._-]{3,30}$/,
    'El usuario debe tener entre 3 y 30 caracteres (letras, números, punto, guion o guion bajo).'
  );

// --- USUARIOS ---
adminRouter.get('/users', async (_req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('usuarios')
      .select('id, email, username, nombre_completo, rol, activo, created_at')
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json({ users: data || [] });
  } catch {
    res.status(500).json({ error: 'No se pudieron cargar los usuarios.' });
  }
});

adminRouter.post('/users', async (req, res) => {
  try {
    const body = z
      .object({
        email: z.string().trim().email('Correo inválido'),
        username: usernameSchema.optional().or(z.literal('')),
        nombre_completo: z.string().trim().min(2, 'Nombre obligatorio'),
        rol: z.enum(['tecnico', 'encargado', 'admin']),
        mode: z.enum(['invite', 'password']).default('invite'),
        password: z.string().min(8, 'La contraseña debe tener mínimo 8 caracteres').optional(),
      })
      .parse(req.body);

    const normalizedUsername = body.username ? body.username.toLowerCase() : null;
    if (normalizedUsername) {
      const { data: existingUsername } = await supabaseAdmin
        .from('usuarios')
        .select('id')
        .ilike('username', normalizedUsername)
        .maybeSingle();

      if (existingUsername) {
        res.status(400).json({ error: 'Ese nombre de usuario ya está en uso.' });
        return;
      }
    }

    let userId: string | undefined;

    if (body.mode === 'password') {
      if (!body.password) {
        res.status(400).json({ error: 'Ingresa una contraseña de al menos 8 caracteres.' });
        return;
      }
      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email: body.email,
        password: body.password,
        email_confirm: true,
        user_metadata: { nombre_completo: body.nombre_completo },
      });
      if (error || !data.user) {
        res.status(400).json({ error: error?.message || 'No se pudo crear el usuario.' });
        return;
      }
      userId = data.user.id;
    } else {
      const { data, error } = await supabaseAdmin.auth.admin.inviteUserByEmail(body.email, {
        redirectTo: `${env.FRONTEND_URL}/restablecer-contrasena`,
        data: { nombre_completo: body.nombre_completo },
      });
      if (error || !data.user) {
        res.status(400).json({ error: error?.message || 'No se pudo enviar la invitación.' });
        return;
      }
      userId = data.user.id;
    }

    const { data: profile, error: profErr } = await supabaseAdmin
      .from('usuarios')
      .upsert({
        id: userId,
        email: body.email,
        username: normalizedUsername,
        nombre_completo: body.nombre_completo,
        rol: body.rol,
        activo: true,
      })
      .select('id, email, username, nombre_completo, rol, activo, created_at')
      .single();

    if (profErr) throw profErr;

    await logActivity({
      usuarioId: req.user!.id,
      accion: 'admin_usuario',
      detalle: { accion: body.mode, target_email: body.email, username: normalizedUsername, rol: body.rol },
    });

    res.status(201).json({ user: profile });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.issues[0]?.message || 'Datos de usuario inválidos.' });
      return;
    }
    res.status(500).json({ error: 'No se pudo crear o invitar al usuario.' });
  }
});

adminRouter.patch('/users/:id', async (req, res) => {
  try {
    const body = z
      .object({
        nombre_completo: z.string().trim().min(2).optional(),
        username: usernameSchema.nullable().optional().or(z.literal('')),
        rol: z.enum(['tecnico', 'encargado', 'admin']).optional(),
        activo: z.boolean().optional(),
      })
      .parse(req.body);

    if (req.params.id === req.user!.id && body.activo === false) {
      res.status(400).json({ error: 'No puedes desactivar tu propia cuenta.' });
      return;
    }

    const updatePayload: Record<string, unknown> = { ...body };
    if (body.username !== undefined) {
      const normalized = body.username ? body.username.toLowerCase() : null;
      if (normalized) {
        const { data: conflict } = await supabaseAdmin
          .from('usuarios')
          .select('id')
          .ilike('username', normalized)
          .neq('id', req.params.id)
          .maybeSingle();

        if (conflict) {
          res.status(400).json({ error: 'Ese nombre de usuario ya está en uso.' });
          return;
        }
      }
      updatePayload.username = normalized;
    }

    const { data, error } = await supabaseAdmin
      .from('usuarios')
      .update(updatePayload)
      .eq('id', req.params.id)
      .select('id, email, username, nombre_completo, rol, activo, created_at')
      .single();

    if (error || !data) throw error;

    await logActivity({
      usuarioId: req.user!.id,
      accion: 'admin_usuario',
      detalle: { target_id: req.params.id, cambios: updatePayload },
    });

    res.json({ user: data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.issues[0]?.message || 'Datos inválidos.' });
      return;
    }
    res.status(400).json({ error: 'No se pudo actualizar el usuario.' });
  }
});

// --- CLIENTES ---
adminRouter.get('/clients', async (_req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('clientes')
      .select('*')
      .order('nombre', { ascending: true });
    if (error) throw error;
    res.json({ clients: data || [] });
  } catch {
    res.status(500).json({ error: 'No se pudieron cargar los clientes.' });
  }
});

adminRouter.patch('/clients/:id', async (req, res) => {
  try {
    const body = z
      .object({
        nombre: z.string().trim().min(2).optional(),
        contacto: z.string().trim().nullable().optional(),
        correo: z.string().trim().nullable().optional(),
        telefono: z.string().trim().nullable().optional(),
        activo: z.boolean().optional(),
      })
      .parse(req.body);

    const { data, error } = await supabaseAdmin
      .from('clientes')
      .update(body)
      .eq('id', req.params.id)
      .select('*')
      .single();
    if (error || !data) throw error;

    await logActivity({
      usuarioId: req.user!.id,
      accion: 'admin_cliente',
      detalle: { client_id: req.params.id },
    });

    res.json({ client: data });
  } catch {
    res.status(400).json({ error: 'No se pudo actualizar el cliente.' });
  }
});

// --- CONFIGURACIÓN (MEMBRETE Y PROMPT GEMINI) ---
adminRouter.get('/config', async (_req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('configuracion')
      .select('*')
      .eq('id', 1)
      .single();
    if (error || !data) throw error;

    const config = await buildConfigResponse(data);

    res.json({
      config,
      defaultPrompt: DEFAULT_GEMINI_SYSTEM_PROMPT,
    });
  } catch {
    res.status(500).json({ error: 'No se pudo cargar la configuración.' });
  }
});

adminRouter.patch('/config', async (req, res) => {
  try {
    const body = z
      .object({
        nombre_empresa: z.string().trim().min(1).optional(),
        color_primario: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Color HEX inválido').optional(),
        color_secundario: z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Color HEX inválido').optional(),
        fuente: z.string().trim().min(1).optional(),
        pie_direccion: z.string().trim().min(1).optional(),
        pie_telefono: z.string().trim().min(1).optional(),
        pie_correo: z.string().trim().min(1).optional(),
        pie_web: z.string().trim().min(1).optional(),
        plantilla_html_custom: z.string().nullable().optional(),
        gemini_system_prompt: z.string().trim().min(20).optional(),
        membrete_margen_top: z.number().int().min(0).max(400).optional(),
        membrete_margen_bottom: z.number().int().min(0).max(400).optional(),
        membrete_margen_left: z.number().int().min(0).max(400).optional(),
        membrete_margen_right: z.number().int().min(0).max(400).optional(),
        membrete_mostrar_paginacion: z.boolean().optional(),
      })
      .parse(req.body);

    const { data, error } = await supabaseAdmin
      .from('configuracion')
      .update({ ...body, updated_by: req.user!.id })
      .eq('id', 1)
      .select('*')
      .single();

    if (error || !data) throw error;

    await logActivity({
      usuarioId: req.user!.id,
      accion: 'admin_config',
      detalle: { campos: Object.keys(body) },
    });

    const config = await buildConfigResponse(data);
    res.json({ config });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.issues[0]?.message || 'Revisa los valores de configuración.' });
      return;
    }
    res.status(500).json({ error: 'No se pudo guardar la configuración.' });
  }
});

adminRouter.post('/config/reset-prompt', async (req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('configuracion')
      .update({
        gemini_system_prompt: DEFAULT_GEMINI_SYSTEM_PROMPT,
        updated_by: req.user!.id,
      })
      .eq('id', 1)
      .select('*')
      .single();
    if (error || !data) throw error;

    await logActivity({
      usuarioId: req.user!.id,
      accion: 'admin_config',
      detalle: { reset_prompt: true },
    });

    res.json({ config: data });
  } catch {
    res.status(500).json({ error: 'No se pudo restaurar el prompt por defecto.' });
  }
});

adminRouter.post(
  '/config/logo',
  (req, res, next) => {
    logoUpload.single('logo')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err.message || 'Logo inválido.' });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Selecciona un archivo de imagen para el logo.' });
        return;
      }

      const ext =
        req.file.mimetype === 'image/webp'
          ? 'webp'
          : req.file.mimetype === 'image/jpeg'
            ? 'jpg'
            : 'png';
      const storagePath = `logo/corporate_logo.${ext}`;

      await uploadPrivateFile({
        bucket: BUCKETS.BRAND,
        path: storagePath,
        buffer: req.file.buffer,
        contentType: req.file.mimetype,
        upsert: true,
      });

      const { data, error } = await supabaseAdmin
        .from('configuracion')
        .update({ logo_storage_path: storagePath, updated_by: req.user!.id })
        .eq('id', 1)
        .select('*')
        .single();

      if (error || !data) throw error;

      const config = await buildConfigResponse(data);
      await logActivity({
        usuarioId: req.user!.id,
        accion: 'admin_config',
        detalle: { logo_actualizado: true },
      });

      res.json({ config });
    } catch {
      res.status(500).json({ error: 'No se pudo subir el nuevo logo.' });
    }
  }
);

adminRouter.post(
  '/config/letterhead-pdf',
  (req, res, next) => {
    letterheadPdfUpload.single('pdf')(req, res, (err) => {
      if (err) {
        res.status(400).json({
          error:
            err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
              ? 'El archivo PDF supera el límite permitido de 15 MB.'
              : err.message || 'Archivo PDF inválido.',
        });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'Selecciona un archivo PDF para el membrete.' });
        return;
      }

      const magic = req.file.buffer.subarray(0, 5).toString('ascii');
      if (magic !== '%PDF-') {
        res.status(400).json({ error: 'El archivo seleccionado no es un PDF válido.' });
        return;
      }

      let pdfInfo;
      try {
        pdfInfo = await inspectLetterheadPdf(req.file.buffer);
      } catch {
        res.status(400).json({
          error: 'No se pudo leer el PDF. Asegúrate de que no esté dañado ni protegido con contraseña.',
        });
        return;
      }

      const storagePath = 'letterhead/membrete.pdf';
      await uploadPrivateFile({
        bucket: BUCKETS.BRAND,
        path: storagePath,
        buffer: req.file.buffer,
        contentType: 'application/pdf',
        upsert: true,
      });

      const originalName = req.file.originalname.trim().slice(0, 120) || 'membrete.pdf';
      const { data, error } = await supabaseAdmin
        .from('configuracion')
        .update({
          membrete_pdf_storage_path: storagePath,
          membrete_pdf_filename: originalName,
          updated_by: req.user!.id,
        })
        .eq('id', 1)
        .select('*')
        .single();

      if (error || !data) {
        const msg =
          error && /membrete_pdf_storage_path/i.test(error.message || '')
            ? 'Falta ejecutar la migración supabase/migrations/005_membrete_pdf.sql en Supabase.'
            : 'No se pudo guardar la referencia del membrete PDF.';
        res.status(500).json({ error: msg });
        return;
      }

      await logActivity({
        usuarioId: req.user!.id,
        accion: 'admin_config',
        detalle: {
          membrete_pdf_actualizado: true,
          filename: originalName,
          page_count: pdfInfo.pageCount,
          format: pdfInfo.formatLabel,
        },
      });

      const config = await buildConfigResponse(data);
      res.json({
        config,
        pdf_info: {
          page_count: pdfInfo.pageCount,
          format_label: pdfInfo.formatLabel,
        },
      });
    } catch (err) {
      const msg =
        err instanceof Error && /mime|not allowed|application\/pdf/i.test(err.message)
          ? 'El bucket brand-assets aún no permite PDF. Ejecuta supabase/migrations/005_membrete_pdf.sql en Supabase.'
          : err instanceof Error
            ? err.message
            : 'No se pudo subir el membrete PDF.';
      res.status(500).json({ error: msg });
    }
  }
);

adminRouter.delete('/config/letterhead-pdf', async (req, res) => {
  try {
    const { data: current } = await supabaseAdmin
      .from('configuracion')
      .select('membrete_pdf_storage_path')
      .eq('id', 1)
      .single();

    if (current?.membrete_pdf_storage_path) {
      await removePrivateFile(BUCKETS.BRAND, current.membrete_pdf_storage_path).catch(
        () => {}
      );
    }

    const { data, error } = await supabaseAdmin
      .from('configuracion')
      .update({
        membrete_pdf_storage_path: null,
        membrete_pdf_filename: null,
        updated_by: req.user!.id,
      })
      .eq('id', 1)
      .select('*')
      .single();

    if (error || !data) throw error;

    await logActivity({
      usuarioId: req.user!.id,
      accion: 'admin_config',
      detalle: { membrete_pdf_eliminado: true },
    });

    const config = await buildConfigResponse(data);
    res.json({ config });
  } catch {
    res.status(500).json({ error: 'No se pudo quitar el membrete PDF.' });
  }
});

// --- REGISTRO DE ACTIVIDAD ---
adminRouter.get('/activity', async (_req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('registro_actividad')
      .select(
        'id, informe_id, usuario_id, accion, detalle, created_at, usuario:usuarios(nombre_completo, email)'
      )
      .order('created_at', { ascending: false })
      .limit(100);
    if (error) throw error;
    res.json({ activity: data || [] });
  } catch {
    res.status(500).json({ error: 'No se pudo cargar el registro de actividad.' });
  }
});
