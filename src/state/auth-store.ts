import type { Session, User } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';

import { supabase } from '@/lib/supabase';

/**
 * Auth store para el panel de administración.
 *
 * Espeja la sesión de Supabase (source of truth: AsyncStorage vía el
 * cliente) y expone helpers para login / logout. El rol admin se determina
 * por `session.user.app_metadata.role === 'admin'` — este campo es
 * writable-solo-por-service-role, así que un usuario común no puede
 * autoescalarse.
 *
 * `loading` arranca en true y flipa a false una vez que se resolvió la
 * sesión persistida al arrancar la app. El auth-guard del /admin lo usa
 * para no parpadear el login si el admin ya está logueado.
 */

type AuthState = {
  session: Session | null;
  user: User | null;
  isAdmin: boolean;
  loading: boolean;
};

function computeState(session: Session | null): AuthState {
  const role =
    (session?.user?.app_metadata as { role?: string } | undefined)?.role ?? null;
  return {
    session,
    user: session?.user ?? null,
    isAdmin: role === 'admin',
    loading: false,
  };
}

let state: AuthState = {
  session: null,
  user: null,
  isAdmin: false,
  loading: true,
};
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

let bootstrapped = false;
function bootstrap() {
  if (bootstrapped) return;
  bootstrapped = true;
  supabase.auth.getSession().then(({ data }) => {
    state = computeState(data.session ?? null);
    emit();
  });
  supabase.auth.onAuthStateChange((_event, session) => {
    state = computeState(session ?? null);
    emit();
  });
}

export const authStore = {
  get(): AuthState {
    return state;
  },
  bootstrap,
  async signIn(email: string, password: string) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  },
  async signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function useAuthStore<T>(selector: (s: AuthState) => T): T {
  return useSyncExternalStore(
    authStore.subscribe,
    () => selector(authStore.get()),
    () => selector(authStore.get()),
  );
}
