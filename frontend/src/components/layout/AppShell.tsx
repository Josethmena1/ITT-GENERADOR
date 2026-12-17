import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const ROLE_LABELS: Record<string, string> = {
  tecnico: 'Técnico',
  encargado: 'Encargado',
  admin: 'Administrador',
};

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, branding, signOut } = useAuth();
  const location = useLocation();

  const homePath =
    user?.rol === 'encargado'
      ? '/panel-informes'
      : user?.rol === 'admin'
        ? '/administracion'
        : '/mis-informes';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link to={homePath} className="flex items-center gap-3 min-w-0">
            <img
              src={branding.logo_url || '/assets/logo.png'}
              alt={branding.nombre_empresa}
              className="h-9 w-auto object-contain shrink-0"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).src = '/assets/logo.png';
              }}
            />
            <div className="min-w-0">
              <span className="block text-base sm:text-lg font-bold tracking-tight text-[#1E3A5F] truncate">
                ITT GENERADOR
              </span>
            </div>
          </Link>

          {user && (
            <div className="flex items-center gap-2 sm:gap-4">
              {user.rol === 'admin' && (
                <nav className="hidden md:flex items-center gap-2 text-sm">
                  <Link
                    to="/mis-informes"
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      location.pathname.startsWith('/mis-informes') ||
                      location.pathname.startsWith('/informes')
                        ? 'bg-slate-100 text-[#1E3A5F] font-medium'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Mis informes
                  </Link>
                  <Link
                    to="/panel-informes"
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      location.pathname.startsWith('/panel-informes')
                        ? 'bg-slate-100 text-[#1E3A5F] font-medium'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Finalizados
                  </Link>
                  <Link
                    to="/administracion"
                    className={`px-3 py-1.5 rounded-lg transition-colors ${
                      location.pathname.startsWith('/administracion')
                        ? 'bg-slate-100 text-[#1E3A5F] font-medium'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    Administración
                  </Link>
                </nav>
              )}

              <div className="hidden sm:flex flex-col items-end text-right">
                <span className="text-sm font-medium text-slate-800 leading-tight">
                  {user.nombre_completo}
                </span>
                <span className="text-xs text-slate-500">
                  {ROLE_LABELS[user.rol] || user.rol}
                </span>
              </div>

              <Link
                to="/seguridad"
                title="Seguridad y 2FA"
                className="p-2 rounded-lg text-slate-500 hover:text-[#1E3A5F] hover:bg-slate-100 transition-colors"
              >
                <ShieldCheck className="w-5 h-5" />
              </Link>

              <button
                type="button"
                onClick={signOut}
                title="Cerrar sesión"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Salir</span>
              </button>
            </div>
          )}
        </div>

        {user?.rol === 'admin' && (
          <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-2 overflow-x-auto text-sm">
            <Link
              to="/mis-informes"
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap ${
                location.pathname.startsWith('/mis-informes')
                  ? 'bg-slate-100 text-[#1E3A5F] font-medium'
                  : 'text-slate-600'
              }`}
            >
              Mis informes
            </Link>
            <Link
              to="/panel-informes"
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap ${
                location.pathname.startsWith('/panel-informes')
                  ? 'bg-slate-100 text-[#1E3A5F] font-medium'
                  : 'text-slate-600'
              }`}
            >
              Finalizados
            </Link>
            <Link
              to="/administracion"
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap ${
                location.pathname.startsWith('/administracion')
                  ? 'bg-slate-100 text-[#1E3A5F] font-medium'
                  : 'text-slate-600'
              }`}
            >
              Administración
            </Link>
          </div>
        )}
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
