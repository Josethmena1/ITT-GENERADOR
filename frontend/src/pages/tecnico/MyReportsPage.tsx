import { useEffect, useState } from 'react';
import { Download, FileText, Plus, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppShell } from '../../components/layout/AppShell';
import { CalmLoader } from '../../components/ui/CalmLoader';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { apiFetch } from '../../lib/api';
import type { ReportRecord, ReportVersion } from '../../types';

export function MyReportsPage() {
  const [reports, setReports] = useState<ReportRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [estadoFilter, setEstadoFilter] = useState<'todos' | 'borrador' | 'finalizado'>('todos');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const loadReports = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (estadoFilter !== 'todos') params.set('estado', estadoFilter);
      if (search.trim()) params.set('search', search.trim());
      const data = await apiFetch<{ reports: ReportRecord[] }>(
        `/api/reports?${params.toString()}`
      );
      setReports(data.reports);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar tus informes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, [estadoFilter]);

  const handleDownloadLatest = async (reportId: string) => {
    setDownloadingId(reportId);
    try {
      const detail = await apiFetch<{ versions: ReportVersion[] }>(`/api/reports/${reportId}`);
      const latest = detail.versions[0];
      if (!latest) {
        setError('Este informe aún no tiene un PDF generado.');
        return;
      }
      const res = await apiFetch<{ download_url: string }>(
        `/api/reports/${reportId}/versions/${latest.id}/download`
      );
      window.open(res.download_url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo descargar el PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  const filtered = reports.filter((r) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      r.cliente_nombre.toLowerCase().includes(q) ||
      r.servicio_o_proyecto.toLowerCase().includes(q) ||
      (r.sitio || '').toLowerCase().includes(q)
    );
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Mis informes</h1>
            <p className="text-sm text-slate-500 mt-1">
              Crea un nuevo informe en campo o continúa tus borradores.
            </p>
          </div>
          <Link
            to="/informes/nuevo"
            className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[#1E3A5F] text-white font-semibold text-base hover:bg-[#162d4a] transition-colors shadow-xs"
          >
            <Plus className="w-5 h-5" />
            Nuevo informe
          </Link>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por cliente, servicio o sitio..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
            />
          </div>
          <div className="flex gap-2">
            {(['todos', 'borrador', 'finalizado'] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setEstadoFilter(status)}
                className={`px-3.5 py-2 rounded-xl text-sm font-medium capitalize transition-colors ${
                  estadoFilter === status
                    ? 'bg-[#1E3A5F] text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {status === 'todos' ? 'Todos' : status === 'borrador' ? 'Borradores' : 'Finalizados'}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <FeedbackBanner type="error" message={error} onClose={() => setError(null)} />
        )}

        {loading ? (
          <CalmLoader message="Cargando tus informes..." />
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
            <FileText className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-base font-medium text-slate-700">
              No hay informes que coincidan con tu búsqueda
            </p>
            <p className="text-sm text-slate-500">
              Presiona &ldquo;Nuevo informe&rdquo; para comenzar uno desde cero.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((report) => {
              const targetUrl =
                report.estado === 'borrador' && !report.contenido_json_editado
                  ? `/informes/${report.id}/crear`
                  : `/informes/${report.id}/editar`;

              return (
                <div
                  key={report.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-slate-300 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                          report.estado === 'finalizado'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {report.estado === 'finalizado'
                          ? `Finalizado v${report.version_actual || 1}`
                          : 'Borrador'}
                      </span>
                      <span className="text-xs text-slate-400">{report.fecha_servicio}</span>
                    </div>
                    <h2 className="text-base font-semibold text-slate-900 truncate">
                      {report.cliente_nombre} — {report.servicio_o_proyecto}
                    </h2>
                    {report.sitio && (
                      <p className="text-sm text-slate-500 truncate">{report.sitio}</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {report.estado === 'finalizado' && (
                      <button
                        type="button"
                        disabled={downloadingId === report.id}
                        onClick={() => handleDownloadLatest(report.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
                      >
                        <Download className="w-4 h-4" />
                        {downloadingId === report.id ? 'Preparando...' : 'PDF'}
                      </button>
                    )}
                    <Link
                      to={targetUrl}
                      className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-slate-100 text-[#1E3A5F] text-sm font-semibold hover:bg-slate-200 transition-colors"
                    >
                      {report.estado === 'borrador' ? 'Continuar' : 'Abrir'}
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
