import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { supabaseAdmin } from '../lib/supabaseAdmin.js';
import { requireAuth } from '../middleware/auth.js';
import { requireRole } from '../middleware/requireRole.js';
import { GeneratedReportSchema } from '../schemas/report.schema.js';
import { logActivity } from '../services/audit.service.js';
import {
  generateReportPdfBuffer,
  generateReportPreviewHtml,
  type BrandConfig,
  type PdfPhotoItem,
} from '../services/pdf.service.js';
import {
  BUCKETS,
  buildReportPdfFilename,
  downloadPrivateFile,
  getSignedUrl,
  removePrivateFile,
  uploadPrivateFile,
} from '../services/storage.service.js';

export const reportsRouter = Router();
reportsRouter.use(requireAuth);

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_IMAGES_PER_REPORT = 15;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_TYPES.has(file.mimetype)) {
      cb(new Error('Solo se permiten imágenes JPG, PNG o WEBP.'));
      return;
    }
    cb(null, true);
  },
});

const createReportSchema = z.object({
  cliente_id: z.string().uuid().nullable().optional(),
  cliente_nombre: z.string().trim().min(1, 'El nombre del cliente es obligatorio.'),
  servicio_o_proyecto: z.string().trim().min(1, 'El servicio o proyecto es obligatorio.'),
  sitio: z.string().trim().optional().default(''),
  fecha_servicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  equipos_intervenidos: z.string().trim().nullable().optional(),
  actividades_texto_original: z.string().optional().default(''),
});

const updateReportSchema = z.object({
  cliente_id: z.string().uuid().nullable().optional(),
  cliente_nombre: z.string().trim().min(1).optional(),
  servicio_o_proyecto: z.string().trim().min(1).optional(),
  sitio: z.string().trim().optional(),
  fecha_servicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  equipos_intervenidos: z.string().trim().nullable().optional(),
  actividades_texto_original: z.string().optional(),
  contenido_json_editado: GeneratedReportSchema.nullable().optional(),
});

async function loadBrandConfig(): Promise<BrandConfig> {
  const { data } = await supabaseAdmin
    .from('configuracion')
    .select('*')
    .eq('id', 1)
    .single();

  return (
    data || {
      nombre_empresa: 'ITT INGENIERÍA',
      color_primario: '#1E3A5F',
      color_secundario: '#475569',
      fuente: 'Inter',
      logo_storage_path: null,
      pie_direccion: 'Carrera 3D # 60 - 15 / Bogotá D.C - Colombia',
      pie_telefono: '(+57) (1) 746 4645 / 745 1992',
      pie_correo: 'info@ittingenieria.com / licitaciones@ittingenieria.com',
      pie_web: 'www.ittingenieria.com',
      plantilla_html_custom: null,
      membrete_pdf_storage_path: null,
      membrete_pdf_filename: null,
      membrete_margen_top: 110,
      membrete_margen_bottom: 95,
      membrete_margen_left: 48,
      membrete_margen_right: 48,
      membrete_mostrar_paginacion: true,
    }
  );
}

async function getAuthorizedReport(reportId: string, user: NonNullable<Express.Request['user']>) {
  const { data: report, error } = await supabaseAdmin
    .from('informes')
    .select('*, autor:usuarios!informes_autor_id_fkey(id, nombre_completo, email)')
    .eq('id', reportId)
    .single();

  if (error || !report) {
    return { errorStatus: 404, errorMsg: 'No encontramos el informe solicitado.' };
  }

  if (user.rol === 'tecnico' && report.autor_id !== user.id) {
    return { errorStatus: 403, errorMsg: 'Solo puedes acceder a tus propios informes.' };
  }

  if (user.rol === 'encargado' && report.estado !== 'finalizado') {
    return {
      errorStatus: 403,
      errorMsg: 'El encargado solo tiene acceso a informes finalizados.',
    };
  }

  return { report };
}

// Clientes para autocompletado
reportsRouter.get('/clients', async (_req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('clientes')
      .select('id, nombre, contacto, correo, telefono')
      .eq('activo', true)
      .order('nombre', { ascending: true });

    if (error) throw error;
    res.json({ clients: data || [] });
  } catch {
    res.status(500).json({ error: 'No se pudo cargar la lista de clientes.' });
  }
});

