import 'react-native-url-polyfill/auto';

import { createClient } from '@supabase/supabase-js';

/**
 * Supabase client for Kombi.
 *
 * Uses the project's anon/publishable key, so all reads/writes are subject
 * to Row-Level Security policies on each table. The key may safely ship
 * to the client — RLS is what guards the data.
 *
 * Auth session persistence is disabled because we're running anon-only
 * for now (per product decision). When we add Supabase Auth later, swap
 * in `@react-native-async-storage/async-storage` as the storage adapter.
 */

const SUPABASE_URL = 'https://ngipcecvgyfpskwrlvhh.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_53y91_kg9NTJfpfM058yvA_sow-YCe3';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});
