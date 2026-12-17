import { Router } from 'express';
import { z } from 'zod';
import { supabaseAdmin } from '../lib/supabaseAdmin.js';
import { requireAuth } from '../middleware/auth.js';
import { aiRateLimiter } from '../middleware/rateLimit.js';
import { requireRole } from '../middleware/requireRole.js';
import {
  EditableSectionSchema,
  GeneratedReportSchema,
} from '../schemas/report.schema.js';
import { logActivity } from '../services/audit.service.js';
import {
  AppServiceError,
  generateStructuredReport,
  regenerateReportSection,
} from '../services/gemini.service.js';
import { BUCKETS, downloadPrivateFile } from '../services/storage.service.js';

export const aiRouter = Router();
aiRouter.use(requireAuth, requireRole('tecnico', 'admin'), aiRateLimiter);

aiRouter.post('/reports/:id/generate', async (req, res) => {
  try {
    const { data: report, error } = await supabaseAdmin
      .from('informes')
      .select('*, autor:usuarios!informes_autor_id_fkey(nombre_completo)')
      .eq('id', req.params.id)
      .single();

    if (error || !report) {
      res.status(404).json({ error: 'No encontramos el informe.' });
      return;
    }

    if (req.user!.rol === 'tecnico' && report.autor_id !== req.user!.id) {
      res.status(403).json({ error: 'No tienes permiso sobre este informe.' });
      return;
    }

    if (
      !report.cliente_nombre?.trim() ||
      !report.servicio_o_proyecto?.trim() ||
      !report.actividades_texto_original?.trim()
    ) {
      res.status(400).json({
        error: 'Completa el cliente, el servicio o proyecto y las actividades realizadas antes de generar.',
      });
      return;
    }

    const { data: dbImages } = await supabaseAdmin
      .from('imagenes')
      .select('id, storage_path, mime_type, nota_tecnico')
      .eq('informe_id', report.id)
      .order('orden', { ascending: true });

    const downloadedImages = [];
    for (const img of dbImages || []) {
      const buffer = await downloadPrivateFile(BUCKETS.IMAGES, img.storage_path);
      downloadedImages.push({
        id: img.id,
        mimeType: img.mime_type,
        buffer,
        notaTecnico: img.nota_tecnico,
      });
    }

    const { data: config } = await supabaseAdmin
      .from('configuracion')
      .select('gemini_system_prompt')
      .eq('id', 1)
      .single();

    const autorNombre =
      (report.autor as { nombre_completo?: string } | null)?.nombre_completo ||
      req.user!.nombre_completo;

    const generated = await generateStructuredReport({
      cliente: report.cliente_nombre,
      servicio_o_proyecto: report.servicio_o_proyecto,
      sitio: report.sitio || '',
      fecha_servicio: report.fecha_servicio,
      equipos_intervenidos: report.equipos_intervenidos,
      tecnico_responsable: autorNombre,
      actividades_texto_original: report.actividades_texto_original,
      images: downloadedImages,
      systemPrompt: config?.gemini_system_prompt,
    });

    const { data: updated, error: updErr } = await supabaseAdmin
      .from('informes')
      .update({ contenido_json_editado: generated })
      .eq('id', report.id)
      .select('*')
      .single();

    if (updErr || !updated) throw updErr;

    for (const foto of generated.fotos) {
      await supabaseAdmin
        .from('imagenes')
        .update({ descripcion_ia: foto.descripcion_profesional })
        .eq('id', foto.id_imagen)
        .eq('informe_id', report.id);
    }

    await logActivity({
      informeId: report.id,
      usuarioId: req.user!.id,
      accion: 'generar_ia',
      detalle: { imagenes_procesadas: downloadedImages.length },
    });

    res.json({ report: updated, generated });
  } catch (err) {
    if (err instanceof AppServiceError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(500).json({
      error: 'No pudimos redactar tu informe en este momento. Tus datos siguen guardados.',
    });
  }
});

aiRouter.post('/reports/:id/regenerate-section', async (req, res) => {
  try {
    const body = z
      .object({
        section: EditableSectionSchema,
        instruction: z.string().max(400).optional(),
      })
      .parse(req.body);

    const { data: report } = await supabaseAdmin
      .from('informes')
      .select('*')
      .eq('id', req.params.id)
      .single();

    if (!report) {
      res.status(404).json({ error: 'No encontramos el informe.' });
      return;
    }

    if (req.user!.rol === 'tecnico' && report.autor_id !== req.user!.id) {
      res.status(403).json({ error: 'No tienes permiso sobre este informe.' });
      return;
    }

    const parsedReport = GeneratedReportSchema.safeParse(report.contenido_json_editado);
    if (!parsedReport.success) {
      res.status(400).json({ error: 'Primero genera el informe completo.' });
      return;
    }

    const { data: config } = await supabaseAdmin
      .from('configuracion')
      .select('gemini_system_prompt')
      .eq('id', 1)
      .single();

    const newSectionValue = await regenerateReportSection({
      section: body.section,
      currentReport: parsedReport.data,
      originalNotes: report.actividades_texto_original || '',
      instruction: body.instruction,
      systemPrompt: config?.gemini_system_prompt,
    });

    const updatedJson = {
      ...parsedReport.data,
      [body.section]: newSectionValue,
    };

    const { data: updated, error: updErr } = await supabaseAdmin
      .from('informes')
      .update({ contenido_json_editado: updatedJson })
      .eq('id', report.id)
      .select('*')
      .single();

    if (updErr || !updated) throw updErr;

    await logActivity({
      informeId: report.id,
      usuarioId: req.user!.id,
      accion: 'regenerar_seccion',
      detalle: { seccion: body.section },
    });

    res.json({ report: updated, section: body.section, value: newSectionValue });
  } catch (err) {
    if (err instanceof AppServiceError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    if (err instanceof z.ZodError) {
      res.status(400).json({ error: 'Parámetros inválidos para regenerar la sección.' });
      return;
    }
    res.status(500).json({ error: 'No se pudo regenerar esa sección. Intenta nuevamente.' });
  }
});
