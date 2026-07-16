import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { AdminLiveMap } from '@/components/admin/admin-live-map';
import {
  AdminAlert,
  AdminNavbar,
  AdminTokens,
  ConfirmDialog,
  NAVBAR_HEIGHT_PX,
} from '@/components/admin/admin-shell';
import { CombisPanel } from '@/components/admin/panels/combis-panel';
import { RouteFormPanel } from '@/components/admin/panels/route-form-panel';
import { RoutesListPanel, type RouteRowVM } from '@/components/admin/panels/routes-list-panel';
import { loadCombisByRoute } from '@/data/combis-repository';
import { invalidateRoutesCache } from '@/data/routes-repository';
import type { CombiRoute, LatLng } from '@/data/types';
import { supabase } from '@/lib/supabase';

/**
 * Workspace admin unificado.
 *
 * Layout fijo en dos columnas:
 *   - IZQUIERDA (50vw): panel activo (lista / form / combis). Scroll propio.
 *   - DERECHA  (50vw): mapa en vivo. Position fixed, no se mueve nunca.
 *
 * Panels intercambiables sin cambiar de URL — el mapa permanece visible en
 * todo momento (feedback constante de qué rutas están activas).
 *
 * Nielsen aplicado:
 *  - #1 Visibility: mapa siempre a la vista muestra el efecto de cada
 *    cambio inmediatamente.
 *  - #3 User control: "← Volver a rutas" en cada panel; toggle FIFO en
 *    el mapa; el admin nunca se pierde en flujo modal.
 *  - #4 Consistency: navbar glass fija arriba en todas las secciones.
 *  - #8 Aesthetic: paleta cálida cohesiva; sin ruido; jerarquía clara.
 */

const MAX_ACTIVE_ROUTES = 5;

