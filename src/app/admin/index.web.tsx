import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { AdminLiveMap } from '@/components/admin/admin-live-map';
import { invalidateRoutesCache } from '@/data/routes-repository';
import type { CombiRoute, LatLng } from '@/data/types';
import { supabase } from '@/lib/supabase';

/**
 * Admin dashboard for managing combi routes.
 * URL: /admin
 *
 * Shows aggregate stats, all registered routes in a sortable table, plus a
 * live map on the right. Click any row to show its polyline + 3 simulated
 * buses on the map. Up to 5 routes can be active at once — clicking a 6th
 * evicts the oldest one (FIFO), and clicking an already-active row
 * deactivates it (toggle).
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
  velocidad_kmh: number | string | null;
  es_circular: boolean | null;
  recorrido: { coordinates?: [number, number][] } | null;
  empresas_transporte: { nombre: string } | { nombre: string }[] | null;
};

type EnrichedRow = RouteRow & {
  empresaName: string;
  points: number;
  combiRoute: CombiRoute;
};

type SortKey = 'codigo' | 'nombre_ruta' | 'empresa' | 'tarifa' | 'puntos';

export default function AdminDashboardWeb() {
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [empresaCount, setEmpresaCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('codigo');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [deletingId, setDeletingId] = useState<number | null>(null);

  // FIFO list of route ids currently rendered on the live map.
  const [activeIds, setActiveIds] = useState<string[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rutasRes, empresasRes] = await Promise.all([
        supabase
          .from('rutas')
          .select(
            `id_ruta, codigo, nombre_ruta, color_hex, color_franja,
             descripcion_visual, tarifa, velocidad_kmh, es_circular,
             recorrido, empresas_transporte ( nombre )`,
          )
          .order('codigo'),
        supabase
          .from('empresas_transporte')
          .select('id_empresa', { count: 'exact', head: true }),
      ]);
      if (rutasRes.error) throw rutasRes.error;
      setRoutes((rutasRes.data ?? []) as unknown as RouteRow[]);
      setEmpresaCount(empresasRes.count ?? 0);
    } catch (e) {
      setError(
        `Error al cargar datos: ${(e as { message?: string })?.message ?? String(e)}`,
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const onDelete = async (id: number, label: string) => {
    // eslint-disable-next-line no-alert
    if (!window.confirm(`¿Eliminar la ruta "${label}"? Esta acción no se puede deshacer.`)) {
      return;
    }
    setDeletingId(id);
    try {
      const { error: delErr } = await supabase.from('rutas').delete().eq('id_ruta', id);
      if (delErr) throw delErr;
      invalidateRoutesCache();
      // Drop from active map state too — otherwise it would render a
      // polyline pointing at a route that no longer exists.
      setActiveIds((prev) => prev.filter((rid) => rid !== `route-${id}`));
      await loadData();
    } catch (e) {
      // eslint-disable-next-line no-alert
      window.alert(`Error al eliminar: ${(e as { message?: string })?.message ?? e}`);
    } finally {
      setDeletingId(null);
    }
  };

  const enriched = useMemo<EnrichedRow[]>(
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
          avgSpeedKmh: Number(r.velocidad_kmh ?? 22),
          isLoop: r.es_circular ?? false,
          polyline,
        };
        return {
          ...r,
          empresaName: empresa ?? '—',
          points: polyline.length,
          combiRoute,
        };
      }),
    [routes],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return enriched;
    return enriched.filter(
      (r) =>
        (r.codigo ?? '').toLowerCase().includes(q) ||
        r.nombre_ruta.toLowerCase().includes(q) ||
        r.empresaName.toLowerCase().includes(q),
    );
  }, [enriched, search]);

  const sorted = useMemo(() => {
    const arr = [...filtered];
    arr.sort((a, b) => {
      let av: string | number = '';
      let bv: string | number = '';
      switch (sortKey) {
        case 'codigo':
          av = a.codigo ?? '';
          bv = b.codigo ?? '';
          break;
        case 'nombre_ruta':
          av = a.nombre_ruta;
          bv = b.nombre_ruta;
          break;
        case 'empresa':
          av = a.empresaName;
          bv = b.empresaName;
          break;
        case 'tarifa':
          av = Number(a.tarifa ?? 0);
          bv = Number(b.tarifa ?? 0);
          break;
        case 'puntos':
          av = a.points;
          bv = b.points;
          break;
      }
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
    return arr;
  }, [filtered, sortKey, sortDir]);

  const stats = useMemo(() => {
    const totalRoutes = routes.length;
    const totalPoints = enriched.reduce((s, r) => s + r.points, 0);
    const avgFare =
      totalRoutes > 0
        ? routes.reduce((s, r) => s + Number(r.tarifa ?? 0), 0) / totalRoutes
        : 0;
    const circular = routes.filter((r) => r.es_circular).length;
    return { totalRoutes, totalPoints, avgFare, circular };
  }, [routes, enriched]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const sortArrow = (key: SortKey) =>
    sortKey === key ? (sortDir === 'asc' ? ' ↑' : ' ↓') : '';

  /**
   * Toggle a route on the live map:
   *   - already active → deactivate
   *   - not active + under cap → activate
   *   - not active + at cap (5) → activate AND evict the oldest one
   */
  const toggleActive = useCallback((id: string) => {
    setActiveIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      const next = [...prev, id];
      if (next.length > MAX_ACTIVE_ROUTES) next.shift();
      return next;
    });
  }, []);

  // Resolve activeIds → CombiRoute objects in toggle order. Skips ids
  // whose underlying row was removed (e.g. just deleted).
  const activeRoutes = useMemo<CombiRoute[]>(() => {
    return activeIds
      .map((id) => enriched.find((r) => r.combiRoute.id === id)?.combiRoute)
      .filter((r): r is CombiRoute => !!r);
  }, [activeIds, enriched]);

  return (
    <div style={S.page}>
      <div style={S.container}>
        <header style={S.header}>
          <div>
            <div style={S.brandLine}>
              <span style={S.brandDot} />
              <strong style={S.brandName}>Kombi</strong>
              <span style={S.brandPill}>Admin</span>
            </div>
            <h1 style={S.h1}>Panel de rutas</h1>
            <p style={S.subtitle}>
              Gestiona el catálogo de rutas y observa las combis en tiempo real.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={loadData}
              style={{ ...S.btn, ...S.btnGhost }}
              disabled={loading}>
              {loading ? 'Cargando…' : '↻ Recargar'}
            </button>
            <button
              type="button"
              onClick={() => router.push('/admin/new-route' as never)}
              style={{ ...S.btn, ...S.btnPrimary }}>
              + Nueva ruta
            </button>
          </div>
        </header>

        {/* Stats */}
        <section style={S.statsRow}>
          <StatCard label="Rutas registradas" value={stats.totalRoutes} accent="#FF6A3D" />
          <StatCard label="Empresas" value={empresaCount} accent="#2BC4B4" />
          <StatCard
            label="Tarifa promedio"
            value={`S/ ${stats.avgFare.toFixed(2)}`}
            accent="#F2C744"
          />
          <StatCard
            label="Rutas circulares"
            value={`${stats.circular} / ${stats.totalRoutes}`}
            accent="#1F2A44"
          />
          <StatCard
            label="Puntos totales"
            value={stats.totalPoints.toLocaleString('es-PE')}
            accent="#1E5AE6"
          />
        </section>

        {error && <div style={S.alertError}>{error}</div>}

        {/* Two-column workspace: table left, live map right (sticky). */}
        <div style={S.workspace}>
          <section style={S.tableCol}>
            <div style={S.toolbar}>
              <input
                placeholder="Buscar por código, nombre o empresa…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={S.searchInput}
              />
              <span style={S.toolbarMeta}>
                {sorted.length} de {routes.length} rutas
              </span>
            </div>

            <section style={S.card}>
              {loading && routes.length === 0 ? (
                <div style={S.emptyState}>Cargando rutas…</div>
              ) : sorted.length === 0 ? (
                <div style={S.emptyState}>
                  {search
                    ? 'Ninguna ruta coincide con la búsqueda.'
                    : 'Aún no hay rutas registradas.'}
                </div>
              ) : (
                <div style={S.tableWrap}>
                  <table style={S.table}>
                    <thead>
                      <tr style={S.headerRow}>
                        <th style={{ ...S.th, width: 32 }} aria-label="Activa" />
                        <th style={S.th} onClick={() => toggleSort('codigo')}>
                          Código{sortArrow('codigo')}
                        </th>
                        <th style={S.th} onClick={() => toggleSort('nombre_ruta')}>
                          Ruta{sortArrow('nombre_ruta')}
                        </th>
                        <th style={S.th} onClick={() => toggleSort('empresa')}>
                          Empresa{sortArrow('empresa')}
                        </th>
                        <th style={{ ...S.th, textAlign: 'right' }} onClick={() => toggleSort('tarifa')}>
                          Tarifa{sortArrow('tarifa')}
                        </th>
                        <th style={{ ...S.th, textAlign: 'right' }} onClick={() => toggleSort('puntos')}>
                          Puntos{sortArrow('puntos')}
                        </th>
                        <th style={S.th}>Tipo</th>
                        <th style={{ ...S.th, textAlign: 'right' }}>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sorted.map((r) => {
                        const isActive = activeIds.includes(r.combiRoute.id);
                        return (
                          <tr
                            key={r.id_ruta}
                            onClick={() => toggleActive(r.combiRoute.id)}
                            style={{
                              ...S.row,
                              ...(isActive ? S.rowActive : null),
                              cursor: 'pointer',
                            }}>
                            <td style={{ ...S.td, textAlign: 'center' }}>
                              <ActiveDot active={isActive} accent={r.color_franja ?? '#FF6A3D'} />
                            </td>
                            <td style={S.td}>
                              <CombiChip
                                code={r.codigo ?? '—'}
                                colorPrincipal={r.color_hex ?? '#FFFFFF'}
                                colorFranja={r.color_franja ?? '#000000'}
                              />
                            </td>
                            <td style={S.td}>
                              <div style={{ fontWeight: 600 }}>{r.nombre_ruta}</div>
                              {r.descripcion_visual && (
                                <div style={S.descSmall}>{truncate(r.descripcion_visual, 80)}</div>
                              )}
                            </td>
                            <td style={S.td}>{r.empresaName}</td>
                            <td style={{ ...S.td, textAlign: 'right' }}>
                              S/ {Number(r.tarifa ?? 0).toFixed(2)}
                            </td>
                            <td style={{ ...S.td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                              {r.points.toLocaleString('es-PE')}
                            </td>
                            <td style={S.td}>
                              {r.es_circular ? (
                                <span style={S.tagLoop}>↻ Circular</span>
                              ) : (
                                <span style={S.tagLinear}>↑ Lineal</span>
                              )}
                            </td>
                            <td
                              style={{ ...S.td, textAlign: 'right', whiteSpace: 'nowrap' }}
                              onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={() =>
                                  router.push(
                                    `/admin/edit-route/${r.id_ruta}` as never,
                                  )
                                }
                                style={{ ...S.btnSm, ...S.btnGhost }}>
                                Editar
                              </button>
                              <button
                                type="button"
                                onClick={() => onDelete(r.id_ruta, r.nombre_ruta)}
                                disabled={deletingId === r.id_ruta}
                                style={{
                                  ...S.btnSm,
                                  ...S.btnDanger,
                                  marginLeft: 6,
                                  opacity: deletingId === r.id_ruta ? 0.6 : 1,
                                }}>
                                {deletingId === r.id_ruta ? '…' : 'Eliminar'}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </section>

          <aside style={S.mapCol}>
            <div style={S.mapHeaderRow}>
              <div>
                <div style={S.mapTitle}>Mapa en vivo</div>
                <div style={S.mapSubtitle}>
                  {activeRoutes.length === 0
                    ? 'Toca una fila para verla en el mapa'
                    : `${activeRoutes.length} de ${MAX_ACTIVE_ROUTES} rutas activas`}
                </div>
              </div>
              {activeIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveIds([])}
                  style={{ ...S.btnSm, ...S.btnGhost }}>
                  Limpiar
                </button>
              )}
            </div>

            {activeRoutes.length > 0 && (
              <div style={S.activeChipsRow}>
                {activeRoutes.map((route) => (
                  <button
                    key={route.id}
                    type="button"
                    onClick={() => toggleActive(route.id)}
                    style={{
                      ...S.activeChip,
                      borderColor: route.colorFranja,
                    }}
                    aria-label={`Quitar ${route.code} del mapa`}>
                    <span
                      style={{
                        ...S.activeChipDot,
                        background: route.colorPrincipal,
                        border: `2px solid ${route.colorFranja}`,
                      }}
                    />
                    <span style={S.activeChipLabel}>{route.code}</span>
                    <span style={S.activeChipClose}>×</span>
                  </button>
                ))}
              </div>
            )}

            <div style={S.mapWrapper}>
              {activeRoutes.length === 0 ? (
                <div style={S.mapEmpty}>
                  <div style={S.mapEmptyIcon}>🚐</div>
                  <div style={S.mapEmptyTitle}>Sin rutas activas</div>
                  <div style={S.mapEmptyHint}>
                    Haz click en cualquier fila de la tabla para ver su recorrido
                    y sus combis simuladas en tiempo real. Puedes activar hasta{' '}
                    {MAX_ACTIVE_ROUTES} al mismo tiempo.
                  </div>
                </div>
              ) : (
                <AdminLiveMap activeRoutes={activeRoutes} />
              )}
            </div>
          </aside>
        </div>

        <footer style={S.footer}>
          <span>Datos servidos desde Supabase · PostGIS LineString geometries</span>
        </footer>
      </div>
    </div>
  );
}

// -------- Components --------

function StatCard({
  label,
  value,
  accent,
}: {
  label: string;
  value: number | string;
  accent: string;
}) {
  return (
    <div style={S.statCard}>
      <div style={{ ...S.statAccent, background: accent }} />
      <div style={S.statContent}>
        <div style={S.statValue}>{value}</div>
        <div style={S.statLabel}>{label}</div>
      </div>
    </div>
  );
}

function ActiveDot({ active, accent }: { active: boolean; accent: string }) {
  return (
    <span
      style={{
        display: 'inline-block',
        width: 10,
        height: 10,
        borderRadius: 5,
        background: active ? accent : 'transparent',
        border: `2px solid ${active ? accent : '#CBD2DE'}`,
        boxShadow: active ? `0 0 0 3px ${hexToRgba(accent, 0.18)}` : 'none',
        transition: 'all 0.15s',
      }}
    />
  );
}

function CombiChip({
  code,
  colorPrincipal,
  colorFranja,
}: {
  code: string;
  colorPrincipal: string;
  colorFranja: string;
}) {
  const fg = isLight(colorFranja) ? '#0F1623' : '#FFFFFF';
  return (
    <div
      style={{
        ...S.combiChip,
        background: colorPrincipal,
        border: `1px solid ${isLight(colorPrincipal) ? '#E3E7F0' : 'transparent'}`,
      }}>
      <div style={{ ...S.combiStripe, background: colorFranja }}>
        <span style={{ color: fg, fontSize: 11, fontWeight: 800, letterSpacing: 0.4 }}>
          {code}
        </span>
      </div>
    </div>
  );
}

function isLight(hex: string): boolean {
  const c = hex.replace('#', '');
  if (c.length < 6) return true;
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6;
}

function hexToRgba(hex: string, alpha: number): string {
  const c = hex.replace('#', '');
  if (c.length < 6) return hex;
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

// -------- Styles --------

const S: Record<string, React.CSSProperties> = {
  page: {
    // expo-router on web wraps each screen in a flex container with
    // overflow: hidden. Without an explicit scroll container here the
    // dashboard would just clip. Making the page itself the scroll root
    // also gives `position: sticky` on the map column a proper scrolling
    // ancestor to anchor against.
    height: '100vh',
    overflowY: 'auto',
    background: '#F5F7FB',
    padding: '32px 24px',
    fontFamily:
      '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  },
  container: {
    maxWidth: 1400,
    margin: '0 auto',
    display: 'flex',
    flexDirection: 'column',
    gap: 20,
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 16,
    flexWrap: 'wrap',
  },
  brandLine: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 },
  brandDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    background: '#FF6A3D',
    display: 'inline-block',
  },
  brandName: { fontSize: 14, letterSpacing: 0.4, color: '#0F1623' },
  brandPill: {
    background: '#1F2A44',
    color: '#FFFFFF',
    fontSize: 10,
    padding: '2px 8px',
    borderRadius: 999,
    fontWeight: 700,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  h1: { margin: 0, fontSize: 26, fontWeight: 800, color: '#0F1623' },
  subtitle: { margin: '4px 0 0', color: '#5A6478', fontSize: 13 },
  statsRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
    gap: 12,
  },
  statCard: {
    background: '#FFFFFF',
    borderRadius: 14,
    boxShadow: '0 4px 14px rgba(15, 22, 35, 0.05)',
    display: 'flex',
    overflow: 'hidden',
    minHeight: 80,
  },
  statAccent: { width: 4 },
  statContent: { padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 4 },
  statValue: { fontSize: 24, fontWeight: 800, color: '#0F1623' },
  statLabel: { fontSize: 12, color: '#5A6478', fontWeight: 600 },
  workspace: {
    display: 'grid',
    gridTemplateColumns: 'minmax(0, 1.05fr) minmax(0, 1fr)',
    gap: 16,
    alignItems: 'start',
  },
  tableCol: {
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    minWidth: 0,
  },
  toolbar: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
  },
  searchInput: {
    flex: 1,
    minWidth: 240,
    border: '1px solid #E3E7F0',
    borderRadius: 12,
    padding: '10px 14px',
    fontSize: 14,
    outline: 'none',
    background: '#FFFFFF',
  },
  toolbarMeta: { fontSize: 12, color: '#5A6478', fontWeight: 600 },
  alertError: {
    padding: '12px 16px',
    borderRadius: 12,
    background: 'rgba(231, 76, 94, 0.1)',
    color: '#B0273E',
    fontSize: 14,
    fontWeight: 600,
  },
  card: {
    background: '#FFFFFF',
    borderRadius: 16,
    boxShadow: '0 6px 20px rgba(15, 22, 35, 0.06)',
    overflow: 'hidden',
  },
  emptyState: { padding: 60, textAlign: 'center', color: '#94A0B5', fontSize: 14 },
  tableWrap: { overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 14 },
  headerRow: { background: '#FAFBFD' },
  th: {
    textAlign: 'left',
    padding: '14px 16px',
    fontSize: 12,
    fontWeight: 700,
    color: '#5A6478',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    cursor: 'pointer',
    userSelect: 'none' as React.CSSProperties['userSelect'],
    borderBottom: '1px solid #E3E7F0',
  },
  row: { borderBottom: '1px solid #F4F6FB', transition: 'background 0.12s' },
  rowActive: { background: 'rgba(255, 106, 61, 0.06)' },
  td: { padding: '14px 16px', color: '#0F1623', verticalAlign: 'middle' },
  descSmall: { fontSize: 12, color: '#94A0B5', marginTop: 2 },
  combiChip: {
    width: 64,
    height: 36,
    borderRadius: 10,
    position: 'relative',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 2px 6px rgba(15, 22, 35, 0.1)',
  },
  combiStripe: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 12,
    top: '50%',
    transform: 'translateY(-50%)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tagLoop: {
    background: 'rgba(43, 196, 180, 0.13)',
    color: '#0F8A7F',
    padding: '4px 10px',
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 700,
  },
  tagLinear: {
    background: '#F4F6FB',
    color: '#5A6478',
    padding: '4px 10px',
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 700,
  },
  btn: {
    border: 'none',
    padding: '10px 16px',
    borderRadius: 10,
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
    transition: 'opacity 0.15s',
  },
  btnSm: {
    border: 'none',
    padding: '6px 12px',
    borderRadius: 8,
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
    transition: 'opacity 0.15s',
  },
  btnPrimary: { background: '#FF6A3D', color: '#FFFFFF' },
  btnGhost: { background: '#F4F6FB', color: '#0F1623' },
  btnDanger: { background: 'rgba(231, 76, 94, 0.13)', color: '#B0273E' },
  mapCol: {
    position: 'sticky',
    top: 16,
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    minWidth: 0,
  },
  mapHeaderRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: 12,
  },
  mapTitle: { fontSize: 16, fontWeight: 800, color: '#0F1623' },
  mapSubtitle: { fontSize: 12, color: '#5A6478', marginTop: 2 },
  activeChipsRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
  },
  activeChip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '4px 8px 4px 4px',
    borderRadius: 999,
    border: '2px solid',
    background: '#FFFFFF',
    cursor: 'pointer',
    fontSize: 12,
    fontWeight: 700,
    color: '#0F1623',
    boxShadow: '0 2px 6px rgba(15, 22, 35, 0.05)',
  },
  activeChipDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    display: 'inline-block',
  },
  activeChipLabel: { letterSpacing: 0.3 },
  activeChipClose: {
    marginLeft: 2,
    fontSize: 14,
    lineHeight: 1,
    color: '#94A0B5',
    fontWeight: 700,
  },
  mapWrapper: {
    position: 'relative',
    height: 'calc(100vh - 220px)',
    minHeight: 480,
    borderRadius: 16,
    overflow: 'hidden',
    background: '#FFFFFF',
    boxShadow: '0 6px 20px rgba(15, 22, 35, 0.08)',
  },
  mapEmpty: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    textAlign: 'center',
    background:
      'linear-gradient(180deg, #F8FAFC 0%, #EEF2F8 100%)',
  },
  mapEmptyIcon: { fontSize: 40, marginBottom: 12 },
  mapEmptyTitle: { fontSize: 16, fontWeight: 800, color: '#0F1623', marginBottom: 6 },
  mapEmptyHint: {
    fontSize: 13,
    color: '#5A6478',
    maxWidth: 320,
    lineHeight: 1.5,
  },
  footer: {
    textAlign: 'center',
    padding: '12px 0',
    color: '#94A0B5',
    fontSize: 12,
  },
};