reportsRouter.post('/clients', requireRole('tecnico', 'admin'), async (req, res) => {
  try {
    const body = z
      .object({
        nombre: z.string().trim().min(2, 'Ingresa al menos 2 caracteres para el cliente.'),
        contacto: z.string().trim().optional(),
        correo: z.string().trim().email('Correo inválido').optional().or(z.literal('')),
        telefono: z.string().trim().optional(),
      })
      .parse(req.body);

    const { data: existing } = await supabaseAdmin
      .from('clientes')
      .select('id, nombre')
      .ilike('nombre', body.nombre)
      .maybeSingle();

    if (existing) {
      res.json({ client: existing });
      return;
    }

    const { data, error } = await supabaseAdmin
      .from('clientes')
      .insert({
        nombre: body.nombre,
        contacto: body.contacto || null,
        correo: body.correo || null,
        telefono: body.telefono || null,
        created_by: req.user!.id,
      })
      .select('id, nombre, contacto, correo, telefono')
      .single();

    if (error) throw error;
    res.status(201).json({ client: data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.issues[0]?.message || 'Datos de cliente inválidos.' });
      return;
    }
    res.status(500).json({ error: 'No se pudo guardar el cliente.' });
  }
});

// Lista de técnicos (para filtro del encargado/admin)
reportsRouter.get('/technicians', requireRole('encargado', 'admin'), async (_req, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('usuarios')
      .select('id, nombre_completo, email')
      .in('rol', ['tecnico', 'admin'])
      .order('nombre_completo', { ascending: true });
    if (error) throw error;
    res.json({ technicians: data || [] });
  } catch {
    res.status(500).json({ error: 'No se pudo cargar la lista de técnicos.' });
  }
});

// Listar informes según rol
reportsRouter.get('/', async (req, res) => {
  try {
    const user = req.user!;
    const estado = typeof req.query.estado === 'string' ? req.query.estado : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const cliente = typeof req.query.cliente === 'string' ? req.query.cliente.trim().toLowerCase() : '';
    const tecnicoId = typeof req.query.tecnicoId === 'string' ? req.query.tecnicoId : '';
    const servicio = typeof req.query.servicio === 'string' ? req.query.servicio.trim().toLowerCase() : '';
    const fechaDesde = typeof req.query.fechaDesde === 'string' ? req.query.fechaDesde : '';
    const fechaHasta = typeof req.query.fechaHasta === 'string' ? req.query.fechaHasta : '';

    let query = supabaseAdmin
      .from('informes')
      .select(
        'id, cliente_id, cliente_nombre, servicio_o_proyecto, sitio, fecha_servicio, autor_id, estado, version_actual, enviado_al_cliente, created_at, updated_at, autor:usuarios!informes_autor_id_fkey(id, nombre_completo, email)'
      )
      .order('updated_at', { ascending: false });

    if (user.rol === 'tecnico') {
      query = query.eq('autor_id', user.id);
      if (estado === 'borrador' || estado === 'finalizado') {
        query = query.eq('estado', estado);
      }
    } else if (user.rol === 'encargado') {
      query = query.eq('estado', 'finalizado');
    } else if (estado === 'borrador' || estado === 'finalizado') {
      query = query.eq('estado', estado);
    }

    if (tecnicoId && user.rol !== 'tecnico') {
      query = query.eq('autor_id', tecnicoId);
    }
    if (fechaDesde) {
      query = query.gte('fecha_servicio', fechaDesde);
    }
    if (fechaHasta) {
      query = query.lte('fecha_servicio', fechaHasta);
    }

    const { data, error } = await query;
    if (error) throw error;

    const filtered = (data || []).filter((r) => {
      if (cliente && !r.cliente_nombre.toLowerCase().includes(cliente)) return false;
      if (servicio && !r.servicio_o_proyecto.toLowerCase().includes(servicio)) return false;
      if (search) {
        const autorNombre = (r.autor as { nombre_completo?: string } | null)?.nombre_completo || '';
        const haystack = `${r.cliente_nombre} ${r.servicio_o_proyecto} ${r.sitio} ${autorNombre}`.toLowerCase();
        if (!haystack.includes(search)) return false;
      }
      return true;
    });

    res.json({ reports: filtered });
  } catch {
    res.status(500).json({ error: 'No se pudieron cargar los informes.' });
  }
});