type RouteRow = {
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

type Panel =
  | { kind: 'list' }
  | { kind: 'new-route' }
  | { kind: 'edit-route'; routeId: number }
  | { kind: 'combis'; routeId: number };

export default function AdminDashboardWeb() {
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [combisByRoute, setCombisByRoute] = useState<Record<string, { total: number; operativas: number }>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [activeIds, setActiveIds] = useState<string[]>([]);
  const [panel, setPanel] = useState<Panel>({ kind: 'list' });
  const [flash, setFlash] = useState<string | null>(null);
  // Contador que incrementa cuando el admin modifica combis, para que
  // `AdminLiveMap` refetchee y refleje el cambio en el mapa.
  const [combisVersion, setCombisVersion] = useState(0);
  // Preview de recorrido: se llena cuando el admin sube un KML en el
  // form de nueva/editar ruta. Se muestra punteado en el mapa.
  const [previewPolyline, setPreviewPolyline] = useState<LatLng[] | null>(null);
  // Confirmación modal para eliminación de ruta.
  const [routeToDelete, setRouteToDelete] = useState<{ id: number; label: string } | null>(null);

  // Título dinámico del <head> según el panel activo. Mejora la UX cuando
  // el admin tiene múltiples tabs: cada pestaña dice en qué está.
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const suffix = ' · Kombi Admin';
    let base: string;
    switch (panel.kind) {
      case 'list': base = 'Panel de rutas'; break;
      case 'new-route': base = 'Nueva ruta'; break;
      case 'edit-route': base = 'Editar ruta'; break;
      case 'combis': base = 'Combis'; break;
    }
    document.title = base + suffix;
  }, [panel]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: rutasErr } = await supabase
        .from('rutas')
        .select(
          `id_ruta, codigo, nombre_ruta, color_hex, color_franja,
           descripcion_visual, tarifa, es_circular,
           recorrido, empresas_transporte ( nombre )`,
        )
        // Newest-first: id_ruta autoincrement → mayor id = creada más
        // recientemente. Nueva ruta aparece arriba de todo.
        .order('id_ruta', { ascending: false });
      if (rutasErr) throw rutasErr;
      const rows = (data ?? []) as unknown as RouteRow[];
      setRoutes(rows);

      // Refresh counters de combis en paralelo (no bloquea el render).
      const combisEntries = await Promise.all(
        rows.map(async (r) => {
          const cs = await loadCombisByRoute(`route-${r.id_ruta}`);
          return [
            `route-${r.id_ruta}`,
            { total: cs.length, operativas: cs.filter((c) => c.operativa).length },
          ] as const;
        }),
      );
      const next: Record<string, { total: number; operativas: number }> = {};
      combisEntries.forEach(([id, v]) => (next[id] = v));
      setCombisByRoute(next);
    } catch (e) {
      setError(`Error al cargar datos: ${(e as { message?: string })?.message ?? String(e)}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const routeVMs = useMemo<RouteRowVM[]>(
    () =>
      routes.map((r) => {
        const empresa = Array.isArray(r.empresas_transporte)
          ? r.empresas_transporte[0]?.nombre
          : r.empresas_transporte?.nombre;
        const coords = r.recorrido?.coordinates ?? [];
        const polyline: LatLng[] = coords.map(([lng, lat]) => ({
          latitude: lat,
          longitude: lng,
        }));
        const combiRoute: CombiRoute = {
          id: `route-${r.id_ruta}`,
          code: r.codigo ?? `ruta-${r.id_ruta}`,
          name: r.nombre_ruta,
          operator: empresa ?? '—',
          colorPrincipal: r.color_hex ?? '#1F2A44',
          colorFranja: r.color_franja ?? '#FFFFFF',
          descripcionVisual: r.descripcion_visual ?? undefined,
          fare: Number(r.tarifa ?? 1.3),
          avgSpeedKmh: 22,
          isLoop: r.es_circular ?? false,
          polyline,
        };
        const c = combisByRoute[combiRoute.id];
        return {
          id_ruta: r.id_ruta,
          codigo: r.codigo,
          nombre_ruta: r.nombre_ruta,
          empresaName: empresa ?? '—',
          tarifa: Number(r.tarifa ?? 1.3),
          esCircular: r.es_circular ?? false,
          colorPrincipal: r.color_hex ?? '#1F2A44',
          colorFranja: r.color_franja ?? '#FFFFFF',
          combisTotal: c?.total ?? 0,
          combisOperativas: c?.operativas ?? 0,
          combiRoute,
        };
      }),
    [routes, combisByRoute],
  );

  const routeById = useCallback(
    (id: number) => routeVMs.find((r) => r.id_ruta === id) ?? null,
    [routeVMs],
  );

  const requestDelete = (id: number, label: string) => setRouteToDelete({ id, label });

  const confirmDelete = async () => {
    if (!routeToDelete) return;
    const { id, label } = routeToDelete;
    setDeletingId(id);
    try {
      const { error: delErr } = await supabase.from('rutas').delete().eq('id_ruta', id);
      if (delErr) throw delErr;
      invalidateRoutesCache();
      setActiveIds((prev) => prev.filter((rid) => rid !== `route-${id}`));
      setFlash(`Ruta "${label}" eliminada.`);
      setRouteToDelete(null);
      await loadData();
    } catch (e) {
      // eslint-disable-next-line no-alert
      window.alert(`Error al eliminar: ${(e as { message?: string })?.message ?? e}`);
    } finally {
      setDeletingId(null);
    }
  };

  const toggleActive = useCallback((id: string) => {
    setActiveIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      const next = [...prev, id];
      if (next.length > MAX_ACTIVE_ROUTES) next.shift();
      return next;
    });
  }, []);

  const activeRoutes = useMemo<CombiRoute[]>(
    () =>
      activeIds
        .map((id) => routeVMs.find((r) => r.combiRoute.id === id)?.combiRoute)
        .filter((r): r is CombiRoute => !!r),
    [activeIds, routeVMs],
  );

  // Cuando el admin abre "Combis" de una ruta, la activamos en el mapa
  // automáticamente. Feedback inmediato de qué ruta estamos gestionando.
  const openCombis = (id: number) => {
    setPanel({ kind: 'combis', routeId: id });
    const routeId = `route-${id}`;
    setActiveIds((prev) => (prev.includes(routeId) ? prev : (() => {
      const next = [...prev, routeId];
      if (next.length > MAX_ACTIVE_ROUTES) next.shift();
      return next;
    })()));
  };

  const backToList = () => setPanel({ kind: 'list' });

  return (
    <div style={S.page}>
      <AdminNavbar />

      {/* Left column — panel activo */}
      <main className="admin-left-col" style={S.leftCol}>
        {flash && (
          <AdminAlert kind="success" onDismiss={() => setFlash(null)}>
            {flash}
          </AdminAlert>
        )}
        {error && (
          <AdminAlert kind="error">
            <span style={{ marginRight: 12 }}>{error}</span>
            <button
              type="button"
              onClick={loadData}
              style={S.retryBtn}>
              ↻ Reintentar
            </button>
          </AdminAlert>
        )}

        {panel.kind === 'list' && (
          <RoutesListPanel
            routes={routeVMs}
            activeIds={activeIds}
            loading={loading}
            deletingId={deletingId}
            onToggleActive={toggleActive}
            onOpenNew={() => setPanel({ kind: 'new-route' })}
            onOpenEdit={(id) => setPanel({ kind: 'edit-route', routeId: id })}
            onOpenCombis={openCombis}
            onDelete={requestDelete}
            onReload={loadData}
          />
        )}

        {panel.kind === 'new-route' && (
          <RouteFormPanel
            mode="create"
            onPolylinePreview={(pts) => setPreviewPolyline(pts.length ? pts : null)}
            onSuccess={(id) => {
              invalidateRoutesCache();
              setPreviewPolyline(null);
              setFlash('Ruta creada. Ahora agrega su flota de combis.');
              loadData().then(() => openCombis(id));
            }}
            onCancel={() => {
              setPreviewPolyline(null);
              backToList();
            }}
          />
        )}

        {panel.kind === 'edit-route' && (
          <RouteFormPanel
            mode="edit"
            routeId={panel.routeId}
            onPolylinePreview={(pts) => setPreviewPolyline(pts.length ? pts : null)}
            onSuccess={() => {
              invalidateRoutesCache();
              setPreviewPolyline(null);
              setFlash('Cambios guardados.');
              loadData();
              backToList();
            }}
            onCancel={() => {
              setPreviewPolyline(null);
              backToList();
            }}
            onDeleted={() => {
              invalidateRoutesCache();
              setPreviewPolyline(null);
              const routeId = `route-${panel.routeId}`;
              setActiveIds((prev) => prev.filter((rid) => rid !== routeId));
              setFlash('Ruta eliminada.');
              loadData();
              backToList();
            }}
          />
        )}

        {panel.kind === 'combis' && (() => {
          const row = routeById(panel.routeId);
          if (!row) {
            return (
              <AdminAlert kind="error">
                No encontramos esta ruta. Puede que haya sido eliminada.
              </AdminAlert>
            );
          }
          return (
            <CombisPanel
              route={row.combiRoute}
              onBack={backToList}
              onCombisChanged={() => {
                setCombisVersion((v) => v + 1);
                // Actualiza los contadores del listado sin refetch pesado.
                loadCombisByRoute(row.combiRoute.id).then((cs) => {
                  setCombisByRoute((prev) => ({
                    ...prev,
                    [row.combiRoute.id]: {
                      total: cs.length,
                      operativas: cs.filter((c) => c.operativa).length,
                    },
                  }));
                });
              }}
            />
          );
        })()}
      </main>

      {/* Right column — mapa (position: fixed) */}
      <aside className="admin-right-col" style={S.rightCol} aria-label="Mapa en vivo">
        <div className="admin-map-canvas" style={S.mapCanvas}>
          <AdminLiveMap
            activeRoutes={activeRoutes}
            combisVersion={combisVersion}
            previewPolyline={previewPolyline}
          />

          {/* Overlay preview: badge cuando hay recorrido en preview */}
          {previewPolyline && previewPolyline.length > 0 && (
            <div style={S.previewBadge}>
              <span style={S.previewBadgeDot} aria-hidden />
              <span>
                <strong>Preview</strong> · {previewPolyline.length} puntos del KML
              </span>
            </div>
          )}

          {/* Overlay superior: chips de rutas activas + status */}
          <div style={S.mapOverlayTop}>
            <div style={S.mapStatus}>
              <span style={S.mapStatusIcon} aria-hidden>●</span>
              <span>
                {activeRoutes.length === 0
                  ? 'Sin rutas activas'
                  : `${activeRoutes.length} de ${MAX_ACTIVE_ROUTES} rutas activas`}
              </span>
              {activeIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveIds([])}
                  style={S.mapClearBtn}>
                  Limpiar
                </button>
              )}
            </div>
            {activeRoutes.length > 0 && (
              <div style={S.mapChipsRow}>
                {activeRoutes.map((route) => (
                  <button
                    key={route.id}
                    type="button"
                    onClick={() => toggleActive(route.id)}
                    style={{
                      ...S.mapChip,
                      borderColor: route.colorFranja,
                    }}
                    aria-label={`Quitar ${route.code} del mapa`}>
                    <span
                      style={{
                        ...S.mapChipDot,
                        background: route.colorPrincipal,
                        borderStyle: 'solid',
                        borderWidth: 2,
                        borderColor: route.colorFranja,
                      }}
                    />
                    <span style={S.mapChipLabel}>{route.code}</span>
                    <span style={S.mapChipClose}>×</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Overlay central: hint cuando no hay rutas activas ni preview */}
          {activeRoutes.length === 0 && (!previewPolyline || previewPolyline.length === 0) && (
            <div style={S.mapEmptyOverlay}>
              <div style={S.mapEmptyCard}>
                <div style={S.mapEmptyIcon}>🗺️</div>
                <div style={S.mapEmptyTitle}>Selecciona una ruta</div>
                <div style={S.mapEmptyHint}>
                  Haz click en cualquier tarjeta de la lista para verla en el mapa.
                  Puedes mantener hasta {MAX_ACTIVE_ROUTES} rutas al mismo tiempo.
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>

      <ConfirmDialog
        open={!!routeToDelete}
        title="Eliminar ruta permanentemente"
        description={
          routeToDelete && (
            <>
              Vas a eliminar <strong>{routeToDelete.label}</strong>. También se borrarán
              todas las combis asignadas a esta ruta.
              <br />
              <br />
              Esta acción no se puede deshacer.
            </>
          )
        }
        confirmLabel="Eliminar ruta"
        cancelLabel="Cancelar"
        kind="danger"
        busy={deletingId !== null}
        onConfirm={confirmDelete}
        onCancel={() => setRouteToDelete(null)}
      />
    </div>
  );
}

const S: Record<string, React.CSSProperties> = {
  retryBtn: {
    background: '#FFFFFF',
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: 'rgba(143, 32, 40, 0.35)',
    color: '#8F2028',
    padding: '5px 12px',
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
    fontFamily: 'inherit',
  },
  page: {
    // expo-router en web envuelve cada pantalla en un contenedor con
    // overflow: hidden. Sin height + overflowY explícitos acá, el
    // contenido de la columna izquierda queda recortado y sin scroll.
    // El navbar y rightCol son position: fixed → siguen anclados al
    // viewport aunque este div sea el scroll container.
    height: '100vh',
    overflowY: 'auto',
    background: AdminTokens.pageBg,
  },
  leftCol: {
    // box-sizing: border-box para que el padding NO se sume al width 50vw.
    // Sin esto, el <main> (que hereda content-box por default en HTML)
    // ocuparía 50vw + 60px y taparía parte del mapa fijo.
    boxSizing: 'border-box',
    width: '50vw',
    minHeight: `calc(100vh - ${NAVBAR_HEIGHT_PX}px)`,
    padding: `${NAVBAR_HEIGHT_PX + 24}px 28px 40px 32px`,
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
    color: AdminTokens.ink,
  },
  rightCol: {
    // Sin padding — el mapa va flush a los bordes del navegador (top,
    // right, bottom) y contra el borde izquierdo del leftCol.
    position: 'fixed',
    top: NAVBAR_HEIGHT_PX,
    right: 0,
    width: '50vw',
    height: `calc(100vh - ${NAVBAR_HEIGHT_PX}px)`,
    boxSizing: 'border-box',
  },
  mapCanvas: {
    position: 'relative',
    width: '100%',
    height: '100%',
    overflow: 'hidden',
    background: '#F5F7FB',
    // Separación visual sutil del panel izquierdo. Sin sombra ni radius
    // para que el mapa se sienta parte del navegador, no una card.
    borderLeftStyle: 'solid',
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255, 255, 255, 0.6)',
  },
  mapOverlayTop: {
    position: 'absolute',
    top: 12,
    left: 12,
    right: 12,
    zIndex: 5,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    alignItems: 'flex-start',
  },
  mapStatus: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '7px 14px',
    borderRadius: 999,
    background: AdminTokens.glassBgStrong,
    backdropFilter: 'blur(12px) saturate(180%)',
    WebkitBackdropFilter: 'blur(12px) saturate(180%)',
    fontSize: 12,
    fontWeight: 700,
    color: AdminTokens.ink,
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: AdminTokens.glassBorder,
    boxShadow: '0 6px 20px rgba(20, 31, 58, 0.10)',
  },
  mapStatusIcon: { color: AdminTokens.primary, fontSize: 10 },
  mapClearBtn: {
    marginLeft: 6,
    background: 'transparent',
    borderStyle: 'solid',
    borderWidth: 0,
    borderColor: 'transparent',
    color: AdminTokens.primary,
    fontSize: 12,
    fontWeight: 800,
    cursor: 'pointer',
    padding: 0,
  },
  mapChipsRow: { display: 'flex', flexWrap: 'wrap', gap: 6 },
  mapChip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '3px 8px 3px 4px',
    borderRadius: 999,
    borderStyle: 'solid',
    borderWidth: 2,
    background: AdminTokens.glassBgStrong,
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    cursor: 'pointer',
    fontSize: 11,
    fontWeight: 800,
    color: AdminTokens.ink,
    boxShadow: '0 3px 10px rgba(20, 31, 58, 0.08)',
  },
  mapChipDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    display: 'inline-block',
  },
  mapChipLabel: { letterSpacing: 0.3 },
  mapChipClose: {
    marginLeft: 2,
    fontSize: 13,
    lineHeight: 1,
    color: AdminTokens.inkFaint,
    fontWeight: 700,
  },
  previewBadge: {
    position: 'absolute',
    bottom: 16,
    left: 16,
    zIndex: 5,
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '8px 14px',
    borderRadius: 999,
    background: AdminTokens.glassBgStrong,
    backdropFilter: 'blur(14px) saturate(180%)',
    WebkitBackdropFilter: 'blur(14px) saturate(180%)',
    fontSize: 12,
    color: AdminTokens.ink,
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: AdminTokens.glassBorder,
    boxShadow: '0 8px 24px rgba(10, 15, 36, 0.10)',
  },
  previewBadgeDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    background: AdminTokens.accent,
    boxShadow: '0 0 0 4px rgba(79, 82, 214, 0.18)',
    animation: 'admin-preview-pulse 1.6s ease-in-out infinite',
  },
  mapEmptyOverlay: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    pointerEvents: 'none',
  },
  mapEmptyCard: {
    background: AdminTokens.glassBgStrong,
    backdropFilter: 'blur(20px) saturate(180%)',
    WebkitBackdropFilter: 'blur(20px) saturate(180%)',
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: AdminTokens.glassBorder,
    borderRadius: 20,
    padding: '28px 32px',
    textAlign: 'center' as React.CSSProperties['textAlign'],
    maxWidth: 340,
    boxShadow: '0 10px 40px rgba(20, 31, 58, 0.10)',
  },
  mapEmptyIcon: { fontSize: 40, marginBottom: 10 },
  mapEmptyTitle: {
    fontSize: 16,
    fontWeight: 800,
    color: AdminTokens.ink,
    marginBottom: 6,
    letterSpacing: -0.2,
  },
  mapEmptyHint: { fontSize: 13, color: AdminTokens.inkSoft, lineHeight: 1.5 },
};
