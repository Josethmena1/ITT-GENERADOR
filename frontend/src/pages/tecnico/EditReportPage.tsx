import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Download,
  Eye,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppShell } from '../../components/layout/AppShell';
import { PdfPreviewModal } from '../../components/reports/PdfPreviewModal';
import { CalmLoader } from '../../components/ui/CalmLoader';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, apiFetchBlob } from '../../lib/api';
import type {
  GeneratedReportContent,
  ReportImage,
  ReportRecord,
  ReportVersion,
} from '../../types';

function needsAttention(text?: string | null): boolean {
  return Boolean(text && text.toLowerCase().includes('no especificado'));
}

export function EditReportPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [report, setReport] = useState<ReportRecord | null>(null);
  const [content, setContent] = useState<GeneratedReportContent | null>(null);
  const [images, setImages] = useState<ReportImage[]>([]);
  const [versions, setVersions] = useState<ReportVersion[]>([]);

  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [regeneratingSection, setRegeneratingSection] = useState<string | null>(null);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [confirmFinalize, setConfirmFinalize] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(
    null
  );

  const saveTimerRef = useRef<number | null>(null);
  const readOnly = user?.rol === 'encargado';

  const loadData = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const res = await apiFetch<{
        report: ReportRecord;
        images: ReportImage[];
        versions: ReportVersion[];
      }>(`/api/reports/${id}`);
      setReport(res.report);
      setContent(res.report.contenido_json_editado);
      setImages(res.images || []);
      setVersions(res.versions || []);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo cargar el informe.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [id]);

  const scheduleAutosave = (nextContent: GeneratedReportContent) => {
    if (readOnly || !id) return;
    setSaveState('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(async () => {
      try {
        await apiFetch(`/api/reports/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({ contenido_json_editado: nextContent }),
        });
        setSaveState('saved');
      } catch {
        setSaveState('idle');
      }
    }, 900);
  };

  const updateContent = (updater: (prev: GeneratedReportContent) => GeneratedReportContent) => {
    setContent((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      scheduleAutosave(next);
      return next;
    });
  };

  const updateListField = (
    field: 'actividades_realizadas' | 'hallazgos' | 'recomendaciones',
    nextList: string[]
  ) => {
    updateContent((prev) => ({ ...prev, [field]: nextList }));
  };

  const handleRegenerateSection = async (
    section:
      | 'resumen_ejecutivo'
      | 'actividades_realizadas'
      | 'hallazgos'
      | 'recomendaciones'
      | 'conclusiones'
  ) => {
    if (!id) return;
    setRegeneratingSection(section);
    setFeedback(null);
    try {
      const res = await apiFetch<{ value: string | string[] }>(
        `/api/ai/reports/${id}/regenerate-section`,
        {
          method: 'POST',
          body: JSON.stringify({ section }),
        }
      );
      setContent((prev) => (prev ? { ...prev, [section]: res.value } : prev));
      setFeedback({ type: 'success', text: 'Sección actualizada correctamente.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo regenerar esa sección.',
      });
    } finally {
      setRegeneratingSection(null);
    }
  };

  const movePhoto = async (index: number, direction: -1 | 1) => {
    if (!id || !content) return;
    const target = index + direction;
    if (target < 0 || target >= images.length) return;

    const nextImgs = [...images];
    const [moved] = nextImgs.splice(index, 1);
    nextImgs.splice(target, 0, moved);
    const reindexed = nextImgs.map((img, idx) => ({ ...img, orden: idx }));
    setImages(reindexed);

    const descMap = new Map(
      content.fotos.map((f) => [f.id_imagen, f.descripcion_profesional])
    );
    updateContent((prev) => ({
      ...prev,
      fotos: reindexed.map((img) => ({
        id_imagen: img.id,
        descripcion_profesional:
          descMap.get(img.id) || img.descripcion_ia || 'Evidencia fotográfica.',
      })),
    }));

    await apiFetch(`/api/reports/${id}/images/reorder`, {
      method: 'PATCH',
      body: JSON.stringify({
        items: reindexed.map((i) => ({ id: i.id, orden: i.orden })),
      }),
    }).catch(() => {});
  };

  const removePhoto = async (imageId: string) => {
    if (!id) return;
    await apiFetch(`/api/reports/${id}/images/${imageId}`, { method: 'DELETE' });
    setImages((prev) => prev.filter((img) => img.id !== imageId));
    updateContent((prev) => ({
      ...prev,
      fotos: prev.fotos.filter((f) => f.id_imagen !== imageId),
    }));
  };

  useEffect(() => {
    return () => {
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
    };
  }, [previewPdfUrl]);

  const handleClosePreview = () => {
    if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
    setPreviewPdfUrl(null);
  };

  const handleOpenPreview = async () => {
    if (!id) return;
    setFeedback(null);
    setLoadingPreview(true);
    try {
      if (content && !readOnly) {
        await apiFetch(`/api/reports/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({ contenido_json_editado: content }),
        });
      }
      const blob = await apiFetchBlob(`/api/reports/${id}/preview-pdf`);
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
      setPreviewPdfUrl(URL.createObjectURL(blob));
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo cargar la vista previa.',
      });
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleFinalize = async () => {
    if (!id || !content) return;
    setConfirmFinalize(false);
    setFinalizing(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/reports/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ contenido_json_editado: content }),
      });

      const res = await apiFetch<{
        report: ReportRecord;
        version: ReportVersion;
        download_url: string;
      }>(`/api/reports/${id}/finalize`, { method: 'POST' });

      setReport(res.report);
      setVersions((prev) => [res.version, ...prev]);
      setFeedback({
        type: 'success',
        text: `Informe finalizado (versión v${res.version.numero_version}). El PDF ya está listo para descargar.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo generar el PDF.',
      });
    } finally {
      setFinalizing(false);
    }
  };

  const handleDownloadVersion = async (versionId: string) => {
    if (!id) return;
    try {
      const res = await apiFetch<{ download_url: string }>(
        `/api/reports/${id}/versions/${versionId}/download`
      );
      window.open(res.download_url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo descargar el PDF.',
      });
    }
  };

  if (loading) {
    return (
      <AppShell>
        <CalmLoader message="Cargando informe..." />
      </AppShell>
    );
  }

  if (!report || !content) {
    return (
      <AppShell>
        <div className="max-w-xl mx-auto space-y-4">
          <FeedbackBanner
            type="info"
            message="Este informe aún no ha sido redactado con IA."
          />
          {!readOnly && report && (
            <button
              type="button"
              onClick={() => navigate(`/informes/${report.id}/crear`)}
              className="px-5 py-3 rounded-xl bg-[#1E3A5F] text-white font-semibold"
            >
              Ir al formulario de creación
            </button>
          )}
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="max-w-3xl mx-auto space-y-6 pb-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate(readOnly ? '/panel-informes' : '/mis-informes')}
            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-[#1E3A5F]"
          >
            <ArrowLeft className="w-4 h-4" /> Volver
          </button>

          <div className="flex items-center gap-3">
            {!readOnly && (
              <span className="text-xs text-slate-400">
                {saveState === 'saving'
                  ? 'Guardando cambios...'
                  : saveState === 'saved'
                    ? 'Cambios guardados'
                    : ''}
              </span>
            )}
            <button
              type="button"
              disabled={loadingPreview}
              onClick={handleOpenPreview}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-60"
            >
              <Eye className="w-4 h-4" />
              {loadingPreview ? 'Generando vista previa...' : 'Vista previa PDF'}
            </button>
          </div>
        </div>

        {report.estado === 'finalizado' && !readOnly && (
          <FeedbackBanner
            type="info"
            message={`Este informe ya fue finalizado (v${report.version_actual}). Si realizas ajustes y finalizas nuevamente, se creará la versión v${report.version_actual + 1} conservando el historial anterior.`}
          />
        )}

        {feedback && (
          <FeedbackBanner
            type={feedback.type}
            message={feedback.text}
            onClose={() => setFeedback(null)}
          />
        )}

        {finalizing && (
          <CalmLoader
            message="Generando PDF con membrete..."
            submessage="Estamos maquetando las secciones y fotografías en formato corporativo."
          />
        )}

        {/* Documento editable */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-7 shadow-xs">
          {/* Título */}
          <div className="space-y-2 border-b border-slate-200 pb-5">
            <label className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Título del informe
            </label>
            <input
              type="text"
              readOnly={readOnly}
              value={content.titulo}
              onChange={(e) => updateContent((p) => ({ ...p, titulo: e.target.value }))}
              className={`w-full text-xl font-bold text-[#1E3A5F] rounded-xl border px-3.5 py-2.5 ${
                needsAttention(content.titulo)
                  ? 'bg-amber-50 border-amber-300'
                  : 'border-slate-200'
              }`}
            />
          </div>

          {/* Datos generales */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-slate-50 rounded-xl p-4 border border-slate-200">
            {(
              [
                ['cliente', 'Cliente'],
                ['servicio_o_proyecto', 'Servicio o proyecto'],
                ['sitio', 'Sitio o ubicación'],
                ['fecha', 'Fecha'],
                ['tecnico_responsable', 'Técnico responsable'],
              ] as const
            ).map(([field, label]) => (
              <div key={field}>
                <label className="block text-xs font-semibold text-slate-500 mb-1">
                  {label}
                  {needsAttention(content[field]) && (
                    <span className="ml-2 text-amber-700 font-normal">(Por completar)</span>
                  )}
                </label>
                <input
                  type="text"
                  readOnly={readOnly}
                  value={content[field]}
                  onChange={(e) =>
                    updateContent((p) => ({ ...p, [field]: e.target.value }))
                  }
                  className={`w-full rounded-lg border px-3 py-2 text-sm ${
                    needsAttention(content[field])
                      ? 'bg-amber-50 border-amber-300'
                      : 'bg-white border-slate-200'
                  }`}
                />
              </div>
            ))}
          </div>

          {/* Resumen ejecutivo */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#1E3A5F]">Resumen ejecutivo</h2>
              {!readOnly && (
                <button
                  type="button"
                  disabled={regeneratingSection === 'resumen_ejecutivo'}
                  onClick={() => handleRegenerateSection('resumen_ejecutivo')}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-[#1E3A5F]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {regeneratingSection === 'resumen_ejecutivo'
                    ? 'Regenerando...'
                    : 'Regenerar sección'}
                </button>
              )}
            </div>
            <textarea
              rows={4}
              readOnly={readOnly}
              value={content.resumen_ejecutivo}
              onChange={(e) =>
                updateContent((p) => ({ ...p, resumen_ejecutivo: e.target.value }))
              }
              className={`w-full rounded-xl border px-3.5 py-3 text-sm leading-relaxed ${
                needsAttention(content.resumen_ejecutivo)
                  ? 'bg-amber-50 border-amber-300'
                  : 'border-slate-200'
              }`}
            />
          </section>

          {/* Listas editables */}
          {(
            [
              ['actividades_realizadas', 'Actividades realizadas'],
              ['hallazgos', 'Hallazgos'],
              ['recomendaciones', 'Recomendaciones'],
            ] as const
          ).map(([field, title]) => {
            const items = content[field];
            return (
              <section key={field} className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-[#1E3A5F]">{title}</h2>
                  {!readOnly && (
                    <button
                      type="button"
                      disabled={regeneratingSection === field}
                      onClick={() => handleRegenerateSection(field)}
                      className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-[#1E3A5F]"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      {regeneratingSection === field ? 'Regenerando...' : 'Regenerar sección'}
                    </button>
                  )}
                </div>

                <div className="space-y-2">
                  {items.map((item, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <textarea
                        rows={2}
                        readOnly={readOnly}
                        value={item}
                        onChange={(e) => {
                          const copy = [...items];
                          copy[idx] = e.target.value;
                          updateListField(field, copy);
                        }}
                        className={`flex-1 rounded-xl border px-3 py-2 text-sm ${
                          needsAttention(item)
                            ? 'bg-amber-50 border-amber-300'
                            : 'border-slate-200'
                        }`}
                      />
                      {!readOnly && (
                        <div className="flex flex-col gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => {
                              const copy = [...items];
                              const [el] = copy.splice(idx, 1);
                              copy.splice(idx - 1, 0, el);
                              updateListField(field, copy);
                            }}
                            className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === items.length - 1}
                            onClick={() => {
                              const copy = [...items];
                              const [el] = copy.splice(idx, 1);
                              copy.splice(idx + 1, 0, el);
                              updateListField(field, copy);
                            }}
                            className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateListField(
                                field,
                                items.filter((_, i) => i !== idx)
                              )
                            }
                            className="p-1 rounded hover:bg-rose-50 text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => updateListField(field, [...items, ''])}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1E3A5F] hover:underline"
                  >
                    <Plus className="w-4 h-4" /> Agregar ítem
                  </button>
                )}
              </section>
            );
          })}

          {/* Evidencia fotográfica */}
          {images.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-base font-bold text-[#1E3A5F]">Evidencia fotográfica</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {images.map((img, idx) => {
                  const fotoEntry = content.fotos.find((f) => f.id_imagen === img.id);
                  const descValue =
                    fotoEntry?.descripcion_profesional ?? img.descripcion_ia ?? '';

                  return (
                    <div
                      key={img.id}
                      className="border border-slate-200 rounded-xl p-3 space-y-2.5 bg-slate-50/50"
                    >
                      <div className="flex items-center justify-between text-xs text-slate-500">
                        <span className="font-semibold">Foto {idx + 1}</span>
                        {!readOnly && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => movePhoto(idx, -1)}
                              className="p-1 rounded hover:bg-slate-200 disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === images.length - 1}
                              onClick={() => movePhoto(idx, 1)}
                              className="p-1 rounded hover:bg-slate-200 disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => removePhoto(img.id)}
                              className="p-1 rounded text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                      <img
                        src={img.signed_url}
                        alt={`Foto ${idx + 1}`}
                        className="w-full h-44 object-contain bg-white rounded-lg border border-slate-200"
                      />
                      <textarea
                        rows={3}
                        readOnly={readOnly}
                        value={descValue}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateContent((prev) => {
                            const exists = prev.fotos.some((f) => f.id_imagen === img.id);
                            return {
                              ...prev,
                              fotos: exists
                                ? prev.fotos.map((f) =>
                                    f.id_imagen === img.id
                                      ? { ...f, descripcion_profesional: val }
                                      : f
                                  )
                                : [
                                    ...prev.fotos,
                                    { id_imagen: img.id, descripcion_profesional: val },
                                  ],
                            };
                          });
                        }}
                        className={`w-full rounded-lg border px-3 py-2 text-xs leading-relaxed bg-white ${
                          needsAttention(descValue)
                            ? 'bg-amber-50 border-amber-300'
                            : 'border-slate-200'
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Conclusiones */}
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#1E3A5F]">Conclusiones</h2>
              {!readOnly && (
                <button
                  type="button"
                  disabled={regeneratingSection === 'conclusiones'}
                  onClick={() => handleRegenerateSection('conclusiones')}
                  className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-[#1E3A5F]"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  {regeneratingSection === 'conclusiones'
                    ? 'Regenerando...'
                    : 'Regenerar sección'}
                </button>
              )}
            </div>
            <textarea
              rows={3}
              readOnly={readOnly}
              value={content.conclusiones}
              onChange={(e) =>
                updateContent((p) => ({ ...p, conclusiones: e.target.value }))
              }
              className={`w-full rounded-xl border px-3.5 py-3 text-sm leading-relaxed ${
                needsAttention(content.conclusiones)
                  ? 'bg-amber-50 border-amber-300'
                  : 'border-slate-200'
              }`}
            />
          </section>
        </div>

        {/* Historial de versiones */}
        {versions.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Versiones generadas en PDF</h3>
            <div className="divide-y divide-slate-100">
              {versions.map((ver) => (
                <div
                  key={ver.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-sm"
                >
                  <div>
                    <span className="font-semibold text-[#1E3A5F]">v{ver.numero_version}</span>{' '}
                    <span className="text-slate-600">{ver.nombre_archivo}</span>
                    <span className="block text-xs text-slate-400">
                      {new Date(ver.created_at).toLocaleString('es-CO')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadVersion(ver.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="w-4 h-4" /> Descargar
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Botón principal de finalización */}
        {!readOnly && (
          <div className="flex justify-end">
            <button
              type="button"
              disabled={finalizing}
              onClick={() => setConfirmFinalize(true)}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-4 rounded-xl bg-[#1E3A5F] text-white font-semibold text-base hover:bg-[#162d4a] disabled:opacity-60 shadow-xs"
            >
              <CheckCircle2 className="w-5 h-5" />
              {report.estado === 'finalizado'
                ? `Finalizar nueva versión (v${report.version_actual + 1})`
                : 'Finalizar'}
            </button>
          </div>
        )}
      </div>

      {confirmFinalize && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 border border-slate-200 shadow-lg">
            <h3 className="text-lg font-bold text-slate-900">
              ¿Revisaste todo el contenido del informe?
            </h3>
            <p className="text-sm text-slate-600">
              Se generará el PDF oficial con el membrete corporativo y quedará disponible para su entrega al cliente.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmFinalize(false)}
                className="px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100"
              >
                Seguir revisando
              </button>
              <button
                type="button"
                onClick={handleFinalize}
                className="px-5 py-2.5 rounded-xl bg-[#1E3A5F] text-white text-sm font-semibold hover:bg-[#162d4a]"
              >
                Sí, finalizar y generar PDF
              </button>
            </div>
          </div>
        </div>
      )}

      {previewPdfUrl && (
        <PdfPreviewModal pdfUrl={previewPdfUrl} onClose={handleClosePreview} />
      )}
    </AppShell>
  );
}
