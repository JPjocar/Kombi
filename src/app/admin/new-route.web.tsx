import { router } from 'expo-router';
import React, { useState } from 'react';

import { RouteForm } from '@/components/admin/route-form';

/**
 * Web-only admin form for creating a combi route.
 * URL: /admin/new-route
 */
export default function NewRouteAdminWeb() {
  const [success, setSuccess] = useState<string | null>(null);

  const goToDashboard = () => router.replace('/admin' as never);

  return (
    <div style={S.page}>
      <div style={S.card}>
        <header style={S.header}>
          <button
            type="button"
            onClick={goToDashboard}
            style={S.backLink}>
            ← Volver al dashboard
          </button>
          <h1 style={S.h1}>Nueva ruta de combi</h1>
          <p style={S.subtitle}>
            Crea una ruta nueva. Sube el archivo .kml exportado desde Google
            My Maps y nosotros extraemos el recorrido automáticamente.
          </p>
        </header>

        {success && <div style={S.alertSuccess}>{success}</div>}

        <RouteForm
          mode="create"
          onSuccess={(id) => {
            setSuccess(`✅ Ruta creada (id ${id}). Redirigiendo...`);
            setTimeout(goToDashboard, 900);
          }}
          onCancel={goToDashboard}
        />
      </div>
    </div>
  );
}

const S: Record<string, React.CSSProperties> = {
  page: {
    // Make the page itself the scroll container so tall forms (e.g. with
    // a large alert/preview block) can scroll instead of being clipped by
    // expo-router's web screen wrapper.
    height: '100vh',
    overflowY: 'auto',
    background: '#F5F7FB',
    padding: '32px 16px',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'flex-start',
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  },
  card: {
    background: '#FFFFFF',
    borderRadius: 20,
    boxShadow: '0 10px 40px rgba(15, 22, 35, 0.08)',
    padding: 32,
    maxWidth: 720,
    width: '100%',
  },
  header: { marginBottom: 24 },
  backLink: {
    background: 'transparent',
    border: 'none',
    color: '#FF6A3D',
    cursor: 'pointer',
    fontSize: 13,
    fontWeight: 700,
    padding: 0,
    marginBottom: 12,
  },
  h1: { margin: 0, fontSize: 28, fontWeight: 800, color: '#0F1623' },
  subtitle: { margin: '8px 0 0', color: '#5A6478', fontSize: 14, lineHeight: 1.5 },
  alertSuccess: {
    padding: '12px 16px',
    borderRadius: 12,
    background: 'rgba(46, 204, 113, 0.12)',
    color: '#1E8849',
    fontSize: 14,
    fontWeight: 600,
    marginBottom: 16,
  },
};
