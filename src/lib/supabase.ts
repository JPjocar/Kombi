import 'react-native-url-polyfill/auto';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

/**
 * Supabase client para Kombi.
 *
 * La app de pasajeros funciona anónima (RLS con lectura pública). El panel
 * `/admin/*` requiere iniciar sesión con un usuario que tenga
 * `app_metadata.role === 'admin'`.
 *
 * Persistencia:
 *   - En cliente (browser / native): AsyncStorage (localStorage en web).
 *   - En prerender web (Expo output: static): NO hay `window`, así que
 *     usamos un storage no-op para evitar `ReferenceError: window is not
 *     defined` durante el bundling / static generation. La app siempre
 *     rehidrata la sesión en el primer render del cliente.
 */

const SUPABASE_URL = 'https://ngipcecvgyfpskwrlvhh.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_53y91_kg9NTJfpfM058yvA_sow-YCe3';

const isBrowser = typeof window !== 'undefined';

const noopStorage = {
  getItem: async (_key: string) => null,
  setItem: async (_key: string, _value: string) => {},
  removeItem: async (_key: string) => {},
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    storage: isBrowser ? AsyncStorage : noopStorage,
    persistSession: isBrowser,
    autoRefreshToken: isBrowser,
    detectSessionInUrl: false,
  },
});
