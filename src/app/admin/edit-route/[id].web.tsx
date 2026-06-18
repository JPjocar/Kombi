import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';

import { RouteForm, type RouteFormInitial } from '@/components/admin/route-form';
import { invalidateRoutesCache } from '@/data/routes-repository';
import { supabase } from '@/lib/supabase';

/**
 * Web-only admin form for editing an existing combi route.
 * URL: /admin/edit-route/:id
 */

type EditRouteRow = {
  id_ruta: number;
  codigo: string | null;
  nombre_ruta: string;
  color_hex: string | null;
  color_franja: string | null;
  descripcion_visual: string | null;
  tarifa: number | string | null;
  velocidad_kmh: number | string | null;
  es_circular: boolean | null;
  recorrido: { coordinates?: [number, number][] } | null;
  empresas_transporte: { nombre: string } | { nombre: string }[] | null;
};

export default function EditRouteAdminWeb() {
  const params = useLocalSearchParams<{ id: string }>();
  const routeId = Number(params.id);

  const [initial, setInitial] = useState<RouteFormInitial | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const goToDashboard = () => router.replace('/admin' as never);

  useEffect(() => {
    if (!Number.isFinite(routeId)) {
      setLoadError('ID de ruta inválido.');
      setLoading(false);
      return;
    }
    (async () => {
      setLoading(true);
      const { data, error } = await supabase
        .from('rutas')
        .select(
          `id_ruta, codigo, nombre_ruta, color_hex, color_franja,
           descripcion_visual, tarifa, velocidad_kmh, es_circular,
           recorrido, empresas_transporte ( nombre )`,
        )
        .eq('id_ruta', routeId)
        .single();
      if (error || !data) {
        setLoadError(`No encontramos la ruta: ${error?.message ?? 'desconocida'}`);
        setLoading(false);
        return;
      }
      const row = data as unknown as EditRouteRow;
      const empresa = Array.isArray(row.empresas_transporte)
        ? row.empresas_transporte[0]?.nombre
        : row.empresas_transporte?.nombre;
      setInitial({
        empresaName: empresa ?? '',
        codigo: row.codigo ?? '',
        nombreRuta: row.nombre_ruta ?? '',
        tarifa: Number(row.tarifa ?? 1.3),
        velocidad: Number(row.velocidad_kmh ?? 22),
        esCircular: row.es_circular ?? true,
        colorPrincipal: row.color_hex ?? '#FFFFFF',
        colorFranja: row.color_franja ?? '#1E5AE6',
        descripcionVisual: row.descripcion_visual ?? '',
        existingPointCount: row.recorrido?.coordinates?.length ?? 0,
      });
      setLoading(false);
    })();
  }, [routeId]);

  const onDelete = async () => {
    if (!initial) return;
    // eslint-disable-next-line no-alert
    if (
      !window.confirm(
        `¿Eliminar la ruta "${initial.nombreRuta}"? Esta acción no se puede deshacer.`,
      )
    ) {
      return;
    }
    setDeleting(true);
    try {
      const { error } = await supabase.from('rutas').delete().eq('id_ruta', routeId);
      if (error) throw error;
      invalidateRoutesCache();
      goToDashboard();
    } catch (e) {
      // eslint-disable-next-line no-alert
      window.alert(
        `Error al eliminar: ${(e as { message?: string })?.message ?? String(e)}`,
      );
    } finally {
      setDeleting(false);
    }
  };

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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16 }}>
            <div>
              <h1 style={S.h1}>Editar ruta</h1>
              <p style={S.subtitle}>
                {initial?.codigo
                  ? `Modifica los datos de ${initial.codigo}. El recorrido KML actual se mantiene a menos que subas otro.`
                  : 'Cargando datos de la ruta...'}
              </p>
            </div>
            {initial && !loading && (
              <button
                type="button"
                onClick={onDelete}
                disabled={deleting}
                style={{
                  ...S.btn,
                  ...S.btnDanger,
                  opacity: deleting ? 0.6 : 1,
                }}>
                {deleting ? 'Eliminando…' : '🗑 Eliminar ruta'}
              </button>
            )}
          </div>
        </header>

        {success && <div style={S.alertSuccess}>{success}</div>}
        {loadError && <div style={S.alertError}>{loadError}</div>}

        {loading ? (
          <div style={S.loading}>Cargando…</div>
        ) : initial ? (
          <RouteForm
            mode="edit"
            routeId={routeId}
            initial={initial}
            onSuccess={(id) => {
              setSuccess(`✅ Ruta actualizada (id ${id}). Redirigiendo...`);
              setTimeout(goToDashboard, 900);
            }}
            onCancel={goToDashboard}
          />
        ) : null}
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
  loading: { padding: 60, textAlign: 'center', color: '#94A0B5', fontSize: 14 },
  alertSuccess: {
    padding: '12px 16px',
    borderRadius: 12,
    background: 'rgba(46, 204, 113, 0.12)',
    color: '#1E8849',
    fontSize: 14,
    fontWeight: 600,
    marginBottom: 16,
  },
  alertError: {
    padding: '12px 16px',
    borderRadius: 12,
    background: 'rgba(231, 76, 94, 0.1)',
    color: '#B0273E',
    fontSize: 14,
    fontWeight: 600,
    marginBottom: 16,
  },
  btn: {
    border: 'none',
    padding: '10px 16px',
    borderRadius: 10,
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  btnDanger: { background: 'rgba(231, 76, 94, 0.13)', color: '#B0273E' },
};
