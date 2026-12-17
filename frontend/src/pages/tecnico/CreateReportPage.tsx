import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Camera,
  ImagePlus,
  Mic,
  MicOff,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { AppShell } from '../../components/layout/AppShell';
import { CalmLoader } from '../../components/ui/CalmLoader';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';
import {
  compressImageInBrowser,
  MAX_IMAGES_COUNT,
  validateImageFile,
} from '../../lib/imageCompression';
import {
  getSpeechRecognitionCtor,
  type SpeechRecognitionInstance,
} from '../../lib/voiceInput';
import type { ClientItem, ReportImage, ReportRecord } from '../../types';

const STEPS = [
  'Cliente',
  'Servicio o proyecto',
  'Datos del servicio',
  'Actividades',
  'Imágenes',
];

export function CreateReportPage() {
  const { id: routeReportId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [step, setStep] = useState(0);
  const [reportId, setReportId] = useState<string | null>(routeReportId || null);
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [clientQuery, setClientQuery] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [clienteNombre, setClienteNombre] = useState('');
  const [creatingClient, setCreatingClient] = useState(false);

  const [servicio, setServicio] = useState('');
  const [sitio, setSitio] = useState('');
  const [fechaServicio, setFechaServicio] = useState(new Date().toISOString().slice(0, 10));
  const [equipos, setEquipos] = useState('');
  const [actividades, setActividades] = useState('');
  const [images, setImages] = useState<ReportImage[]>([]);

  const [loadingDraft, setLoadingDraft] = useState(Boolean(routeReportId));
  const [savingStatus, setSavingStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [uploadingImages, setUploadingImages] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [listening, setListening] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(
    null
  );

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);

  useEffect(() => {
    apiFetch<{ clients: ClientItem[] }>('/api/reports/clients')
      .then((res) => setClients(res.clients))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!routeReportId) return;
    setLoadingDraft(true);
    apiFetch<{ report: ReportRecord; images: ReportImage[] }>(`/api/reports/${routeReportId}`)
      .then((res) => {
        const r = res.report;
        setReportId(r.id);
        setSelectedClientId(r.cliente_id);
        setClienteNombre(r.cliente_nombre);
        setClientQuery(r.cliente_nombre);
        setServicio(r.servicio_o_proyecto);
        setSitio(r.sitio || '');
        setFechaServicio(r.fecha_servicio);
        setEquipos(r.equipos_intervenidos || '');
        setActividades(r.actividades_texto_original || '');
        setImages(res.images || []);
      })
      .catch((err) => {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'No se pudo cargar el borrador.',
        });
      })
      .finally(() => setLoadingDraft(false));
  }, [routeReportId]);

  const ensureDraftSaved = async (): Promise<string | null> => {
    if (!clienteNombre.trim() || !servicio.trim()) return null;

    setSavingStatus('saving');
    try {
      if (!reportId) {
        const res = await apiFetch<{ report: ReportRecord }>('/api/reports', {
          method: 'POST',
          body: JSON.stringify({
            cliente_id: selectedClientId,
            cliente_nombre: clienteNombre.trim(),
            servicio_o_proyecto: servicio.trim(),
            sitio: sitio.trim(),
            fecha_servicio: fechaServicio,
            equipos_intervenidos: equipos.trim() || null,
            actividades_texto_original: actividades,
          }),
        });
        setReportId(res.report.id);
        window.history.replaceState(null, '', `/informes/${res.report.id}/crear`);
        setSavingStatus('saved');
        return res.report.id;
      }

      await apiFetch(`/api/reports/${reportId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          cliente_id: selectedClientId,
          cliente_nombre: clienteNombre.trim(),
          servicio_o_proyecto: servicio.trim(),
          sitio: sitio.trim(),
          fecha_servicio: fechaServicio,
          equipos_intervenidos: equipos.trim() || null,
          actividades_texto_original: actividades,
        }),
      });
      setSavingStatus('saved');
      return reportId;
    } catch {
      setSavingStatus('idle');
      return reportId;
    }
  };

  // Autoguardado suave del borrador
  useEffect(() => {
    if (loadingDraft || !clienteNombre.trim() || !servicio.trim()) return;
    if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    autosaveTimerRef.current = window.setTimeout(() => {
      ensureDraftSaved();
    }, 1400);
    return () => {
      if (autosaveTimerRef.current) window.clearTimeout(autosaveTimerRef.current);
    };
  }, [clienteNombre, selectedClientId, servicio, sitio, fechaServicio, equipos, actividades]);

  const handleCreateQuickClient = async () => {
    const name = clientQuery.trim();
    if (name.length < 2) {
      setFeedback({ type: 'error', text: 'Escribe al menos 2 caracteres para crear el cliente.' });
      return;
    }
    setCreatingClient(true);
    try {
      const res = await apiFetch<{ client: ClientItem }>('/api/reports/clients', {
        method: 'POST',
        body: JSON.stringify({ nombre: name }),
      });
      setClients((prev) =>
        prev.some((c) => c.id === res.client.id) ? prev : [...prev, res.client]
      );
      setSelectedClientId(res.client.id);
      setClienteNombre(res.client.nombre);
      setClientQuery(res.client.nombre);
      setFeedback({ type: 'success', text: `Cliente "${res.client.nombre}" seleccionado.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo crear el cliente.',
      });
    } finally {
      setCreatingClient(false);
    }
  };

  const toggleVoiceDictation = () => {
    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      setFeedback({
        type: 'info',
        text: 'Tu navegador no permite dictado por voz directo. Puedes usar el micrófono del teclado de tu celular.',
      });
      return;
    }

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const recognition = new SpeechCtor();
    recognition.lang = 'es-CO';
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onresult = (event) => {
      let transcript = '';
      for (let i = 0; i < event.results.length; i++) {
        transcript += event.results[i][0]?.transcript || '';
      }
      const clean = transcript.trim();
      if (clean) {
        setActividades((prev) => (prev.trim() ? `${prev.trim()} ${clean}` : clean));
      }
    };

    recognition.onerror = () => {
      setListening(false);
    };

    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setFeedback(null);

    if (images.length + fileList.length > MAX_IMAGES_COUNT) {
      setFeedback({
        type: 'error',
        text: `Puedes adjuntar hasta ${MAX_IMAGES_COUNT} imágenes por informe.`,
      });
      return;
    }

    const activeReportId = await ensureDraftSaved();
    if (!activeReportId) {
      setFeedback({
        type: 'error',
        text: 'Completa primero el cliente y el servicio antes de subir fotografías.',
      });
      return;
    }

    setUploadingImages(true);
    try {
      for (const rawFile of Array.from(fileList)) {
        const validationMsg = validateImageFile(rawFile);
        if (validationMsg) {
          setFeedback({ type: 'error', text: validationMsg });
          continue;
        }

        const compressed = await compressImageInBrowser(rawFile);
        const formData = new FormData();
        formData.append('image', compressed);

        const uploaded = await apiFetch<{ image: ReportImage }>(
          `/api/reports/${activeReportId}/images`,
          {
            method: 'POST',
            body: formData,
            isFormData: true,
          }
        );
        setImages((prev) => [...prev, uploaded.image]);
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo subir alguna imagen.',
      });
    } finally {
      setUploadingImages(false);
    }
  };

  const moveImage = async (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= images.length || !reportId) return;
    const copy = [...images];
    const [item] = copy.splice(index, 1);
    copy.splice(target, 0, item);
    const reindexed = copy.map((img, idx) => ({ ...img, orden: idx }));
    setImages(reindexed);

    await apiFetch(`/api/reports/${reportId}/images/reorder`, {
      method: 'PATCH',
      body: JSON.stringify({
        items: reindexed.map((i) => ({ id: i.id, orden: i.orden })),
      }),
    }).catch(() => {});
  };

  const updateImageNote = async (imageId: string, nota: string) => {
    setImages((prev) =>
      prev.map((img) => (img.id === imageId ? { ...img, nota_tecnico: nota } : img))
    );
  };

  const persistImageNotes = async () => {
    if (!reportId || images.length === 0) return;
    await apiFetch(`/api/reports/${reportId}/images/reorder`, {
      method: 'PATCH',
      body: JSON.stringify({
        items: images.map((i, idx) => ({
          id: i.id,
          orden: idx,
          nota_tecnico: i.nota_tecnico,
        })),
      }),
    });
  };

  const removeImage = async (imageId: string) => {
    if (!reportId) return;
    try {
      await apiFetch(`/api/reports/${reportId}/images/${imageId}`, { method: 'DELETE' });
      setImages((prev) => prev.filter((img) => img.id !== imageId));
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo eliminar la imagen.',
      });
    }
  };

  const canAdvanceFromStep = () => {
    if (step === 0 && !clienteNombre.trim()) {
      setFeedback({ type: 'error', text: 'Selecciona o crea un cliente para continuar.' });
      return false;
    }
    if (step === 1 && !servicio.trim()) {
      setFeedback({ type: 'error', text: 'Ingresa el nombre del servicio o proyecto.' });
      return false;
    }
    if (step === 3 && !actividades.trim()) {
      setFeedback({
        type: 'error',
        text: 'Describe brevemente las actividades realizadas antes de continuar.',
      });
      return false;
    }
    setFeedback(null);
    return true;
  };

  const handleNext = async () => {
    if (!canAdvanceFromStep()) return;
    if (step >= 1) {
      await ensureDraftSaved();
    }
    setStep((s) => Math.min(STEPS.length - 1, s + 1));
  };

  const handleGenerate = async () => {
    if (!clienteNombre.trim() || !servicio.trim() || !actividades.trim()) {
      setFeedback({
        type: 'error',
        text: 'Asegúrate de completar cliente, servicio o proyecto y actividades realizadas.',
      });
      return;
    }

    setFeedback(null);
    setGenerating(true);
    try {
      const id = await ensureDraftSaved();
      if (!id) throw new Error('No se pudo guardar el borrador antes de generar.');
      await persistImageNotes();

      await apiFetch(`/api/ai/reports/${id}/generate`, { method: 'POST' });
      navigate(`/informes/${id}/editar`);
    } catch (err) {
      setFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'No pudimos redactar tu informe en este momento. Tus datos están guardados.',
      });
    } finally {
      setGenerating(false);
    }
  };

  const filteredClients = clients.filter((c) =>
    c.nombre.toLowerCase().includes(clientQuery.trim().toLowerCase())
  );

  if (loadingDraft) {
    return (
      <AppShell>
        <CalmLoader message="Cargando tu borrador..." />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => navigate('/mis-informes')}
            className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-[#1E3A5F]"
          >
            <ArrowLeft className="w-4 h-4" /> Mis informes
          </button>

          <span className="text-xs text-slate-400">
            {savingStatus === 'saving'
              ? 'Guardando borrador...'
              : savingStatus === 'saved'
                ? 'Borrador guardado automáticamente'
                : ''}
          </span>
        </div>

        {/* Indicador de progreso */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>
              Paso {step + 1} de {STEPS.length}: <strong className="text-[#1E3A5F]">{STEPS[step]}</strong>
            </span>
            <span>{Math.round(((step + 1) / STEPS.length) * 100)}%</span>
          </div>
          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
            <div
              className="h-full bg-[#1E3A5F] transition-all duration-300"
              style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
            />
          </div>
        </div>

        {feedback && (
          <FeedbackBanner
            type={feedback.type}
            message={feedback.text}
            onClose={() => setFeedback(null)}
          />
        )}

        {generating ? (
          <CalmLoader
            message="Redactando tu informe..."
            submessage="Estamos organizando tus notas y fotografías con formato profesional. Tus datos ya están guardados."
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
            {step === 0 && (
              <div className="space-y-4">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">¿Para qué cliente es el informe?</h1>
                  <p className="text-sm text-slate-500 mt-1">
                    Busca un cliente registrado o créalo en un toque.
                  </p>
                </div>

                <input
                  type="text"
                  value={clientQuery}
                  onChange={(e) => {
                    setClientQuery(e.target.value);
                    setClienteNombre(e.target.value);
                    setSelectedClientId(null);
                  }}
                  placeholder="Escribe el nombre del cliente..."
                  className="w-full rounded-xl border border-slate-300 px-4 py-3.5 text-base focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
                />

                {filteredClients.length > 0 && (
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 max-h-56 overflow-y-auto">
                    {filteredClients.slice(0, 8).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setSelectedClientId(c.id);
                          setClienteNombre(c.nombre);
                          setClientQuery(c.nombre);
                        }}
                        className={`w-full text-left px-4 py-3 text-sm transition-colors ${
                          selectedClientId === c.id
                            ? 'bg-slate-100 font-semibold text-[#1E3A5F]'
                            : 'hover:bg-slate-50 text-slate-700'
                        }`}
                      >
                        {c.nombre}
                      </button>
                    ))}
                  </div>
                )}

                {clientQuery.trim().length >= 2 &&
                  !clients.some(
                    (c) => c.nombre.toLowerCase() === clientQuery.trim().toLowerCase()
                  ) && (
                    <button
                      type="button"
                      disabled={creatingClient}
                      onClick={handleCreateQuickClient}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-[#1E3A5F] hover:bg-slate-50"
                    >
                      <Plus className="w-4 h-4" />
                      {creatingClient
                        ? 'Guardando cliente...'
                        : `Crear cliente "${clientQuery.trim()}"`}
                    </button>
                  )}
              </div>
            )}

            {step === 1 && (
              <div className="space-y-4">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Servicio o proyecto</h1>
                  <p className="text-sm text-slate-500 mt-1">
                    Indica el nombre o tipo de trabajo realizado.
                  </p>
                </div>
                <input
                  type="text"
                  value={servicio}
                  onChange={(e) => setServicio(e.target.value)}
                  placeholder="Ej. Mantenimiento preventivo de tablero eléctrico"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3.5 text-base focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
                />
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Datos complementarios</h1>
                  <p className="text-sm text-slate-500 mt-1">
                    Información del lugar y fecha de ejecución.
                  </p>
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Sitio o ubicación
                  </label>
                  <input
                    type="text"
                    value={sitio}
                    onChange={(e) => setSitio(e.target.value)}
                    placeholder="Ej. Planta Principal, Sede Norte"
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Fecha del servicio
                  </label>
                  <input
                    type="date"
                    value={fechaServicio}
                    onChange={(e) => setFechaServicio(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">
                    Equipos intervenidos (opcional)
                  </label>
                  <input
                    type="text"
                    value={equipos}
                    onChange={(e) => setEquipos(e.target.value)}
                    placeholder="Ej. UPS 30 kVA, Tablero TD-02"
                    className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base"
                  />
                </div>

                <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-sm text-slate-600">
                  Técnico responsable: <strong className="text-slate-900">{user?.nombre_completo}</strong>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h1 className="text-xl font-bold text-slate-900">Actividades realizadas</h1>
                    <p className="text-sm text-slate-500 mt-1">
                      Cuéntanos con tus palabras qué hiciste, qué encontraste y qué recomiendas.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={toggleVoiceDictation}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium shrink-0 transition-colors ${
                      listening
                        ? 'bg-rose-50 border border-rose-300 text-rose-800'
                        : 'bg-slate-100 text-[#1E3A5F] hover:bg-slate-200'
                    }`}
                  >
                    {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    {listening ? 'Detener dictado' : 'Dictar por voz'}
                  </button>
                </div>

                <textarea
                  rows={8}
                  value={actividades}
                  onChange={(e) => setActividades(e.target.value)}
                  placeholder="Ejemplo: Llegamos a las 8 am, revisamos el tablero principal, encontramos un breaker recalentado en la fase B, se ajustaron bornes, se midió voltaje 220V estable..."
                  className="w-full rounded-xl border border-slate-300 px-4 py-3.5 text-base leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
                />
              </div>
            )}

            {step === 4 && (
              <div className="space-y-5">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">Evidencia fotográfica</h1>
                  <p className="text-sm text-slate-500 mt-1">
                    Opcional. Máximo {MAX_IMAGES_COUNT} imágenes (JPG, PNG o WEBP, máx. 5 MB c/u). Se comprimen automáticamente.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="cursor-pointer flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl border-2 border-dashed border-slate-300 hover:border-[#1E3A5F] text-sm font-medium text-slate-700 bg-slate-50">
                    <Camera className="w-5 h-5 text-[#1E3A5F]" />
                    <span>Tomar foto</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => handleFilesSelected(e.target.files)}
                    />
                  </label>

                  <label className="cursor-pointer flex items-center justify-center gap-2 px-4 py-3.5 rounded-xl border-2 border-dashed border-slate-300 hover:border-[#1E3A5F] text-sm font-medium text-slate-700 bg-slate-50">
                    <ImagePlus className="w-5 h-5 text-[#1E3A5F]" />
                    <span>Elegir de galería</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      className="hidden"
                      onChange={(e) => handleFilesSelected(e.target.files)}
                    />
                  </label>
                </div>

                {uploadingImages && (
                  <p className="text-sm text-slate-500">Comprimiendo y subiendo fotografías...</p>
                )}

                {images.length > 0 && (
                  <div className="space-y-3">
                    {images.map((img, idx) => (
                      <div
                        key={img.id}
                        className="border border-slate-200 rounded-xl p-3 flex flex-col sm:flex-row gap-3 items-start"
                      >
                        <img
                          src={img.signed_url}
                          alt={`Foto ${idx + 1}`}
                          className="w-full sm:w-24 h-36 sm:h-24 object-cover rounded-lg bg-slate-100 shrink-0"
                        />
                        <div className="flex-1 w-full space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold text-slate-500">
                              Fotografía #{idx + 1}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveImage(idx, -1)}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                                title="Subir"
                              >
                                <ArrowUp className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === images.length - 1}
                                onClick={() => moveImage(idx, 1)}
                                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-30"
                                title="Bajar"
                              >
                                <ArrowDown className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeImage(img.id)}
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                                title="Eliminar"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                          <input
                            type="text"
                            value={img.nota_tecnico || ''}
                            onChange={(e) => updateImageNote(img.id, e.target.value)}
                            placeholder="Nota breve opcional (ej. Medición de voltaje en fase B)"
                            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Navegación del paso */}
            <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={step === 0}
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="px-4 py-3 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-30"
              >
                Anterior
              </button>

              {step < STEPS.length - 1 ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="px-6 py-3.5 rounded-xl bg-[#1E3A5F] text-white font-semibold text-base hover:bg-[#162d4a] transition-colors"
                >
                  Siguiente
                </button>
              ) : (
                <button
                  type="button"
                  disabled={uploadingImages}
                  onClick={handleGenerate}
                  className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-[#1E3A5F] text-white font-semibold text-base hover:bg-[#162d4a] disabled:opacity-60 transition-colors"
                >
                  <Sparkles className="w-5 h-5" />
                  Generar informe
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
