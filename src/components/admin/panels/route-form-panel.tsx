import React, { useEffect, useState } from 'react';

import {
  AdminAlert,
  AdminButton,
  AdminTokens,
  ConfirmDialog,
} from '@/components/admin/admin-shell';
import { RouteForm, type RouteFormInitial } from '@/components/admin/route-form';
import type { LatLng } from '@/data/types';
import { supabase } from '@/lib/supabase';

/**
 * Panel: crear / editar ruta.
 *
 * En modo edit hace fetch de la ruta al montar. Al éxito, dispara
 * `onSuccess(id)` para que el orquestador decida el próximo panel
 * (típicamente: navegar al panel de combis para la ruta recién creada).
 */

type EditRouteRow = {
  id_ruta: number;
  codigo: string | null;
  nombre_ruta: string;
  color_hex: string | null;
  color_franja: string | null;
  descripcion_visual: string | null;
  tarifa: number | string | null;
  es_circular: boolean | null;
  recorrido: { coordinates?: [number, number][] } | null;
  empresas_transporte: { nombre: string } | { nombre: string }[] | null;
};

export type RouteFormPanelProps =
  | {
      mode: 'create';
      onSuccess: (id: number) => void;
      onCancel: () => void;
      onPolylinePreview?: (points: LatLng[]) => void;
    }
  | {
      mode: 'edit';
      routeId: number;
      onSuccess: (id: number) => void;
      onCancel: () => void;
      onPolylinePreview?: (points: LatLng[]) => void;
      onDeleted?: () => void;
    };

export function RouteFormPanel(props: RouteFormPanelProps) {
  const isEdit = props.mode === 'edit';
  const routeId = isEdit ? props.routeId : undefined;

  const [initial, setInitial] = useState<RouteFormInitial | null>(
    isEdit ? null : {} as RouteFormInitial,
  );
  const [loading, setLoading] = useState(isEdit);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [showDiscardModal, setShowDiscardModal] = useState(false);

  // Interceptor de cancel: si hay cambios sin guardar, abre el modal;
  // si no, cancela directamente. Cubre tanto el botón "← Volver a rutas"
  // del header del panel como el "Cancelar" del RouteForm.
  const requestCancel = () => {
    if (isDirty) setShowDiscardModal(true);
    else props.onCancel();
  };

  const confirmDiscard = () => {
    setShowDiscardModal(false);
    setIsDirty(false); // limpia el listener beforeunload antes del unmount
    props.onCancel();
  };

  useEffect(() => {
    if (!isEdit || !routeId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setLoadError(null);
      const { data, error } = await supabase
        .from('rutas')
        .select(
          `id_ruta, codigo, nombre_ruta, color_hex, color_franja,
           descripcion_visual, tarifa, es_circular,
           recorrido, empresas_transporte ( nombre )`,
        )
        .eq('id_ruta', routeId)
        .single();
      if (cancelled) return;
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
        esCircular: row.es_circular ?? true,
        colorPrincipal: row.color_hex ?? '#FFFFFF',
        colorFranja: row.color_franja ?? '#1E5AE6',
        descripcionVisual: row.descripcion_visual ?? '',
        existingPointCount: row.recorrido?.coordinates?.length ?? 0,
      });
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [isEdit, routeId]);

  const onDelete = async () => {
    if (!isEdit || !routeId || !initial) return;
    const label = initial.nombreRuta || `#${routeId}`;
    // eslint-disable-next-line no-alert
    if (
      !window.confirm(
        `¿Eliminar la ruta "${label}"? Se borrarán también todas sus combis. Esta acción no se puede deshacer.`,
      )
    ) {
      return;
    }
    setDeleting(true);
    try {
      const { error } = await supabase.from('rutas').delete().eq('id_ruta', routeId);
      if (error) throw error;
      props.mode === 'edit' && props.onDeleted?.();
    } catch (e) {
      // eslint-disable-next-line no-alert
      window.alert(`Error al eliminar: ${(e as { message?: string })?.message ?? String(e)}`);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={S.wrap}>
      <div style={S.headerRow}>
        <div>
          <button
            type="button"
            onClick={requestCancel}
            style={S.backBtn}
            aria-label="Volver a la lista de rutas">
            ← Volver a rutas
          </button>
          <h1 style={S.title}>
            {isEdit
              ? initial?.codigo
                ? `Editar ruta ${initial.codigo}`
                : 'Editar ruta'
              : 'Nueva ruta'}
          </h1>
          <p style={S.subtitle}>
            {isEdit
              ? 'Modifica los datos de la ruta. El recorrido KML actual se mantiene salvo que subas otro.'
              : 'Registra el recorrido y la identidad visual. Las combis se agregan aparte una vez creada.'}
          </p>
        </div>
        {isEdit && !loading && (
          <AdminButton.Danger
            onClick={onDelete}
            disabled={deleting}
            style={{ opacity: deleting ? 0.6 : 1 }}>
            {deleting ? 'Eliminando…' : '🗑 Eliminar'}
          </AdminButton.Danger>
        )}
      </div>

      {loadError && <AdminAlert kind="error">{loadError}</AdminAlert>}

      <section style={S.card}>
        {loading ? (
          <div style={S.loading}>Cargando datos de la ruta…</div>
        ) : initial ? (
          <RouteForm
            mode={isEdit ? 'edit' : 'create'}
            routeId={routeId}
            initial={initial}
            onSuccess={(id) => {
              setIsDirty(false); // limpia beforeunload antes del navigate
              props.onSuccess(id);
            }}
            onCancel={requestCancel}
            onPolylineChange={props.onPolylinePreview}
            onDirtyChange={setIsDirty}
          />
        ) : null}
      </section>

      <ConfirmDialog
        open={showDiscardModal}
        title="Descartar cambios"
        description={
          <>
            Tienes cambios sin guardar en este formulario. Si sales ahora,
            todo lo que llenaste se perderá.
          </>
        }
        confirmLabel="Descartar y salir"
        cancelLabel="Seguir editando"
        kind="danger"
        onConfirm={confirmDiscard}
        onCancel={() => setShowDiscardModal(false)}
      />
    </div>
  );
}

const S: Record<string, React.CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 16 },
  headerRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    flexWrap: 'wrap',
  },
  backBtn: {
    background: 'transparent',
    borderStyle: 'solid',
    borderWidth: 0,
    borderColor: 'transparent',
    color: AdminTokens.primary,
    fontSize: 13,
    fontWeight: 700,
    padding: 0,
    marginBottom: 8,
    cursor: 'pointer',
    fontFamily: 'inherit',
  },
  title: { margin: 0, fontSize: 24, fontWeight: 800, color: AdminTokens.ink, letterSpacing: -0.4 },
  subtitle: { margin: '6px 0 0', color: AdminTokens.inkSoft, fontSize: 13, lineHeight: 1.5 },
  card: {
    background: AdminTokens.surface,
    borderRadius: 20,
    padding: 24,
    boxShadow: AdminTokens.cardShadow,
  },
  loading: {
    padding: 60,
    textAlign: 'center',
    color: AdminTokens.inkFaint,
    fontSize: 14,
  },
};