// Detalle de un informe con imágenes y versiones
reportsRouter.get('/:id', async (req, res) => {
  try {
    const reportId = String(req.params.id);
    const authz = await getAuthorizedReport(reportId, req.user!);
    if ('errorStatus' in authz) {
      res.status(authz.errorStatus!).json({ error: authz.errorMsg });
      return;
    }

    const { data: images } = await supabaseAdmin
      .from('imagenes')
      .select('*')
      .eq('informe_id', reportId)
      .order('orden', { ascending: true });

    const imagesWithUrls = await Promise.all(
      (images || []).map(async (img) => {
        let signedUrl = '';
        try {
          signedUrl = await getSignedUrl(BUCKETS.IMAGES, img.storage_path, 3600);
        } catch {
          signedUrl = '';
        }
        return { ...img, signed_url: signedUrl };
      })
    );

    const { data: versions } = await supabaseAdmin
      .from('versiones_informe')
      .select('id, numero_version, nombre_archivo, generado_por, created_at')
      .eq('informe_id', reportId)
      .order('numero_version', { ascending: false });

    res.json({
      report: authz.report,
      images: imagesWithUrls,
      versions: versions || [],
    });
  } catch {
    res.status(500).json({ error: 'No se pudo cargar el detalle del informe.' });
  }
});

// Crear borrador
reportsRouter.post('/', requireRole('tecnico', 'admin'), async (req, res) => {
  try {
    const body = createReportSchema.parse(req.body);
    const { data, error } = await supabaseAdmin
      .from('informes')
      .insert({
        cliente_id: body.cliente_id ?? null,
        cliente_nombre: body.cliente_nombre,
        servicio_o_proyecto: body.servicio_o_proyecto,
        sitio: body.sitio || '',
        fecha_servicio: body.fecha_servicio || new Date().toISOString().slice(0, 10),
        equipos_intervenidos: body.equipos_intervenidos ?? null,
        autor_id: req.user!.id,
        actividades_texto_original: body.actividades_texto_original || '',
        estado: 'borrador',
      })
      .select('*')
      .single();

    if (error || !data) throw error;

    await logActivity({
      informeId: data.id,
      usuarioId: req.user!.id,
      accion: 'crear',
      detalle: { cliente: data.cliente_nombre, servicio: data.servicio_o_proyecto },
    });

    res.status(201).json({ report: data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: err.issues[0]?.message || 'Revisa los datos ingresados.' });
      return;
    }
    res.status(500).json({ error: 'No se pudo crear el borrador del informe.' });
  }
});

// Actualizar borrador o contenido editado
reportsRouter.patch('/:id', requireRole('tecnico', 'admin'), async (req, res) => {
  try {
    const reportId = String(req.params.id);
    const authz = await getAuthorizedReport(reportId, req.user!);
    if ('errorStatus' in authz) {
      res.status(authz.errorStatus!).json({ error: authz.errorMsg });
      return;
    }

    const body = updateReportSchema.parse(req.body);
    const { data, error } = await supabaseAdmin
      .from('informes')
      .update(body)
      .eq('id', reportId)
      .select('*')
      .single();

    if (error || !data) throw error;

    await logActivity({
      informeId: data.id,
      usuarioId: req.user!.id,
      accion: 'editar',
    });

    res.json({ report: data });
  } catch (err) {
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'El contenido del informe tiene un formato inválido.' });
      return;
    }
    res.status(500).json({ error: 'No se pudieron guardar los cambios del informe.' });
  }
});

