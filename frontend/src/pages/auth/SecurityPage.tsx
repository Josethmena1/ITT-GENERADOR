import React, { useEffect, useState } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { AppShell } from '../../components/layout/AppShell';
import { FeedbackBanner } from '../../components/ui/FeedbackBanner';
import { useAuth } from '../../context/AuthContext';
import { supabase } from '../../lib/supabase';

interface MfaFactor {
  id: string;
  friendly_name?: string;
  status: string;
}

export function SecurityPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [factors, setFactors] = useState<MfaFactor[]>([]);
  const [qrSvg, setQrSvg] = useState<string | null>(null);
  const [enrollFactorId, setEnrollFactorId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(
    null
  );
  const [busy, setBusy] = useState(false);

  const loadFactors = async () => {
    if (!supabase) return;
    const { data } = await supabase.auth.mfa.listFactors();
    setFactors((data?.totp || []) as MfaFactor[]);
  };

  useEffect(() => {
    loadFactors();
  }, []);

  const verifiedFactor = factors.find((f) => f.status === 'verified');

  const handleEnroll = async () => {
    if (!supabase) return;
    setBusy(true);
    setFeedback(null);
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: 'ITT GENERADOR TOTP',
    });
    setBusy(false);

    if (error || !data) {
      setFeedback({ type: 'error', text: 'No se pudo iniciar la configuración de 2FA.' });
      return;
    }

    setEnrollFactorId(data.id);
    setQrSvg(data.totp.qr_code);
  };

  const handleVerifyEnroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !enrollFactorId) return;
    setBusy(true);
    setFeedback(null);

    const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({
      factorId: enrollFactorId,
    });
    if (chErr || !ch) {
      setBusy(false);
      setFeedback({ type: 'error', text: 'No se pudo generar el reto de verificación.' });
      return;
    }

    const { error: verErr } = await supabase.auth.mfa.verify({
      factorId: enrollFactorId,
      challengeId: ch.id,
      code: code.trim(),
    });
    setBusy(false);

    if (verErr) {
      setFeedback({ type: 'error', text: 'Código incorrecto. Verifica tu aplicación autenticadora.' });
      return;
    }

    setQrSvg(null);
    setEnrollFactorId(null);
    setCode('');
    setFeedback({ type: 'success', text: 'Verificación en dos pasos activada correctamente.' });
    await loadFactors();
  };

  const handleUnenroll = async (factorId: string) => {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    setBusy(false);
    if (error) {
      setFeedback({ type: 'error', text: 'No se pudo desactivar la verificación en dos pasos.' });
      return;
    }
    setFeedback({ type: 'info', text: 'Verificación en dos pasos desactivada.' });
    await loadFactors();
  };

  return (
    <AppShell>
      <div className="max-w-xl mx-auto space-y-6">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-[#1E3A5F]"
        >
          <ArrowLeft className="w-4 h-4" /> Volver
        </button>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-slate-100 text-[#1E3A5F]">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Seguridad de la cuenta</h1>
              <p className="text-sm text-slate-500">
                Verificación en dos pasos (TOTP) mediante aplicación autenticadora.
              </p>
            </div>
          </div>

          {(user?.rol === 'encargado' || user?.rol === 'admin') && !verifiedFactor && (
            <FeedbackBanner
              type="info"
              message="Recomendación: Para cuentas de Encargado y Administrador se recomienda activar la verificación en dos pasos."
            />
          )}

          {feedback && (
            <FeedbackBanner
              type={feedback.type}
              message={feedback.text}
              onClose={() => setFeedback(null)}
            />
          )}

          {verifiedFactor ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-sm text-emerald-900">
                La verificación en dos pasos está <strong>activa</strong> en tu cuenta.
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleUnenroll(verifiedFactor.id)}
                className="px-4 py-2.5 rounded-xl border border-rose-300 text-rose-700 text-sm font-medium hover:bg-rose-50"
              >
                Desactivar verificación en dos pasos
              </button>
            </div>
          ) : qrSvg ? (
            <form onSubmit={handleVerifyEnroll} className="space-y-4">
              <p className="text-sm text-slate-600">
                1. Escanea este código QR con Google Authenticator, Microsoft Authenticator o Authy.
              </p>
              <div className="flex justify-center p-4 bg-white border border-slate-200 rounded-xl">
                <img src={qrSvg} alt="Código QR 2FA" className="w-48 h-48" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">
                  2. Ingresa el código de 6 dígitos para confirmar
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="000000"
                  className="w-full rounded-xl border border-slate-300 px-4 py-3 text-center text-lg tracking-widest"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-3.5 px-4 rounded-xl bg-[#1E3A5F] text-white font-semibold hover:bg-[#162d4a]"
              >
                {busy ? 'Activando...' : 'Activar 2FA'}
              </button>
            </form>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleEnroll}
              className="w-full py-3.5 px-4 rounded-xl bg-[#1E3A5F] text-white font-semibold hover:bg-[#162d4a]"
            >
              Configurar verificación en dos pasos
            </button>
          )}
        </div>
      </div>
    </AppShell>
  );
}
