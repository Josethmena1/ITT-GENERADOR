import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { useAuth } from '../../context/AuthContext';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

const API_URL = (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:3001';

export function LoginPage() {
  const { branding, needsMfa, refreshProfile, error: authError } = useAuth();
  const [mode, setMode] = useState<'login' | 'recover'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(
    null
  );

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setSubmitting(true);
    setMessage(null);

    try {
      const response = await fetch(`${API_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: identifier.trim(),
          password,
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload?.session?.access_token) {
        setMessage({
          type: 'error',
          text:
            payload?.error ||
            'Usuario o contraseña incorrectos. Verifica tus datos e intenta nuevamente.',
        });
        setSubmitting(false);
        return;
      }

      const { error } = await supabase.auth.setSession({
        access_token: payload.session.access_token,
        refresh_token: payload.session.refresh_token,
      });

      if (error) {
        setMessage({
          type: 'error',
          text: 'No se pudo iniciar la sesión en el navegador. Intenta de nuevo.',
        });
        setSubmitting(false);
        return;
      }

      await refreshProfile();
    } catch {
      setMessage({
        type: 'error',
        text: 'No pudimos comunicarnos con el servidor. Verifica tu conexión e intenta nuevamente.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) {
      setMessage({ type: 'error', text: 'Ingresa tu correo electrónico o usuario.' });
      return;
    }
    setSubmitting(true);
    setMessage(null);

    try {
      const response = await fetch(`${API_URL}/api/auth/recover`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim() }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        setMessage({
          type: 'error',
          text:
            payload?.error ||
            'No pudimos enviar el correo de recuperación en este momento. Intenta en unos minutos.',
        });
        return;
      }

      setMessage({
        type: 'success',
        text:
          payload?.message ||
          'Si tu cuenta está registrada, recibirás un enlace en tu correo para restablecer tu contraseña.',
      });
    } catch {
      setMessage({
        type: 'error',
        text: 'No pudimos comunicarnos con el servidor. Intenta en unos minutos.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setSubmitting(true);
    setMessage(null);

    try {
      const { data: factors } = await supabase.auth.mfa.listFactors();
      const totpFactor = factors?.totp?.find((f) => f.status === 'verified');
      if (!totpFactor) {
        setMessage({ type: 'error', text: 'No encontramos un método de verificación activo.' });
        setSubmitting(false);
        return;
      }

      const { data: challenge, error: chErr } = await supabase.auth.mfa.challenge({
        factorId: totpFactor.id,
      });
      if (chErr || !challenge) throw chErr;

      const { error: verErr } = await supabase.auth.mfa.verify({
        factorId: totpFactor.id,
        challengeId: challenge.id,
        code: mfaCode.trim(),
      });
      if (verErr) {
        setMessage({ type: 'error', text: 'El código de verificación no es válido.' });
        setSubmitting(false);
        return;
      }

      await refreshProfile();
    } catch {
      setMessage({ type: 'error', text: 'No se pudo verificar el código. Intenta nuevamente.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col justify-center px-4 py-10">
      <div className="w-full max-w-md mx-auto space-y-6">
        <div className="text-center space-y-3">
          <img
            src={branding.logo_url || '/assets/logo.png'}
            alt="ITT INGENIERÍA"
            className="h-14 w-auto mx-auto object-contain"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).src = '/assets/logo.png';
            }}
          />
          <div>
            <h1 className="text-2xl font-bold text-[#1E3A5F] tracking-tight">ITT GENERADOR</h1>
            <p className="text-sm text-slate-500 mt-1">
              Elaboración de informes técnicos de servicio
            </p>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-5">
          {!isSupabaseConfigured ? (
            <FeedbackBanner
              type="info"
              message="Configura VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en frontend/.env para iniciar sesión."
            />
          ) : (
            authError && <FeedbackBanner type="error" message={authError} />
          )}

          {message && (
            <FeedbackBanner
              type={message.type}
              message={message.text}
              onClose={() => setMessage(null)}
            />
          )}

          {needsMfa ? (
            <form onSubmit={handleVerifyMfa} className="space-y-4">
              <div className="flex items-center gap-2 text-[#1E3A5F]">
                <ShieldCheck className="w-5 h-5" />
                <h2 className="text-lg font-semibold">Verificación en dos pasos</h2>
              </div>
              <p className="text-sm text-slate-600">
                Ingresa el código de 6 dígitos generado por tu aplicación autenticadora.
              </p>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Código de verificación
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={mfaCode}
                  onChange={(e) => setMfaCode(e.target.value)}
                  placeholder="000000"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-center text-lg tracking-widest focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 px-4 rounded-xl bg-[#1E3A5F] text-white font-semibold text-base hover:bg-[#162d4a] disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Verificando...' : 'Confirmar código'}
              </button>
            </form>
          ) : mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <h2 className="text-lg font-semibold text-slate-900">Iniciar sesión</h2>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Correo electrónico o usuario
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="correo@ittingenieria.com o usuario"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Contraseña
                </label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting || !isSupabaseConfigured}
                className="w-full py-3.5 px-4 rounded-xl bg-[#1E3A5F] text-white font-semibold text-base hover:bg-[#162d4a] disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Ingresando...' : 'Entrar'}
              </button>

              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setMessage(null);
                    setMode('recover');
                  }}
                  className="text-sm text-[#475569] hover:text-[#1E3A5F] underline-offset-2 hover:underline"
                >
                  ¿Olvidaste tu contraseña?
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleRecover} className="space-y-4">
              <h2 className="text-lg font-semibold text-slate-900">Recuperar contraseña</h2>
              <p className="text-sm text-slate-600">
                Te enviaremos un enlace seguro a tu correo registrado para definir una nueva contraseña.
              </p>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  Correo electrónico o usuario
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="correo@ittingenieria.com o usuario"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 px-4 rounded-xl bg-[#1E3A5F] text-white font-semibold text-base hover:bg-[#162d4a] disabled:opacity-60 transition-colors"
              >
                {submitting ? 'Enviando enlace...' : 'Enviar enlace de recuperación'}
              </button>

              <div className="pt-2 text-center">
                <button
                  type="button"
                  onClick={() => {
                    setMessage(null);
                    setMode('login');
                  }}
                  className="text-sm text-[#475569] hover:text-[#1E3A5F] underline-offset-2 hover:underline"
                >
                  Volver a iniciar sesión
                </button>
              </div>
            </form>
          )}
        </div>

        <p className="text-center text-xs text-slate-400">
          Acceso exclusivo para personal autorizado de {branding.nombre_empresa}.
        </p>
      </div>
    </div>
  );
}
