import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  History,
  Search,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppShell } from '../../components/layout/AppShell';
import { CalmLoader } from '../../components/ui/CalmLoader';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { apiFetch } from '../../lib/api';
import type { ReportRecord, ReportVersion } from '../../types';

interface TechnicianOption {
  id: string;
  nombre_completo: string;
}

export function ManagerPanelPage() {
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [technicians, setTechnicians] = useState<TechnicianOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [tecnicoId, setTecnicoId] = useState('');
  const [servicio, setServicio] = useState('');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');

  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [versionsByReport, setVersionsByReport] = useState<Record<string, ReportVersion[]>>({});

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (tecnicoId) params.set('tecnicoId', tecnicoId);
      if (servicio.trim()) params.set('servicio', servicio.trim());
      if (fechaDesde) params.set('fechaDesde', fechaDesde);
      if (fechaHasta) params.set('fechaHasta', fechaHasta);
      if (search.trim()) params.set('search', search.trim());

      const [repRes, techRes] = await Promise.all([
        apiFetch<{ reports: ReportRecord[] }>(`/api/reports?${params.toString()}`),
        apiFetch<{ technicians: TechnicianOption[] }>('/api/reports/technicians'),
      ]);
      setReports(repRes.reports);
      setTechnicians(techRes.technicians);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los informes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [tecnicoId, fechaDesde, fechaHasta]);

  const loadVersions = async (reportId: string): Promise<ReportVersion[]> => {
    if (versionsByReport[reportId]) return versionsByReport[reportId];
    const detail = await apiFetch<{ versions: ReportVersion[] }>(`/api/reports/${reportId}`);
    setVersionsByReport((prev) => ({ ...prev, [reportId]: detail.versions }));
    return detail.versions;
  };

  const handleDownloadVersion = async (reportId: string, versionId?: string) => {
    try {
      const versions = await loadVersions(reportId);
      const target = versionId ? versions.find((v) => v.id === versionId) : versions[0];
      if (!target) {
        setError('Este informe no tiene un PDF disponible.');
        return;
      }
      const res = await apiFetch<{ download_url: string }>(
        `/api/reports/${reportId}/versions/${target.id}/download`
      );
      window.open(res.download_url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo descargar el PDF.');
    }
  };

  const toggleVersionsHistory = async (reportId: string) => {
    if (expandedHistoryId === reportId) {
      setExpandedHistoryId(null);
      return;
    }
    await loadVersions(reportId);
    setExpandedHistoryId(reportId);
  };

  const handleToggleSent = async (report: ReportRecord) => {
    const nextSent = !report.enviado_al_cliente;
    try {
      const res = await apiFetch<{ report: ReportRecord }>(`/api/reports/${report.id}/sent`, {
        method: 'PATCH',
        body: JSON.stringify({ sent: nextSent }),
      });
      setReports((prev) =>
        prev.map((r) =>
          r.id === report.id ? { ...r, enviado_al_cliente: res.report.enviado_al_cliente } : r
        )
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar el estado de envío.');
    }
  };

  const filtered = reports.filter((r) => {
    if (servicio.trim() && !r.servicio_o_proyecto.toLowerCase().includes(servicio.trim().toLowerCase())) {
      return false;
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      const techName = r.autor?.nombre_completo || '';
      const text = `${r.cliente_nombre} ${r.servicio_o_proyecto} ${r.sitio} ${techName}`.toLowerCase();
      if (!text.includes(q)) return false;
    }
    return true;
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Panel de informes finalizados</h1>
          <p className="text-sm text-slate-500 mt-1">
            Consulta los informes terminados, descarga los PDF y registra su envío al cliente.
          </p>
        </div>

        {/* Filtros */}
        <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar cliente, servicio o técnico..."
              className="w-full pl-10 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm"
            />
          </div>

          <select
            value={tecnicoId}
            onChange={(e) => setTecnicoId(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm bg-white"
          >
            <option value="">Todos los técnicos</option>
            {technicians.map((t) => (
              <option key={t.id} value={t.id}>
                {t.nombre_completo}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={servicio}
            onChange={(e) => setServicio(e.target.value)}
            placeholder="Filtrar por servicio..."
            className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
          />

          <div className="flex gap-2">
            <input
              type="date"
              value={fechaDesde}
              onChange={(e) => setFechaDesde(e.target.value)}
              title="Fecha desde"
              className="w-1/2 rounded-xl border border-slate-200 px-2 py-2.5 text-xs"
            />
            <input
              type="date"
              value={fechaHasta}
              onChange={(e) => setFechaHasta(e.target.value)}
              title="Fecha hasta"
              className="w-1/2 rounded-xl border border-slate-200 px-2 py-2.5 text-xs"
            />
          </div>
        </div>

        {error && <FeedbackBanner type="error" message={error} onClose={() => setError(null)} />}

        {loading ? (
          <CalmLoader message="Cargando informes finalizados..." />
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-slate-500 text-sm">
            No se encontraron informes finalizados con esos filtros.
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((report) => {
              const sent = Boolean(report.enviado_al_cliente);
              const versions = versionsByReport[report.id] || [];

              return (
                <div
                  key={report.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-[#1E3A5F] font-semibold">
                          v{report.version_actual || 1}
                        </span>
                        <span className="text-slate-400">{report.fecha_servicio}</span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-600 font-medium">
                          {report.autor?.nombre_completo || 'Técnico'}
                        </span>
                      </div>

                      <h2 className="text-base font-bold text-slate-900">
                        {report.cliente_nombre} — {report.servicio_o_proyecto}
                      </h2>

                      {report.sitio && <p className="text-sm text-slate-500">{report.sitio}</p>}

                      <div className="pt-1">
                        {sent ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                            <CheckCircle2 className="w-4 h-4" />
                            Enviado al cliente el{' '}
                            {new Date(report.enviado_al_cliente!).toLocaleDateString('es-CO')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700">
                            <Clock className="w-4 h-4" /> Pendiente de envío
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Link
                        to={`/informes/${report.id}/editar`}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="w-4 h-4" /> Ver
                      </Link>

                      <button
                        type="button"
                        onClick={() => handleDownloadVersion(report.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1E3A5F] text-white text-sm font-semibold hover:bg-[#162d4a]"
                      >
                        <Download className="w-4 h-4" /> Descargar PDF
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleVersionsHistory(report.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50"
                      >
                        <History className="w-4 h-4" /> Versiones
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleSent(report)}
                        className={`px-3.5 py-2.5 rounded-xl text-sm font-medium border transition-colors ${
                          sent
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {sent ? 'Marcar no enviado' : 'Marcar enviado'}
                      </button>
                    </div>
                  </div>

                  {expandedHistoryId === report.id && versions.length > 0 && (
                    <div className="border-t border-slate-100 pt-3 space-y-2">
                      <p className="text-xs font-semibold text-slate-500 uppercase">
                        Historial de versiones
                      </p>
                      <div className="space-y-1.5">
                        {versions.map((v) => (
                          <div
                            key={v.id}
                            className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-lg"
                          >
                            <span>
                              <strong>v{v.numero_version}</strong> · {v.nombre_archivo} ·{' '}
                              {new Date(v.created_at).toLocaleString('es-CO')}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleDownloadVersion(report.id, v.id)}
                              className="text-[#1E3A5F] font-semibold hover:underline"
                            >
                              Descargar
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
