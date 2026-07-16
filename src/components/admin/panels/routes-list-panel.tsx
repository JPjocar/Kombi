import React, { useEffect, useMemo, useState } from 'react';

import { AdminButton, AdminTokens } from '@/components/admin/admin-shell';
import type { CombiRoute } from '@/data/types';

/**
 * Panel: lista de rutas registradas.
 *
 * UX:
 *  - Card-list en lugar de tabla → sin scroll horizontal, jerarquía clara.
 *  - Meta line consolida empresa / tarifa / tipo en una sola línea muted.
 *  - Sort control con dropdown + toggle asc/desc (Nielsen #6 recognition).
 *  - Newest-first por defecto (nueva ruta creada aparece arriba).
 *  - Toggle en la card entera para activar/desactivar en el mapa.
 */

export type RouteRowVM = {
  id_ruta: number;
  codigo: string | null;
  nombre_ruta: string;
  empresaName: string;
  tarifa: number;
  esCircular: boolean;
  colorPrincipal: string;
  colorFranja: string;
  combisTotal: number;
  combisOperativas: number;
  combiRoute: CombiRoute;
};

type SortKey = 'recent' | 'codigo' | 'nombre' | 'combis' | 'empresa';
const SORT_LABELS: Record<SortKey, string> = {
  recent: 'Más recientes',
  codigo: 'Código',
  nombre: 'Nombre',
  combis: 'Combis operativas',
  empresa: 'Empresa',
};

export type RoutesListPanelProps = {
  routes: RouteRowVM[];
  activeIds: string[];
  loading: boolean;
  deletingId: number | null;
  onToggleActive: (routeId: string) => void;
  onOpenNew: () => void;
  onOpenEdit: (id: number) => void;
  onOpenCombis: (id: number) => void;
  onDelete: (id: number, label: string) => void;
  onReload: () => void;
};

