import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { BrandingConfig, UserProfile } from '../types';

interface AuthContextValue {
  user: UserProfile | null;
  branding: BrandingConfig;
  loading: boolean;
  error: string | null;
  needsMfa: boolean;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const DEFAULT_BRANDING: BrandingConfig = {
  nombre_empresa: 'ITT INGENIERÍA',
  color_primario: '#1E3A5F',
  color_secundario: '#475569',
  fuente: 'Inter',
  logo_url: '/assets/logo.png',
  pie_direccion: 'Carrera 3D # 60 - 15 / Bogotá D.C - Colombia',
  pie_telefono: '(+57) (1) 746 4645 / 745 1992',
  pie_correo: 'info@ittingenieria.com / licitaciones@ittingenieria.com',
  pie_web: 'www.ittingenieria.com',
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [branding, setBranding] = useState<BrandingConfig>(DEFAULT_BRANDING);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [needsMfa, setNeedsMfa] = useState(false);

  const loadUserAndBranding = useCallback(async () => {
    if (!supabase || !isSupabaseConfigured) {
      setError('Falta configurar Supabase en frontend/.env.');
      setLoading(false);
      return;
    }

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      if (!sessionData.session) {
        setUser(null);
        setNeedsMfa(false);
        setLoading(false);
        return;
      }

      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
        setNeedsMfa(true);
        setUser(null);
        setLoading(false);
        return;
      }
      setNeedsMfa(false);

      const me = await apiFetch<{ user: UserProfile; branding: BrandingConfig | null }>(
        '/api/auth/me'
      );
      setUser(me.user);
      if (me.branding) {
        setBranding(me.branding);
      }
      setError(null);
    } catch (err) {
      setUser(null);
      setError(err instanceof Error ? err.message : 'No se pudo cargar tu sesión.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUserAndBranding();
    if (!supabase) return;
    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      loadUserAndBranding();
    });
    return () => {
      listener.subscription.unsubscribe();
    };
  }, [loadUserAndBranding]);

  useEffect(() => {
    document.documentElement.style.setProperty('--brand-primary', branding.color_primario);
    document.documentElement.style.setProperty('--brand-secondary', branding.color_secundario);
  }, [branding]);

  const signOut = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setUser(null);
    setNeedsMfa(false);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        branding,
        loading,
        error,
        needsMfa,
        refreshProfile: loadUserAndBranding,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
