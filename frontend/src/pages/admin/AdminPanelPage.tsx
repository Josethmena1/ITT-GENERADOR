import React, { useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  ExternalLink,
  FileImage,
  FileText,
  Palette,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  Users,
} from 'lucide-react';
import { AppShell } from '../../components/layout/AppShell';
import { CalmLoader } from '../../components/ui/CalmLoader';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';
import type { ClientItem, UserProfile, UserRole } from '../../types';

interface AdminConfig {
  nombre_empresa: string;
  color_primario: string;
  color_secundario: string;
  fuente: string;
  logo_url: string;
  pie_direccion: string;
  pie_telefono: string;
  pie_correo: string;
  pie_web: string;
  gemini_system_prompt: string;
  membrete_pdf_storage_path?: string | null;
  membrete_pdf_filename?: string | null;
  membrete_pdf_url?: string | null;
  membrete_margen_top: number;
  membrete_margen_bottom: number;
  membrete_margen_left: number;
  membrete_margen_right: number;
  membrete_mostrar_paginacion: boolean;
}

interface ActivityLogItem {
  id: string;
  informe_id: string | null;
  accion: string;
  detalle: Record<string, unknown>;
  created_at: string;
  usuario?: { nombre_completo: string; email: string } | null;
}

type TabKey = 'usuarios' | 'clientes' | 'membrete' | 'prompt' | 'actividad';