export function RoutesListPanel({
  routes,
  activeIds,
  loading,
  deletingId,
  onToggleActive,
  onOpenNew,
  onOpenEdit,
  onOpenCombis,
  onDelete,
  onReload,
}: RoutesListPanelProps) {
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('recent');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  // Filtros adicionales: empresa ('' = todas) y tipo.
  const [empresaFilter, setEmpresaFilter] = useState<string>('');
  const [tipoFilter, setTipoFilter] = useState<'all' | 'circular' | 'linear'>('all');

  // Empresas únicas para el dropdown, ordenadas alfabéticamente.
  const empresas = useMemo(() => {
    const set = new Set<string>();
    routes.forEach((r) => {
      if (r.empresaName && r.empresaName !== '—') set.add(r.empresaName);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'es'));
  }, [routes]);

  // Reset del filtro de empresa si esa empresa desaparece (al eliminar la
  // última ruta suya). Evita filtro "colgado" que oculta todo.
  useEffect(() => {
    if (empresaFilter && !empresas.includes(empresaFilter)) {
      setEmpresaFilter('');
    }
  }, [empresas, empresaFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return routes.filter((r) => {
      if (q) {
        const match =
          (r.codigo ?? '').toLowerCase().includes(q) ||
          r.nombre_ruta.toLowerCase().includes(q) ||
          r.empresaName.toLowerCase().includes(q);
        if (!match) return false;
      }
      if (empresaFilter && r.empresaName !== empresaFilter) return false;
      if (tipoFilter === 'circular' && !r.esCircular) return false;
      if (tipoFilter === 'linear' && r.esCircular) return false;
      return true;
    });
  }, [routes, search, empresaFilter, tipoFilter]);

  const filtersActive = empresaFilter !== '' || tipoFilter !== 'all' || search !== '';
  const clearFilters = () => {
    setSearch('');
    setEmpresaFilter('');
    setTipoFilter('all');
  };

  const sorted = useMemo(() => {
    const arr = [...filtered];
    arr.sort((a, b) => {
      let av: string | number = '';
      let bv: string | number = '';
      switch (sortKey) {
        case 'recent': av = a.id_ruta; bv = b.id_ruta; break;
        case 'codigo': av = a.codigo ?? ''; bv = b.codigo ?? ''; break;
        case 'nombre': av = a.nombre_ruta; bv = b.nombre_ruta; break;
        case 'combis': av = a.combisOperativas; bv = b.combisOperativas; break;
        case 'empresa': av = a.empresaName; bv = b.empresaName; break;
      }
      if (av < bv) return sortDir === 'asc' ? -1 : 1;
      if (av > bv) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
    return arr;
  }, [filtered, sortKey, sortDir]);

  return (
    <div style={S.wrap}>
      <div style={S.headerRow}>
        <div>
          <h1 style={S.title}>Rutas registradas</h1>
          <p style={S.subtitle}>
            Gestiona el catálogo y su flota de combis.
          </p>
        </div>
        <div style={S.headerActions}>
          <AdminButton.Ghost onClick={onReload} disabled={loading}>
            {loading ? 'Cargando…' : '↻ Recargar'}
          </AdminButton.Ghost>
          <AdminButton.Primary onClick={onOpenNew}>+ Nueva ruta</AdminButton.Primary>
        </div>
      </div>

      <div style={S.toolbar}>
        <div style={S.searchWrap}>
          <span style={S.searchIcon} aria-hidden>🔍</span>
          <input
            type="text"
            placeholder="Buscar por código, nombre o empresa…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={S.searchInput}
            aria-label="Buscar rutas"
          />
        </div>
        <div style={S.sortControl}>
          <label style={S.sortLabel} htmlFor="sort-key">Ordenar</label>
          <select
            id="sort-key"
            value={sortKey}
            onChange={(e) => {
              setSortKey(e.target.value as SortKey);
              setSortDir(e.target.value === 'recent' ? 'desc' : 'asc');
            }}
            style={S.sortSelect}>
            {(Object.keys(SORT_LABELS) as SortKey[]).map((k) => (
              <option key={k} value={k}>{SORT_LABELS[k]}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
            style={S.sortDirBtn}
            aria-label={sortDir === 'asc' ? 'Ascendente' : 'Descendente'}
            title={sortDir === 'asc' ? 'Ascendente' : 'Descendente'}>
            {sortDir === 'asc' ? '↑' : '↓'}
          </button>
        </div>
        <span style={S.toolbarMeta}>
          {sorted.length} <span style={{ color: AdminTokens.inkFaint }}>de {routes.length}</span>
        </span>
      </div>

      {/* Filtros: empresa (dropdown) + tipo (segmented) + clear */}
      <div style={S.filtersRow}>
        <label style={S.filterLabel} htmlFor="empresa-filter">Empresa</label>
        <select
          id="empresa-filter"
          value={empresaFilter}
          onChange={(e) => setEmpresaFilter(e.target.value)}
          style={S.filterSelect}>
          <option value="">Todas ({empresas.length})</option>
          {empresas.map((e) => (
            <option key={e} value={e}>{e}</option>
          ))}
        </select>

        <span style={S.filterLabel}>Tipo</span>
        <div style={S.segmented} role="tablist" aria-label="Filtrar por tipo">
          {(['all', 'circular', 'linear'] as const).map((v) => {
            const active = tipoFilter === v;
            const label = v === 'all' ? 'Todas' : v === 'circular' ? '↻ Circular' : '↑ Lineal';
            const help =
              v === 'circular'
                ? 'Rutas unidireccionales: la combi va del inicio al final y regresa sin pasajeros.'
                : v === 'linear'
                  ? 'Rutas bidireccionales: la combi hace ida y vuelta por las mismas calles.'
                  : undefined;
            return (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={active}
                title={help}
                onClick={() => setTipoFilter(v)}
                style={{
                  ...S.segmentedBtn,
                  ...(active ? S.segmentedBtnActive : null),
                  cursor: help ? 'help' : 'pointer',
                }}>
                {label}
              </button>
            );
          })}
        </div>

        {filtersActive && (
          <button type="button" onClick={clearFilters} style={S.clearBtn}>
            Limpiar filtros
          </button>
        )}
      </div>

      {loading && routes.length === 0 ? (
        <div style={S.emptyState}>Cargando rutas…</div>
      ) : sorted.length === 0 ? (
        <div style={S.emptyState}>
          {search
            ? 'Ninguna ruta coincide con la búsqueda.'
            : 'Aún no hay rutas registradas.'}
          {!search && (
            <div style={{ marginTop: 12 }}>
              <AdminButton.Primary onClick={onOpenNew}>
                + Crear la primera ruta
              </AdminButton.Primary>
            </div>
          )}
        </div>
      ) : (
        <ul style={S.list} role="list">
          {sorted.map((r) => (
            <RouteCard
              key={r.id_ruta}
              row={r}
              active={activeIds.includes(r.combiRoute.id)}
              deleting={deletingId === r.id_ruta}
              onToggleActive={() => onToggleActive(r.combiRoute.id)}
              onOpenEdit={() => onOpenEdit(r.id_ruta)}
              onOpenCombis={() => onOpenCombis(r.id_ruta)}
              onDelete={() => onDelete(r.id_ruta, r.nombre_ruta)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function RouteCard({
  row,
  active,
  deleting,
  onToggleActive,
  onOpenEdit,
  onOpenCombis,
  onDelete,
}: {
  row: RouteRowVM;
  active: boolean;
  deleting: boolean;
  onToggleActive: () => void;
  onOpenEdit: () => void;
  onOpenCombis: () => void;
  onDelete: () => void;
}) {
  const [hover, setHover] = React.useState(false);
  return (
    <li
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        ...S.card,
        borderColor: active
          ? 'rgba(255, 106, 61, 0.35)'
          : hover
            ? AdminTokens.borderStrong
            : AdminTokens.border,
        background: active ? '#FFFBF7' : AdminTokens.surface,
        boxShadow: active
          ? '0 4px 12px rgba(255, 106, 61, 0.10), 0 12px 32px rgba(255, 106, 61, 0.06)'
          : hover
            ? AdminTokens.cardShadowHover
            : AdminTokens.cardShadow,
        transform: hover && !active ? 'translateY(-1px)' : 'translateY(0)',
      }}>
      <button
        type="button"
        onClick={onToggleActive}
        aria-pressed={active}
        aria-label={active ? 'Quitar del mapa' : 'Ver en el mapa'}
        title={active ? 'Quitar del mapa' : 'Ver en el mapa'}
        style={S.cardMain}>
        <ActiveDot active={active} accent={row.colorFranja} />
        <CombiChip
          code={row.codigo ?? '—'}
          colorPrincipal={row.colorPrincipal}
          colorFranja={row.colorFranja}
        />
        <div style={S.cardText}>
          <div style={S.routeName}>{row.nombre_ruta}</div>
          <div style={S.routeSub}>{row.empresaName}</div>
          <div style={S.metaChipsRow}>
            <span style={{ ...S.metaChip, ...S.metaChipNeutral }}>
              S/ {row.tarifa.toFixed(2)}
            </span>
            <span
              title={
                row.esCircular
                  ? 'Ruta circular / unidireccional: la combi va del inicio al final por un camino y no recoge pasajeros en el retorno.'
                  : 'Ruta lineal / bidireccional: la combi hace ida y vuelta por las mismas calles, recogiendo en ambos sentidos.'
              }
              style={{
                ...S.metaChip,
                ...(row.esCircular ? S.metaChipCircular : S.metaChipLinear),
                cursor: 'help',
              }}>
              {row.esCircular ? '↻ Circular' : '↑ Lineal'}
            </span>
            <CombisBadge operativas={row.combisOperativas} total={row.combisTotal} />
          </div>
        </div>
      </button>

      <div style={S.actions}>
        <button type="button" onClick={onOpenCombis} style={S.actionBtnPrimary}>
          Combis
        </button>
        <button type="button" onClick={onOpenEdit} style={S.actionBtn}>
          Editar
        </button>
        <button
          type="button"
          onClick={onDelete}
          disabled={deleting}
          style={{
            ...S.actionBtnDanger,
            opacity: deleting ? 0.6 : 1,
          }}
          aria-label={`Eliminar ${row.codigo ?? row.nombre_ruta}`}>
          {deleting ? '…' : 'Eliminar'}
        </button>
      </div>
    </li>
  );
}

function CombisBadge({ operativas, total }: { operativas: number; total: number }) {
  if (total === 0) {
    return (
      <span style={{ ...S.combisBadge, ...S.combisBadgeEmpty }} title="Sin combis registradas">
        0 combis
      </span>
    );
  }
  const style = operativas > 0 ? S.combisBadgeOn : S.combisBadgeOff;
  return (
    <span style={{ ...S.combisBadge, ...style }} title={`${operativas} operativas de ${total}`}>
      <span style={S.combisBadgeStrong}>{operativas}</span>
      <span style={S.combisBadgeSub}>/ {total}</span>
    </span>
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
        borderWidth: 2,
        borderStyle: 'solid',
        borderColor: active ? accent : '#D5CFC1',
        boxShadow: active ? `0 0 0 3px ${hexToRgba(accent, 0.22)}` : 'none',
        transition: 'all 0.15s',
        flexShrink: 0,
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
        borderWidth: 1,
        borderStyle: 'solid',
        borderColor: isLight(colorPrincipal) ? '#E3E7F0' : 'transparent',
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

const S: Record<string, React.CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 20 },
  headerRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    flexWrap: 'wrap',
  },
  title: { margin: 0, fontSize: 26, fontWeight: 800, color: AdminTokens.ink, letterSpacing: -0.4 },
  subtitle: { margin: '6px 0 0', color: AdminTokens.inkSoft, fontSize: 14 },
  headerActions: { display: 'flex', gap: 8, flexShrink: 0 },
  toolbar: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  searchWrap: {
    flex: 1,
    minWidth: 200,
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
  },
  searchIcon: {
    position: 'absolute',
    left: 12,
    fontSize: 13,
    pointerEvents: 'none',
    opacity: 0.5,
  },
  searchInput: {
    flex: 1,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: AdminTokens.borderStrong,
    borderRadius: 12,
    padding: '11px 14px 11px 36px',
    fontSize: 14,
    outline: 'none',
    background: AdminTokens.surface,
    color: AdminTokens.ink,
    fontFamily: 'inherit',
    boxShadow: '0 1px 2px rgba(10,15,36,0.03)',
    transition: 'border-color 0.15s, box-shadow 0.15s',
  },
  sortControl: {
    display: 'flex',
    alignItems: 'center',
    gap: 4,
    background: AdminTokens.surface,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: AdminTokens.border,
    borderRadius: 12,
    padding: '3px 4px 3px 12px',
  },
  sortLabel: { fontSize: 12, color: AdminTokens.inkSoft, fontWeight: 600 },
  sortSelect: {
    borderStyle: 'solid',
    borderWidth: 0,
    borderColor: 'transparent',
    background: 'transparent',
    padding: '7px 8px',
    fontSize: 13,
    fontWeight: 700,
    color: AdminTokens.ink,
    cursor: 'pointer',
    outline: 'none',
    fontFamily: 'inherit',
  },
  sortDirBtn: {
    borderStyle: 'solid',
    borderWidth: 0,
    borderColor: 'transparent',
    background: AdminTokens.surfaceMuted,
    padding: '5px 10px',
    borderRadius: 8,
    fontSize: 14,
    fontWeight: 800,
    cursor: 'pointer',
    color: AdminTokens.ink,
    lineHeight: 1,
  },
  toolbarMeta: {
    fontSize: 13,
    color: AdminTokens.ink,
    fontWeight: 700,
    marginLeft: 4,
  },
  filtersRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
    marginTop: -2,
  },
  filterLabel: {
    fontSize: 12,
    color: AdminTokens.inkSoft,
    fontWeight: 600,
    letterSpacing: 0.2,
  },
  filterSelect: {
    appearance: 'none',
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: AdminTokens.borderStrong,
    borderRadius: 10,
    padding: '7px 28px 7px 12px',
    fontSize: 13,
    fontWeight: 600,
    color: AdminTokens.ink,
    outline: 'none',
    background: `${AdminTokens.surface} url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath d='M1 1l4 4 4-4' stroke='%234A5170' stroke-width='1.5' fill='none' stroke-linecap='round'/%3E%3C/svg%3E") no-repeat right 10px center`,
    cursor: 'pointer',
    fontFamily: 'inherit',
  },
  segmented: {
    display: 'inline-flex',
    background: AdminTokens.surface,
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: AdminTokens.borderStrong,
    borderRadius: 999,
    padding: 3,
    gap: 2,
  },
  segmentedBtn: {
    borderStyle: 'solid',
    borderWidth: 0,
    borderColor: 'transparent',
    background: 'transparent',
    padding: '5px 12px',
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 600,
    color: AdminTokens.inkSoft,
    cursor: 'pointer',
    fontFamily: 'inherit',
    transition: 'background 0.15s, color 0.15s',
  },
  segmentedBtnActive: {
    background: AdminTokens.ink,
    color: '#FFFFFF',
  },
  clearBtn: {
    borderStyle: 'solid',
    borderWidth: 0,
    borderColor: 'transparent',
    background: 'transparent',
    color: AdminTokens.primary,
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
    padding: '4px 6px',
    fontFamily: 'inherit',
  },
  emptyState: {
    padding: 60,
    textAlign: 'center',
    color: AdminTokens.inkFaint,
    fontSize: 14,
    background: AdminTokens.surface,
    borderRadius: 16,
    boxShadow: AdminTokens.cardShadow,
  },
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 12 },
  card: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 16,
    borderRadius: 16,
    padding: '18px 20px',
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: AdminTokens.border,
    background: AdminTokens.surface,
    transition: 'all 0.22s cubic-bezier(0.4, 0, 0.2, 1)',
    flexWrap: 'wrap',
  },
  cardMain: {
    display: 'flex',
    alignItems: 'center',
    gap: 16,
    flex: '1 1 320px',
    minWidth: 0,
    background: 'transparent',
    borderStyle: 'solid',
    borderWidth: 0,
    borderColor: 'transparent',
    padding: 0,
    cursor: 'pointer',
    textAlign: 'left' as React.CSSProperties['textAlign'],
    color: 'inherit',
    fontFamily: 'inherit',
  },
  cardText: { flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 },
  routeName: {
    fontSize: 16,
    fontWeight: 600,
    color: AdminTokens.ink,
    letterSpacing: -0.2,
    lineHeight: 1.3,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  routeSub: {
    fontSize: 12,
    color: AdminTokens.inkSoft,
    fontWeight: 500,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  metaChipsRow: { display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 },
  metaChip: {
    display: 'inline-flex',
    alignItems: 'center',
    padding: '3px 9px',
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: 0.1,
    lineHeight: 1.6,
  },
  metaChipNeutral: {
    background: AdminTokens.surfaceMuted,
    color: AdminTokens.inkSoft,
  },
  metaChipCircular: {
    background: AdminTokens.successSoft,
    color: '#0A6D48',
  },
  metaChipLinear: {
    background: AdminTokens.infoSoft,
    color: '#1B4FB5',
  },
  actions: { display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' },
  actionBtnPrimary: {
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: 'transparent',
    padding: '9px 14px',
    borderRadius: 10,
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    background: 'linear-gradient(180deg, #FF784D 0%, #FF5A24 100%)',
    color: '#FFFFFF',
    fontFamily: 'inherit',
    letterSpacing: 0.1,
    boxShadow: '0 3px 10px rgba(255, 106, 61, 0.25), inset 0 1px 0 rgba(255,255,255,0.2)',
    transition: 'all 0.15s',
  },
  actionBtn: {
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: AdminTokens.borderStrong,
    padding: '8px 14px',
    borderRadius: 10,
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    background: AdminTokens.surface,
    color: AdminTokens.ink,
    fontFamily: 'inherit',
    letterSpacing: 0.1,
    transition: 'all 0.15s',
  },
  actionBtnDanger: {
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: 'transparent',
    padding: '9px 14px',
    borderRadius: 10,
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    background: AdminTokens.dangerSoft,
    color: '#8F2028',
    fontFamily: 'inherit',
    letterSpacing: 0.1,
    transition: 'all 0.15s',
  },
  combiChip: {
    width: 64,
    height: 40,
    borderRadius: 11,
    position: 'relative',
    overflow: 'hidden',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 3px 8px rgba(10, 15, 36, 0.12)',
    flexShrink: 0,
  },
  combiStripe: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 14,
    top: '50%',
    transform: 'translateY(-50%)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  combisBadge: {
    display: 'inline-flex',
    alignItems: 'baseline',
    gap: 3,
    padding: '3px 10px',
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 700,
    fontVariantNumeric: 'tabular-nums',
    letterSpacing: 0.1,
  },
  combisBadgeOn: { background: AdminTokens.successSoft, color: '#0A6D48' },
  combisBadgeOff: { background: AdminTokens.warningSoft, color: '#7A5400' },
  combisBadgeEmpty: { background: AdminTokens.surfaceMuted, color: AdminTokens.inkFaint },
  combisBadgeStrong: { fontSize: 12, fontWeight: 800 },
  combisBadgeSub: { fontSize: 10, opacity: 0.7 },
};
