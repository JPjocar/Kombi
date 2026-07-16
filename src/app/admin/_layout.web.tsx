import { Stack, useRouter, useSegments } from 'expo-router';
import React, { useEffect } from 'react';

// Side-effect import: inyecta Inter + reglas responsivas + keyframes al
// cargar cualquier ruta admin (incluida /admin/login).
import '@/components/admin/admin-shell';
import { authStore, useAuthStore } from '@/state/auth-store';

/**
 * Layout web del /admin con guard de autenticación.
 *
 * Reglas:
 *  - `/admin/login` es público.
 *  - Cualquier otra ruta admin/* requiere sesión activa CON
 *    `app_metadata.role === 'admin'`.
 *  - Si el usuario está logueado pero NO es admin, se hace signOut y se
 *    redirige a /admin/login (defensa en profundidad — el RLS de la BD
 *    igual bloquearía las escrituras).
 *
 * IMPORTANTE — SSR: expo-router pre-renderiza las rutas web con
 * `web.output: "static"`. En ese momento no hay `window` y AsyncStorage
 * tira `ReferenceError`. Por eso el bootstrap del auth-store se dispara
 * dentro de un useEffect (solo cliente), no a nivel de módulo.
 *
 * Nielsen #1 (system status): mientras se resuelve la sesión persistida
 * mostramos un splash en blanco para no parpadear el login cuando el
 * admin ya estaba autenticado.
 */

export default function AdminLayoutWeb() {
  // Dispara la lectura de la sesión persistida solo en cliente.
  useEffect(() => {
    authStore.bootstrap();
  }, []);

  const session = useAuthStore((s) => s.session);
  const isAdmin = useAuthStore((s) => s.isAdmin);
  const loading = useAuthStore((s) => s.loading);
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    // Cast a string porque el generador de typedRoutes aún no incluye
    // /admin/login y /admin/combis (se regenera al levantar el dev server).
    const inLogin = String(segments[1] ?? '') === 'login';

    if (!session && !inLogin) {
      router.replace('/admin/login' as never);
      return;
    }
    if (session && !isAdmin) {
      // Logueado con cuenta sin rol admin → salir y volver al login.
      authStore.signOut().catch(() => {});
      router.replace('/admin/login' as never);
      return;
    }
    if (session && isAdmin && inLogin) {
      router.replace('/admin' as never);
    }
  }, [loading, session, isAdmin, segments, router]);

  if (loading) {
    return <div style={{ height: '100vh', background: '#F5F7FB' }} />;
  }

  return (
    <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
      <Stack.Screen name="login" />
      <Stack.Screen name="index" />
    </Stack>
  );
}