// Subir imagen comprimida
reportsRouter.post(
  '/:id/images',
  requireRole('tecnico', 'admin'),
  (req, res, next) => {
    upload.single('image')(req, res, (err) => {
      if (err) {
        res.status(400).json({
          error:
            err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE'
              ? 'La imagen supera el límite permitido de 5 MB.'
              : err.message || 'Archivo de imagen inválido.',
        });
        return;
      }
      next();
    });
  },
  async (req, res) => {
    try {
      const reportId = String(req.params.id);
      const authz = await getAuthorizedReport(reportId, req.user!);
      if ('errorStatus' in authz) {
        res.status(authz.errorStatus!).json({ error: authz.errorMsg });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: 'No se recibió ninguna imagen.' });
        return;
      }

      const { count } = await supabaseAdmin
        .from('imagenes')
        .select('id', { count: 'exact', head: true })
        .eq('informe_id', reportId);

      if ((count ?? 0) >= MAX_IMAGES_PER_REPORT) {
        res.status(400).json({
          error: `Alcanzaste el límite máximo de ${MAX_IMAGES_PER_REPORT} imágenes por informe.`,
        });
        return;
      }

      const ext =
        req.file.mimetype === 'image/png'
          ? 'png'
          : req.file.mimetype === 'image/webp'
            ? 'webp'
            : 'jpg';
      const imageId = crypto.randomUUID();
      const storagePath = `informes/${reportId}/${imageId}.${ext}`;
      const notaTecnico =
        typeof req.body.nota_tecnico === 'string' ? req.body.nota_tecnico.trim() : null;

      await uploadPrivateFile({
        bucket: BUCKETS.IMAGES,
        path: storagePath,
        buffer: req.file.buffer,
        contentType: req.file.mimetype,
      });

      const { data: inserted, error } = await supabaseAdmin
        .from('imagenes')
        .insert({
          id: imageId,
          informe_id: req.params.id,
          storage_path: storagePath,
          mime_type: req.file.mimetype,
          tamano_bytes: req.file.size,
          nota_tecnico: notaTecnico,
          orden: count ?? 0,
        })
        .select('*')
        .single();

      if (error || !inserted) throw error;

      const signedUrl = await getSignedUrl(BUCKETS.IMAGES, storagePath, 3600);
      res.status(201).json({ image: { ...inserted, signed_url: signedUrl } });
    } catch {
      res.status(500).json({ error: 'No se pudo subir la imagen. Intenta nuevamente.' });
    }
  }
);

// Reordenar o actualizar notas de imágenes
reportsRouter.patch('/:id/images/reorder', requireRole('tecnico', 'admin'), async (req, res) => {
  try {
    const reportId = String(req.params.id);
    const authz = await getAuthorizedReport(reportId, req.user!);
    if ('errorStatus' in authz) {
      res.status(authz.errorStatus!).json({ error: authz.errorMsg });
      return;
    }

    const body = z
      .object({
        items: z.array(
          z.object({
            id: z.string().uuid(),
            orden: z.number().int().min(0),
            nota_tecnico: z.string().nullable().optional(),
            descripcion_ia: z.string().nullable().optional(),
          })
        ),
      })
      .parse(req.body);

    for (const item of body.items) {
      const updatePayload: Record<string, unknown> = { orden: item.orden };
      if (item.nota_tecnico !== undefined) updatePayload.nota_tecnico = item.nota_tecnico;
      if (item.descripcion_ia !== undefined) updatePayload.descripcion_ia = item.descripcion_ia;

      await supabaseAdmin
        .from('imagenes')
        .update(updatePayload)
        .eq('id', item.id)
        .eq('informe_id', reportId);
    }

    res.json({ ok: true });
  } catch {
    res.status(400).json({ error: 'No se pudo actualizar el orden de las imágenes.' });
  }
});

// Eliminar imagen
reportsRouter.delete('/:id/images/:imageId', requireRole('tecnico', 'admin'), async (req, res) => {
  try {
    const reportId = String(req.params.id);
    const authz = await getAuthorizedReport(reportId, req.user!);
    if ('errorStatus' in authz) {
      res.status(authz.errorStatus!).json({ error: authz.errorMsg });
      return;
    }

    const { data: img } = await supabaseAdmin
      .from('imagenes')
      .select('id, storage_path')
      .eq('id', String(req.params.imageId))
      .eq('informe_id', reportId)
      .single();

    if (!img) {
      res.status(404).json({ error: 'No encontramos esa imagen.' });
      return;
    }

    await removePrivateFile(BUCKETS.IMAGES, img.storage_path).catch(() => {});
    await supabaseAdmin.from('imagenes').delete().eq('id', img.id);

    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'No se pudo eliminar la imagen.' });
  }
});