export function AdminPanelPage() {
  const { refreshProfile } = useAuth();
  const [tab, setTab] = useState<TabKey>('usuarios');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(
    null
  );

  // Usuarios
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserUsername, setNewUserUsername] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('tecnico');
  const [newUserMode, setNewUserMode] = useState<'invite' | 'password'>('password');
  const [newUserPassword, setNewUserPassword] = useState('');

  // Clientes
  const [clients, setClients] = useState<ClientItem[]>([]);
  const [newClientName, setNewClientName] = useState('');
  const [newClientEmail, setNewClientEmail] = useState('');

  // Config
  const [config, setConfig] = useState<AdminConfig | null>(null);
  const [savingConfig, setSavingConfig] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [pdfMeta, setPdfMeta] = useState<{ page_count: number; format_label: string } | null>(
    null
  );

  // Actividad
  const [activity, setActivity] = useState<ActivityLogItem[]>([]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [uRes, cRes, cfgRes, actRes] = await Promise.all([
        apiFetch<{ users: UserProfile[] }>('/api/admin/users'),
        apiFetch<{ clients: ClientItem[] }>('/api/admin/clients'),
        apiFetch<{ config: AdminConfig }>('/api/admin/config'),
        apiFetch<{ activity: ActivityLogItem[] }>('/api/admin/activity'),
      ]);
      setUsers(uRes.users);
      setClients(cRes.clients);
      setConfig(cfgRes.config);
      setActivity(actRes.activity);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo cargar la administración.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify({
          email: newUserEmail.trim(),
          username: newUserUsername.trim() || undefined,
          nombre_completo: newUserName.trim(),
          rol: newUserRole,
          mode: newUserMode,
          password: newUserMode === 'password' ? newUserPassword : undefined,
        }),
      });
      setUsers((prev) => [res.user, ...prev]);
      setNewUserEmail('');
      setNewUserUsername('');
      setNewUserName('');
      setNewUserPassword('');
      setFeedback({
        type: 'success',
        text:
          newUserMode === 'invite'
            ? `Invitación enviada a ${res.user.email}.`
            : `Usuario ${res.user.nombre_completo} creado correctamente.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo crear el usuario.',
      });
    }
  };

  const handleUpdateUser = async (id: string, patch: Partial<UserProfile>) => {
    try {
      const res = await apiFetch<{ user: UserProfile }>(`/api/admin/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setUsers((prev) => prev.map((u) => (u.id === id ? res.user : u)));
      setFeedback({ type: 'success', text: 'Usuario actualizado.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo actualizar el usuario.',
      });
    }
  };

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ client: ClientItem }>('/api/reports/clients', {
        method: 'POST',
        body: JSON.stringify({ nombre: newClientName.trim(), correo: newClientEmail.trim() }),
      });
      setClients((prev) =>
        prev.some((c) => c.id === res.client.id) ? prev : [...prev, res.client]
      );
      setNewClientName('');
      setNewClientEmail('');
      setFeedback({ type: 'success', text: 'Cliente guardado correctamente.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo crear el cliente.',
      });
    }
  };

  const handleToggleClient = async (client: ClientItem) => {
    try {
      const res = await apiFetch<{ client: ClientItem }>(`/api/admin/clients/${client.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ activo: !client.activo }),
      });
      setClients((prev) => prev.map((c) => (c.id === client.id ? res.client : c)));
    } catch {
      setFeedback({ type: 'error', text: 'No se pudo actualizar el cliente.' });
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSavingConfig(true);
    setFeedback(null);
    try {
      await apiFetch('/api/admin/config', {
        method: 'PATCH',
        body: JSON.stringify({
          nombre_empresa: config.nombre_empresa,
          color_primario: config.color_primario,
          color_secundario: config.color_secundario,
          fuente: config.fuente,
          pie_direccion: config.pie_direccion,
          pie_telefono: config.pie_telefono,
          pie_correo: config.pie_correo,
          pie_web: config.pie_web,
          gemini_system_prompt: config.gemini_system_prompt,
          membrete_margen_top: config.membrete_margen_top,
          membrete_margen_bottom: config.membrete_margen_bottom,
          membrete_margen_left: config.membrete_margen_left,
          membrete_margen_right: config.membrete_margen_right,
          membrete_mostrar_paginacion: config.membrete_mostrar_paginacion,
        }),
      });
      await refreshProfile();
      setFeedback({ type: 'success', text: 'Configuración guardada correctamente.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo guardar la configuración.',
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleUploadLogo = async (file: File | undefined) => {
    if (!file) return;
    const formData = new FormData();
    formData.append('logo', file);
    try {
      const res = await apiFetch<{ config: AdminConfig }>('/api/admin/config/logo', {
        method: 'POST',
        body: formData,
        isFormData: true,
      });
      setConfig(res.config);
      await refreshProfile();
      setFeedback({ type: 'success', text: 'Logo actualizado correctamente.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo subir el logo.',
      });
    }
  };

  const handleUploadLetterheadPdf = async (file: File | undefined) => {
    if (!file) return;
    setUploadingPdf(true);
    setFeedback(null);
    const formData = new FormData();
    formData.append('pdf', file);
    try {
      const res = await apiFetch<{
        config: AdminConfig;
        pdf_info?: { page_count: number; format_label: string };
      }>('/api/admin/config/letterhead-pdf', {
        method: 'POST',
        body: formData,
        isFormData: true,
      });
      setConfig(res.config);
      setPdfMeta(res.pdf_info || null);
      setFeedback({
        type: 'success',
        text: res.pdf_info
          ? `Membrete PDF cargado (${res.pdf_info.page_count} ${
              res.pdf_info.page_count === 1 ? 'página' : 'páginas'
            } · ${res.pdf_info.format_label}). Gemini redactará los informes sobre este membrete.`
          : 'Membrete PDF cargado correctamente.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo subir el membrete PDF.',
      });
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleDeleteLetterheadPdf = async () => {
    setUploadingPdf(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ config: AdminConfig }>('/api/admin/config/letterhead-pdf', {
        method: 'DELETE',
      });
      setConfig(res.config);
      setPdfMeta(null);
      setFeedback({
        type: 'info',
        text: 'Membrete PDF eliminado. Los informes volverán a usar el membrete automático con logo y colores.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo quitar el membrete PDF.',
      });
    } finally {
      setUploadingPdf(false);
    }
  };

  const handleResetPrompt = async () => {
    try {
      const res = await apiFetch<{ config: AdminConfig }>('/api/admin/config/reset-prompt', {
        method: 'POST',
      });
      setConfig((prev) =>
        prev ? { ...prev, gemini_system_prompt: res.config.gemini_system_prompt } : prev
      );
      setFeedback({ type: 'success', text: 'Prompt restaurado al valor por defecto.' });
    } catch {
      setFeedback({ type: 'error', text: 'No se pudo restaurar el prompt.' });
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Panel de administración</h1>
          <p className="text-sm text-slate-500 mt-1">
            Gestiona usuarios, clientes, membrete corporativo e instrucciones de Gemini.
          </p>
        </div>

        {/* Pestañas */}
        <div className="flex flex-wrap gap-2 bg-white border border-slate-200 rounded-2xl p-2">
          {(
            [
              ['usuarios', 'Usuarios', Users],
              ['clientes', 'Clientes', Building2],
              ['membrete', 'Membrete y PDF', Palette],
              ['prompt', 'Prompt de Gemini', Sparkles],
              ['actividad', 'Actividad', Activity],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                tab === key
                  ? 'bg-[#1E3A5F] text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {feedback && (
          <FeedbackBanner
            type={feedback.type}
            message={feedback.text}
            onClose={() => setFeedback(null)}
          />
        )}

        {loading ? (
          <CalmLoader message="Cargando panel administrativo..." />
        ) : (
          <>
            {tab === 'usuarios' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleCreateUser}
                  className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
                >
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <UserPlus className="w-5 h-5 text-[#1E3A5F]" /> Crear o invitar usuario
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <input
                      type="text"
                      required
                      value={newUserName}
                      onChange={(e) => setNewUserName(e.target.value)}
                      placeholder="Nombre completo"
                      className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                    <input
                      type="email"
                      required
                      value={newUserEmail}
                      onChange={(e) => setNewUserEmail(e.target.value)}
                      placeholder="correo@ittingenieria.com"
                      className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                    <input
                      type="text"
                      value={newUserUsername}
                      onChange={(e) => setNewUserUsername(e.target.value)}
                      placeholder="Usuario (opcional, ej. jcastillo)"
                      className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                    <select
                      value={newUserRole}
                      onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                      className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
                    >
                      <option value="tecnico">Técnico</option>
                      <option value="encargado">Encargado</option>
                      <option value="admin">Administrador</option>
                    </select>
                    <select
                      value={newUserMode}
                      onChange={(e) => setNewUserMode(e.target.value as 'invite' | 'password')}
                      className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white"
                    >
                      <option value="password">Asignar contraseña inicial</option>
                      <option value="invite">Enviar invitación por correo</option>
                    </select>
                  </div>

                  {newUserMode === 'password' && (
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value)}
                      placeholder="Contraseña inicial (mínimo 8 caracteres)"
                      className="w-full sm:w-1/2 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  )}

                  <div>
                    <button
                      type="submit"
                      className="px-5 py-3 rounded-xl bg-[#1E3A5F] text-white text-sm font-semibold hover:bg-[#162d4a]"
                    >
                      {newUserMode === 'invite' ? 'Enviar invitación' : 'Crear usuario'}
                    </button>
                  </div>
                </form>

                <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                  {users.map((u) => (
                    <div
                      key={u.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-semibold text-slate-900 text-sm">{u.nombre_completo}</p>
                        <p className="text-xs text-slate-500">
                          {u.email}
                          {u.username ? ` · usuario: ${u.username}` : ''}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          defaultValue={u.username || ''}
                          placeholder="usuario"
                          onBlur={(e) => {
                            const val = e.target.value.trim().toLowerCase();
                            if (val !== (u.username || '')) {
                              handleUpdateUser(u.id, { username: val || null });
                            }
                          }}
                          className="w-32 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                          title="Nombre de usuario para iniciar sesión"
                        />
                        <select
                          value={u.rol}
                          onChange={(e) =>
                            handleUpdateUser(u.id, { rol: e.target.value as UserRole })
                          }
                          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white"
                        >
                          <option value="tecnico">Técnico</option>
                          <option value="encargado">Encargado</option>
                          <option value="admin">Admin</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => handleUpdateUser(u.id, { activo: !u.activo })}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                            u.activo
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-rose-200 bg-rose-50 text-rose-800'
                          }`}
                        >
                          {u.activo ? 'Activo' : 'Desactivado'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'clientes' && (
              <div className="space-y-6">
                <form
                  onSubmit={handleCreateClient}
                  className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row gap-3"
                >
                  <input
                    type="text"
                    required
                    value={newClientName}
                    onChange={(e) => setNewClientName(e.target.value)}
                    placeholder="Nombre del cliente"
                    className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                  <input
                    type="email"
                    value={newClientEmail}
                    onChange={(e) => setNewClientEmail(e.target.value)}
                    placeholder="Correo de contacto (opcional)"
                    className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                  />
                  <button
                    type="submit"
                    className="px-5 py-2.5 rounded-xl bg-[#1E3A5F] text-white text-sm font-semibold hover:bg-[#162d4a]"
                  >
                    Agregar cliente
                  </button>
                </form>

                <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                  {clients.map((c) => (
                    <div key={c.id} className="p-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{c.nombre}</p>
                        {c.correo && <p className="text-xs text-slate-500">{c.correo}</p>}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleToggleClient(c)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                          c.activo !== false
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 bg-slate-100 text-slate-600'
                        }`}
                      >
                        {c.activo !== false ? 'Activo' : 'Inactivo'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {tab === 'membrete' && config && (
              <form
                onSubmit={handleSaveConfig}
                className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6"
              >
                {/* Membrete en PDF (plantilla oficial) */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <FileText className="w-5 h-5 text-[#1E3A5F]" />
                        <h2 className="text-base font-bold text-slate-900">
                          Membrete en PDF (plantilla oficial)
                        </h2>
                        {config.membrete_pdf_url ? (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                            Activo
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-200 text-slate-600">
                            Sin adjuntar
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                        Adjunta tu hoja membretada en PDF. Gemini redactará el informe y el sistema
                        colocará el texto y las fotografías directamente sobre este membrete al
                        previsualizar y generar el PDF final.
                      </p>
                      {config.membrete_pdf_filename && (
                        <p className="text-xs text-slate-500 pt-1">
                          Archivo actual:{' '}
                          <strong className="text-slate-800">{config.membrete_pdf_filename}</strong>
                          {pdfMeta
                            ? ` · ${pdfMeta.page_count} ${
                                pdfMeta.page_count === 1 ? 'página' : 'páginas'
                              } (${pdfMeta.format_label})`
                            : ''}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <label
                        className={`cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                          uploadingPdf
                            ? 'bg-slate-300 text-slate-600 pointer-events-none'
                            : 'bg-[#1E3A5F] text-white hover:bg-[#162d4a]'
                        }`}
                      >
                        <Upload className="w-4 h-4" />
                        {uploadingPdf
                          ? 'Procesando...'
                          : config.membrete_pdf_url
                            ? 'Reemplazar PDF'
                            : 'Adjuntar membrete PDF'}
                        <input
                          type="file"
                          accept="application/pdf,.pdf"
                          className="hidden"
                          disabled={uploadingPdf}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            handleUploadLetterheadPdf(file);
                          }}
                        />
                      </label>

                      {config.membrete_pdf_url && (
                        <>
                          <a
                            href={config.membrete_pdf_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <ExternalLink className="w-4 h-4" /> Ver PDF
                          </a>
                          <button
                            type="button"
                            disabled={uploadingPdf}
                            onClick={handleDeleteLetterheadPdf}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-rose-200 bg-rose-50 text-sm font-medium text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 className="w-4 h-4" /> Quitar
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {config.membrete_pdf_url && (
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
                      <div className="space-y-3">
                        <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
                          Área de redacción (márgenes en px)
                        </p>
                        <p className="text-xs text-slate-500">
                          Ajusta los márgenes para que el texto de Gemini no pise el encabezado ni
                          el pie de página de tu membrete. Guarda los cambios con el botón inferior.
                        </p>
                        <div className="grid grid-cols-2 gap-3">
                          {(
                            [
                              ['membrete_margen_top', 'Superior'],
                              ['membrete_margen_bottom', 'Inferior'],
                              ['membrete_margen_left', 'Izquierdo'],
                              ['membrete_margen_right', 'Derecho'],
                            ] as const
                          ).map(([field, label]) => (
                            <div key={field}>
                              <label className="block text-xs font-medium text-slate-600 mb-1">
                                {label}
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={400}
                                value={config[field]}
                                onChange={(e) =>
                                  setConfig({
                                    ...config,
                                    [field]: Math.max(
                                      0,
                                      Math.min(400, Number(e.target.value) || 0)
                                    ),
                                  })
                                }
                                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                              />
                            </div>
                          ))}
                        </div>
                        <label className="inline-flex items-center gap-2 text-xs text-slate-700 pt-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={config.membrete_mostrar_paginacion}
                            onChange={(e) =>
                              setConfig({
                                ...config,
                                membrete_mostrar_paginacion: e.target.checked,
                              })
                            }
                            className="rounded border-slate-300 text-[#1E3A5F]"
                          />
                          Mostrar numeración de páginas (Página X de Y)
                        </label>
                        <p className="text-[11px] text-slate-500 leading-relaxed">
                          Si tu PDF tiene 1 página se usará en todas las hojas. Si tiene 2 páginas,
                          la primera se usará como portada/hoja 1 y la segunda para la continuación.
                        </p>
                      </div>

                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-slate-700 uppercase tracking-wide">
                          Vista previa del membrete
                        </p>
                        <iframe
                          title="Vista previa del membrete PDF"
                          src={config.membrete_pdf_url}
                          className="w-full h-72 rounded-xl border border-slate-300 bg-white"
                        />
                      </div>
                    </div>
                  )}

                  {!config.membrete_pdf_url && (
                    <p className="text-[11px] text-slate-500">
                      Formatos aceptados: PDF (.pdf) sin contraseña, máx. 15 MB. Si tiene 2 páginas,
                      la página 1 se usa en la primera hoja y la página 2 en las páginas siguientes.
                    </p>
                  )}
                </div>

                {/* Logo y estilos de respaldo */}
                <div className="space-y-5">
                  <div className="border-b border-slate-100 pb-4 space-y-3">
                    <p className="text-xs text-slate-500">
                      {config.membrete_pdf_url
                        ? 'Los colores y la tipografía también se usan en los títulos que Gemini coloca sobre tu membrete PDF. El logo y los datos de pie de página actúan como respaldo si quitas el PDF.'
                        : 'Configuración del membrete automático (logo, colores, tipografía y pie de página).'}
                    </p>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-4">
                        <img
                          src={config.logo_url || '/assets/logo.png'}
                          alt="Logo actual"
                          className="h-12 w-auto object-contain border border-slate-200 rounded-lg p-1 bg-white"
                        />
                        <div>
                          <p className="text-sm font-semibold text-slate-900">Logo del membrete</p>
                          <p className="text-xs text-slate-500">PNG, JPG o WEBP (máx. 5 MB)</p>
                        </div>
                      </div>
                      <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50">
                        <FileImage className="w-4 h-4" /> Cambiar logo
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          className="hidden"
                          onChange={(e) => handleUploadLogo(e.target.files?.[0])}
                        />
                      </label>
                    </div>
                  </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Nombre de la empresa
                    </label>
                    <input
                      type="text"
                      value={config.nombre_empresa}
                      onChange={(e) =>
                        setConfig({ ...config, nombre_empresa: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Tipografía del PDF
                    </label>
                    <input
                      type="text"
                      value={config.fuente}
                      onChange={(e) => setConfig({ ...config, fuente: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Color principal (HEX)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="color"
                        value={config.color_primario}
                        onChange={(e) =>
                          setConfig({ ...config, color_primario: e.target.value })
                        }
                        className="h-10 w-12 rounded border border-slate-300"
                      />
                      <input
                        type="text"
                        value={config.color_primario}
                        onChange={(e) =>
                          setConfig({ ...config, color_primario: e.target.value })
                        }
                        className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Color secundario (HEX)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="color"
                        value={config.color_secundario}
                        onChange={(e) =>
                          setConfig({ ...config, color_secundario: e.target.value })
                        }
                        className="h-10 w-12 rounded border border-slate-300"
                      />
                      <input
                        type="text"
                        value={config.color_secundario}
                        onChange={(e) =>
                          setConfig({ ...config, color_secundario: e.target.value })
                        }
                        className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Dirección (pie de página)
                    </label>
                    <input
                      type="text"
                      value={config.pie_direccion}
                      onChange={(e) =>
                        setConfig({ ...config, pie_direccion: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Teléfono (pie de página)
                    </label>
                    <input
                      type="text"
                      value={config.pie_telefono}
                      onChange={(e) =>
                        setConfig({ ...config, pie_telefono: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Correo(s) (pie de página)
                    </label>
                    <input
                      type="text"
                      value={config.pie_correo}
                      onChange={(e) =>
                        setConfig({ ...config, pie_correo: e.target.value })
                      }
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Sitio web (pie de página)
                    </label>
                    <input
                      type="text"
                      value={config.pie_web}
                      onChange={(e) => setConfig({ ...config, pie_web: e.target.value })}
                      className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm"
                    />
                  </div>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-6 py-3 rounded-xl bg-[#1E3A5F] text-white text-sm font-semibold hover:bg-[#162d4a]"
                >
                  {savingConfig ? 'Guardando...' : 'Guardar membrete'}
                </button>
              </form>
            )}

            {tab === 'prompt' && config && (
              <form
                onSubmit={handleSaveConfig}
                className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Prompt de sistema para Gemini
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Puedes incluir aquí las instrucciones de tu Gema y 2 o 3 ejemplos de informes bien redactados como referencia de estilo.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleResetPrompt}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50 shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Restaurar por defecto
                  </button>
                </div>

                <textarea
                  rows={12}
                  value={config.gemini_system_prompt}
                  onChange={(e) =>
                    setConfig({ ...config, gemini_system_prompt: e.target.value })
                  }
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm font-mono leading-relaxed"
                />

                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-6 py-3 rounded-xl bg-[#1E3A5F] text-white text-sm font-semibold hover:bg-[#162d4a]"
                >
                  {savingConfig ? 'Guardando...' : 'Guardar prompt'}
                </button>
              </form>
            )}

            {tab === 'actividad' && (
              <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
                {activity.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500 text-center">
                    Aún no hay eventos registrados.
                  </p>
                ) : (
                  activity.map((item) => (
                    <div
                      key={item.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm"
                    >
                      <div>
                        <span className="font-semibold text-[#1E3A5F] uppercase text-xs mr-2">
                          {item.accion}
                        </span>
                        <span className="text-slate-700">
                          {item.usuario?.nombre_completo || 'Sistema'}
                        </span>
                      </div>
                      <span className="text-xs text-slate-400">
                        {new Date(item.created_at).toLocaleString('es-CO')}
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
