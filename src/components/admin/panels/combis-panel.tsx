import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { AdminAlert, AdminButton, AdminTokens, ConfirmDialog } from '@/components/admin/admin-shell';
import {
  createCombi,
  deleteCombi,
  loadCombisByRoute,
  setCombiOperativa,
} from '@/data/combis-repository';
import type { Combi, CombiRoute } from '@/data/types';

/**
 * Panel: gestión de combis por ruta.
 *
 * UX:
 *  - Contador siempre visible ("N operativas de M") — Nielsen #1.
 *  - Add form arriba con placa; Enter para crear — Nielsen #7.
 *  - Toggle inline (no navegar), con estado visual claro — Nielsen #6.
 *  - Confirmación al eliminar; alerts humanizadas — Nielsen #9.
 *
 * Se avisa al orquestador por `onCombisChanged` cada vez que hay cambios
 * relevantes, para que el mapa refetchee las combis de esta ruta.
 */

export type CombisPanelProps = {
  route: CombiRoute;
  onBack: () => void;
  onCombisChanged: () => void;
};

export function CombisPanel({ route, onBack, onCombisChanged }: CombisPanelProps) {
  const [combis, setCombis] = useState<Combi[]>([]);
  const [loading, setLoading] = useState(true);

  const [placa, setPlaca] = useState('');
  const [placaTouched, setPlacaTouched] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [busyIds, setBusyIds] = useState<Set<number>>(new Set());
  const [combiToDelete, setCombiToDelete] = useState<Combi | null>(null);

  // Validación live de la placa.
  const placaError = useMemo(() => {
    const trimmed = placa.trim().toUpperCase();
    if (!trimmed) return 'Ingresa la placa de la combi.';
    if (!/^[A-Z0-9-]{3,15}$/.test(trimmed))
      return 'Solo letras, números y guiones (3 a 15 caracteres).';
    if (combis.some((c) => c.placa.toUpperCase() === trimmed))
      return 'Ya existe una combi con esa placa en esta ruta.';
    return null;
  }, [placa, combis]);
  const placaVisibleError = placaTouched ? placaError : null;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const cs = await loadCombisByRoute(route.id);
      setCombis(cs);
    } finally {
      setLoading(false);
    }
  }, [route.id]);

  useEffect(() => {
    load();
  }, [load]);

  const totals = useMemo(() => {
    const operativas = combis.filter((c) => c.operativa).length;
    return { operativas, total: combis.length };
  }, [combis]);

  const onCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    // Al submit, marca touched (así el error inline aparece si no había
    // sido blureado antes) y aborta si sigue habiendo error.
    setPlacaTouched(true);
    if (placaError) return;
    const trimmed = placa.trim().toUpperCase();
    setCreating(true);
    try {
      const created = await createCombi(route.id, trimmed);
      setCombis((prev) => [...prev, created]);
      setPlaca('');
      setPlacaTouched(false);
      setFlash(`Combi ${created.placa} agregada como operativa.`);
      onCombisChanged();
    } catch (err) {
      setFormError(humanize(err));
    } finally {
      setCreating(false);
    }
  };

  const onToggle = async (combi: Combi) => {
    setBusyIds((prev) => new Set(prev).add(combi.id));
    try {
      await setCombiOperativa(combi.id, !combi.operativa);
      setCombis((prev) =>
        prev.map((c) => (c.id === combi.id ? { ...c, operativa: !combi.operativa } : c)),
      );
      setFlash(
        !combi.operativa
          ? `Combi ${combi.placa} marcada como operativa.`
          : `Combi ${combi.placa} marcada como fuera de servicio.`,
      );
      onCombisChanged();
    } catch (err) {
      setFormError(humanize(err));
    } finally {
      setBusyIds((prev) => {
        const n = new Set(prev);
        n.delete(combi.id);
        return n;
      });
    }
  };

  const requestDelete = (combi: Combi) => setCombiToDelete(combi);

  const confirmDelete = async () => {
    if (!combiToDelete) return;
    const combi = combiToDelete;
    setBusyIds((prev) => new Set(prev).add(combi.id));
    try {
      await deleteCombi(combi.id);
      setCombis((prev) => prev.filter((c) => c.id !== combi.id));
      setFlash(`Combi ${combi.placa} eliminada.`);
      onCombisChanged();
      setCombiToDelete(null);
    } catch (err) {
      setFormError(humanize(err));
    } finally {
      setBusyIds((prev) => {
        const n = new Set(prev);
        n.delete(combi.id);
        return n;
      });
    }
  };

  return (
    <div style={S.wrap}>
      <div style={S.headerRow}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <button
            type="button"
            onClick={onBack}
            style={S.backBtn}
            aria-label="Volver a la lista de rutas">
            ← Volver a rutas
          </button>
          <div style={S.titleRow}>
            <CombiChipLarge
              code={route.code}
              colorPrincipal={route.colorPrincipal}
              colorFranja={route.colorFranja}
            />
            <div style={{ minWidth: 0 }}>
              <h1 style={S.title}>Flota de combis</h1>
              <p style={S.subtitle}>
                {route.name} · <span style={{ color: AdminTokens.inkSoft }}>{route.operator}</span>
              </p>
            </div>
          </div>
        </div>
        <div style={S.counter}>
          <span style={S.counterStrong}>{totals.operativas}</span>
          <span style={S.counterMuted}>/ {totals.total}</span>
          <span style={S.counterLabel}>operativas</span>
        </div>
      </div>

      {flash && (
        <AdminAlert kind="success" onDismiss={() => setFlash(null)}>
          {flash}
        </AdminAlert>
      )}

      <section style={S.card} aria-label="Agregar combi">
        <div style={S.cardTitle}>Agregar combi</div>
        <div style={S.cardHint}>
          Cada combi se identifica por su placa. Arranca <strong>operativa</strong>{' '}
          y aparece de inmediato en el mapa.
        </div>
        <form onSubmit={onCreate} style={S.addForm} noValidate>
          <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <input
              type="text"
              value={placa}
              onChange={(e) => {
                setPlaca(e.target.value);
                if (formError) setFormError(null);
              }}
              onBlur={() => setPlacaTouched(true)}
              placeholder="Ej. V1J-123"
              aria-label="Placa"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={15}
              disabled={creating}
              aria-invalid={!!placaVisibleError}
              style={{
                ...S.plateInput,
                borderColor: placaVisibleError ? '#DC3B47' : AdminTokens.border,
                boxShadow: placaVisibleError
                  ? '0 0 0 3px rgba(220, 59, 71, 0.12)'
                  : 'none',
              }}
            />
            {placaVisibleError && (
              <div role="alert" style={S.fieldError}>
                {placaVisibleError}
              </div>
            )}
          </div>
          <AdminButton.Primary
            type="submit"
            disabled={creating}
            style={{ opacity: creating ? 0.6 : 1 }}>
            {creating ? 'Agregando…' : '+ Agregar combi'}
          </AdminButton.Primary>
        </form>
        {formError && <div style={S.formError}>{formError}</div>}
      </section>

      <section style={S.card}>
        <div style={S.cardTitle}>Flota registrada</div>
        {loading ? (
          <div style={S.emptyState}>Cargando combis…</div>
        ) : combis.length === 0 ? (
          <div style={S.emptyState}>
            <div style={{ fontSize: 32, marginBottom: 8 }}>🚐</div>
            <div style={{ fontWeight: 700, marginBottom: 4, color: AdminTokens.ink }}>
              Aún no hay combis en esta ruta
            </div>
            <div style={{ color: AdminTokens.inkSoft, fontSize: 13 }}>
              Agrega la primera arriba. Al hacerlo aparecerá inmediatamente en el mapa.
            </div>
          </div>
        ) : (
          <ul style={S.list} role="list">
            {combis.map((c) => {
              const busy = busyIds.has(c.id);
              return (
                <li key={c.id} style={S.item}>
                  <div style={S.itemLeft}>
                    <div style={S.plateBadge}>{c.placa}</div>
                    <StatusChip operativa={c.operativa} />
                  </div>
                  <div style={S.itemActions}>
                    <button
                      type="button"
                      onClick={() => onToggle(c)}
                      disabled={busy}
                      aria-pressed={c.operativa}
                      style={{
                        ...S.toggleBtn,
                        background: c.operativa ? AdminTokens.surfaceMuted : AdminTokens.successSoft,
                        color: c.operativa ? AdminTokens.inkSoft : '#0A6D48',
                        opacity: busy ? 0.6 : 1,
                      }}>
                      {busy
                        ? '…'
                        : c.operativa
                          ? 'Marcar fuera de servicio'
                          : 'Marcar operativa'}
                    </button>
                    <AdminButton.Danger
                      onClick={() => requestDelete(c)}
                      disabled={busy}
                      style={{ opacity: busy ? 0.6 : 1, padding: '8px 12px', fontSize: 12 }}>
                      Eliminar
                    </AdminButton.Danger>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={!!combiToDelete}
        title="Eliminar combi permanentemente"
        description={
          combiToDelete && (
            <>
              Vas a eliminar la combi con placa <strong>{combiToDelete.placa}</strong> de
              la ruta <strong>{route.code}</strong>.
              <br />
              <br />
              Esta acción no se puede deshacer. Si solo quieres dejar de rastrearla
              temporalmente, mejor márcala como <strong>fuera de servicio</strong>.
            </>
          )
        }
        confirmLabel="Eliminar combi"
        cancelLabel="Cancelar"
        kind="danger"
        busy={combiToDelete ? busyIds.has(combiToDelete.id) : false}
        onConfirm={confirmDelete}
        onCancel={() => setCombiToDelete(null)}
      />
    </div>
  );
}

function StatusChip({ operativa }: { operativa: boolean }) {
  return (
    <span
      style={{
        ...S.chip,
        background: operativa ? AdminTokens.successSoft : AdminTokens.surfaceMuted,
        color: operativa ? '#0A6D48' : AdminTokens.inkSoft,
      }}>
      <span
        style={{
          ...S.chipDot,
          background: operativa ? '#12A671' : '#B8B0A0',
        }}
      />
      {operativa ? 'Operativa' : 'Fuera de servicio'}
    </span>
  );
}

function CombiChipLarge({
  code,
  colorPrincipal,
  colorFranja,
}: {
  code: string;
  colorPrincipal: string;
  colorFranja: string;
}) {
  const c = colorFranja.replace('#', '');
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  const fg = (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#0F1623' : '#FFFFFF';
  const cP = colorPrincipal.replace('#', '');
  const rP = parseInt(cP.substring(0, 2), 16);
  const gP = parseInt(cP.substring(2, 4), 16);
  const bP = parseInt(cP.substring(4, 6), 16);
  const bright = (0.299 * rP + 0.587 * gP + 0.114 * bP) / 255 > 0.85;
  return (
    <div
      style={{
        width: 74,
        height: 44,
        borderRadius: 12,
        position: 'relative',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: colorPrincipal,
        borderStyle: 'solid',
        borderWidth: 1,
        borderColor: bright ? '#E3E7F0' : 'transparent',
        boxShadow: '0 4px 12px rgba(15, 22, 35, 0.15)',
        flexShrink: 0,
      }}>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: '50%',
          transform: 'translateY(-50%)',
          height: 16,
          background: colorFranja,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
        <span style={{ color: fg, fontSize: 13, fontWeight: 900, letterSpacing: 0.4 }}>
          {code}
        </span>
      </div>
    </div>
  );
}

function humanize(err: unknown): string {
  const msg = (err as { message?: string })?.message ?? String(err);
  if (/duplicate key|already exists|combis_placa_key/i.test(msg)) {
    return 'Esa placa ya está registrada en otra ruta o en esta misma.';
  }
  if (/row-level security|policy/i.test(msg)) {
    return 'Tu sesión ya no es válida. Vuelve a iniciar sesión.';
  }
  return msg;
}

const S: Record<string, React.CSSProperties> = {
  wrap: { display: 'flex', flexDirection: 'column', gap: 16 },
  headerRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 16,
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
    marginBottom: 12,
    cursor: 'pointer',
    fontFamily: 'inherit',
  },
  titleRow: { display: 'flex', gap: 14, alignItems: 'center', minWidth: 0 },
  title: { margin: 0, fontSize: 22, fontWeight: 800, color: AdminTokens.ink, letterSpacing: -0.3 },
  subtitle: {
    margin: '4px 0 0',
    color: AdminTokens.ink,
    fontSize: 13,
    fontWeight: 600,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  counter: {
    display: 'flex',
    alignItems: 'baseline',
    gap: 4,
    background: AdminTokens.surface,
    borderRadius: 14,
    padding: '10px 18px',
    boxShadow: AdminTokens.cardShadow,
  },
  counterStrong: {
    fontSize: 26,
    fontWeight: 900,
    color: AdminTokens.primary,
    letterSpacing: -0.5,
  },
  counterMuted: { fontSize: 18, fontWeight: 700, color: AdminTokens.inkFaint },
  counterLabel: { fontSize: 11, fontWeight: 700, color: AdminTokens.inkSoft, marginLeft: 4, letterSpacing: 0.4, textTransform: 'uppercase' },
  card: {
    background: AdminTokens.surface,
    borderRadius: 18,
    padding: 20,
    boxShadow: AdminTokens.cardShadow,
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },
  cardTitle: { fontSize: 15, fontWeight: 800, color: AdminTokens.ink },
  cardHint: { fontSize: 13, color: AdminTokens.inkSoft, lineHeight: 1.5 },
  addForm: { display: 'flex', gap: 10, alignItems: 'stretch', flexWrap: 'wrap' },
  plateInput: {
    width: '100%',
    borderStyle: 'solid',
    borderWidth: 1,
    borderColor: AdminTokens.border,
    borderRadius: 12,
    padding: '12px 14px',
    fontSize: 15,
    letterSpacing: 1.5,
    fontFamily: 'ui-monospace, "Cascadia Mono", Menlo, monospace',
    textTransform: 'uppercase',
    color: AdminTokens.ink,
    outline: 'none',
    background: '#FFFFFF',
    boxShadow: 'none',
    transition: 'border-color 0.15s, box-shadow 0.15s',
    boxSizing: 'border-box',
  },
  fieldError: {
    fontSize: 12,
    color: '#8F2028',
    fontWeight: 500,
    lineHeight: 1.4,
  },
  formError: {
    padding: '10px 14px',
    borderRadius: 12,
    background: AdminTokens.dangerSoft,
    color: '#992832',
    fontSize: 13,
    fontWeight: 600,
  },
  emptyState: {
    padding: '32px 16px',
    textAlign: 'center',
    color: AdminTokens.inkSoft,
    fontSize: 14,
  },
  list: {
    margin: 0,
    padding: 0,
    listStyle: 'none',
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  },
  item: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    padding: '12px 14px',
    background: AdminTokens.surfaceMuted,
    borderRadius: 12,
    flexWrap: 'wrap',
  },
  itemLeft: { display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  itemActions: { display: 'flex', gap: 8, flexWrap: 'wrap' },
  plateBadge: {
    fontFamily: 'ui-monospace, "Cascadia Mono", Menlo, monospace',
    fontWeight: 900,
    letterSpacing: 1.2,
    fontSize: 15,
    padding: '5px 12px',
    background: '#FFFFFF',
    borderStyle: 'solid',
    borderWidth: 1.5,
    borderColor: AdminTokens.ink,
    borderRadius: 6,
    color: AdminTokens.ink,
  },
  chip: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '4px 10px',
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 700,
  },
  chipDot: { width: 8, height: 8, borderRadius: 4, display: 'inline-block' },
  toggleBtn: {
    borderStyle: 'solid',
    borderWidth: 0,
    borderColor: 'transparent',
    padding: '8px 12px',
    borderRadius: 8,
    fontSize: 12,
    fontWeight: 700,
    cursor: 'pointer',
    fontFamily: 'inherit',
    letterSpacing: 0.2,
  },
};