async function buildPhotoItemsForRender(
  reportId: string,
  fotosJson: Array<{ id_imagen: string; descripcion_profesional: string }>
): Promise<PdfPhotoItem[]> {
  const { data: dbImages } = await supabaseAdmin
    .from('imagenes')
    .select('id, storage_path, mime_type, nota_tecnico, descripcion_ia, orden')
    .eq('informe_id', reportId)
    .order('orden', { ascending: true });

  if (!dbImages || dbImages.length === 0) return [];

  const descById = new Map(fotosJson.map((f) => [f.id_imagen, f.descripcion_profesional]));

  const items: PdfPhotoItem[] = [];
  for (const img of dbImages) {
    try {
      const buf = await downloadPrivateFile(BUCKETS.IMAGES, img.storage_path);
      const dataUri = `data:${img.mime_type};base64,${buf.toString('base64')}`;
      items.push({
        id: img.id,
        dataUri,
        descripcion:
          descById.get(img.id) ||
          img.descripcion_ia ||
          img.nota_tecnico ||
          'Evidencia fotográfica del servicio.',
      });
    } catch {
      // Omitir imagen corrupta sin abortar el renderizado
    }
  }
  return items;
}

// Vista previa HTML con membrete
reportsRouter.get('/:id/preview-html', async (req, res) => {
  try {
    const authz = await getAuthorizedReport(req.params.id, req.user!);
    if ('errorStatus' in authz) {
      res.status(authz.errorStatus!).json({ error: authz.errorMsg });
      return;
    }

    const reportRow = authz.report;
    const parsedContent = GeneratedReportSchema.safeParse(reportRow.contenido_json_editado);
    if (!parsedContent.success) {
      res.status(400).json({
        error: 'Primero genera o completa el contenido del informe para ver la vista previa.',
      });
      return;
    }

    const brand = await loadBrandConfig();
    const photos = await buildPhotoItemsForRender(reportRow.id, parsedContent.data.fotos);
    const html = await generateReportPreviewHtml({
      report: parsedContent.data,
      photos,
      brand,
    });

    res.json({ html });
  } catch {
    res.status(500).json({ error: 'No se pudo generar la vista previa del informe.' });
  }
});

// Vista previa PDF real (con membrete PDF adjunto si está configurado)
reportsRouter.get('/:id/preview-pdf', async (req, res) => {
  try {
    const authz = await getAuthorizedReport(String(req.params.id), req.user!);
    if ('errorStatus' in authz) {
      res.status(authz.errorStatus!).json({ error: authz.errorMsg });
      return;
    }

    const reportRow = authz.report;
    const parsedContent = GeneratedReportSchema.safeParse(reportRow.contenido_json_editado);
    if (!parsedContent.success) {
      res.status(400).json({
        error: 'Primero genera o completa el contenido del informe para ver la vista previa.',
      });
      return;
    }

    const brand = await loadBrandConfig();
    const photos = await buildPhotoItemsForRender(reportRow.id, parsedContent.data.fotos);
    const pdfBuffer = await generateReportPdfBuffer({
      report: parsedContent.data,
      photos,
      brand,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="vista-previa.pdf"');
    res.setHeader('Cache-Control', 'no-store');
    res.send(pdfBuffer);
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error
          ? err.message
          : 'No se pudo generar la vista previa PDF del informe.',
    });
  }
});

// Finalizar informe y generar nueva versión PDF
reportsRouter.post('/:id/finalize', requireRole('tecnico', 'admin'), async (req, res) => {
  try {
    const authz = await getAuthorizedReport(String(req.params.id), req.user!);
    if ('errorStatus' in authz) {
      res.status(authz.errorStatus!).json({ error: authz.errorMsg });
      return;
    }

    const reportRow = authz.report;
    const parsedContent = GeneratedReportSchema.safeParse(reportRow.contenido_json_editado);
    if (!parsedContent.success) {
      res.status(400).json({
        error: 'El informe aún no tiene contenido completo para generar el PDF.',
      });
      return;
    }

    const brand = await loadBrandConfig();
    const photos = await buildPhotoItemsForRender(reportRow.id, parsedContent.data.fotos);
    const pdfBuffer = await generateReportPdfBuffer({
      report: parsedContent.data,
      photos,
      brand,
    });

    const nextVersion = (reportRow.version_actual || 0) + 1;
    const nombreArchivo = buildReportPdfFilename(
      parsedContent.data.cliente || reportRow.cliente_nombre,
      parsedContent.data.servicio_o_proyecto || reportRow.servicio_o_proyecto,
      reportRow.fecha_servicio
    );
    const pdfStoragePath = `informes/${reportRow.id}/v${nextVersion}_${nombreArchivo}`;

    await uploadPrivateFile({
      bucket: BUCKETS.PDFS,
      path: pdfStoragePath,
      buffer: pdfBuffer,
      contentType: 'application/pdf',
      upsert: true,
    });

    const { data: versionRow, error: verError } = await supabaseAdmin
      .from('versiones_informe')
      .insert({
        informe_id: reportRow.id,
        numero_version: nextVersion,
        contenido_snapshot: parsedContent.data,
        pdf_storage_path: pdfStoragePath,
        nombre_archivo: nombreArchivo,
        generado_por: req.user!.id,
      })
      .select('*')
      .single();

    if (verError || !versionRow) throw verError;

    const { data: updatedReport, error: updError } = await supabaseAdmin
      .from('informes')
      .update({
        estado: 'finalizado',
        version_actual: nextVersion,
      })
      .eq('id', reportRow.id)
      .select('*')
      .single();

    if (updError || !updatedReport) throw updError;

    await logActivity({
      informeId: reportRow.id,
      usuarioId: req.user!.id,
      accion: nextVersion === 1 ? 'finalizar' : 'nueva_version',
      detalle: { version: nextVersion, nombre_archivo: nombreArchivo },
    });

    const downloadUrl = await getSignedUrl(BUCKETS.PDFS, pdfStoragePath, 3600, nombreArchivo);

    res.json({
      report: updatedReport,
      version: versionRow,
      download_url: downloadUrl,
    });
  } catch (err) {
    res.status(500).json({
      error:
        err instanceof Error && /membrete PDF/i.test(err.message)
          ? err.message
          : 'Ocurrió un problema al generar el PDF del informe. Intenta nuevamente.',
    });
  }
});

// Descargar PDF de una versión
reportsRouter.get('/:id/versions/:versionId/download', async (req, res) => {
  try {
    const reportId = String(req.params.id);
    const authz = await getAuthorizedReport(reportId, req.user!);
    if ('errorStatus' in authz) {
      res.status(authz.errorStatus!).json({ error: authz.errorMsg });
      return;
    }

    const { data: version, error } = await supabaseAdmin
      .from('versiones_informe')
      .select('*')
      .eq('id', String(req.params.versionId))
      .eq('informe_id', reportId)
      .single();

    if (error || !version) {
      res.status(404).json({ error: 'No encontramos esa versión del informe.' });
      return;
    }

    const signedUrl = await getSignedUrl(
      BUCKETS.PDFS,
      version.pdf_storage_path,
      600,
      version.nombre_archivo
    );

    await logActivity({
      informeId: reportId,
      usuarioId: req.user!.id,
      accion: 'descargar_pdf',
      detalle: { version: version.numero_version },
    });

    res.json({
      download_url: signedUrl,
      nombre_archivo: version.nombre_archivo,
    });
  } catch {
    res.status(500).json({ error: 'No se pudo generar el enlace de descarga del PDF.' });
  }
});

// Marcar o desmarcar "Enviado al cliente" (encargado o admin)
reportsRouter.patch('/:id/sent', requireRole('encargado', 'admin'), async (req, res) => {
  try {
    const { sent } = z.object({ sent: z.boolean() }).parse(req.body);
    const { data: existing } = await supabaseAdmin
      .from('informes')
      .select('id, estado')
      .eq('id', req.params.id)
      .single();

    if (!existing) {
      res.status(404).json({ error: 'No encontramos el informe.' });
      return;
    }
    if (existing.estado !== 'finalizado') {
      res.status(400).json({ error: 'Solo se pueden marcar como enviados los informes finalizados.' });
      return;
    }

    const { data, error } = await supabaseAdmin
      .from('informes')
      .update({
        enviado_al_cliente: sent ? new Date().toISOString() : null,
        enviado_por: sent ? req.user!.id : null,
      })
      .eq('id', req.params.id)
      .select('*')
      .single();

    if (error || !data) throw error;

    await logActivity({
      informeId: data.id,
      usuarioId: req.user!.id,
      accion: sent ? 'marcar_enviado' : 'desmarcar_enviado',
    });

    res.json({ report: data });
  } catch {
    res.status(400).json({ error: 'No se pudo actualizar el estado de envío.' });
  }
});
