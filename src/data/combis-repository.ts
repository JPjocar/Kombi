import { supabase } from '@/lib/supabase';

import type { Combi } from './types';

/**
 * CRUD de combis contra Supabase.
 *
 * Read: público (RLS con USING (true)).
 * Write: solo admin (RLS chequea app_metadata.role === 'admin').
 *
 * Caché por routeId a nivel de módulo para que las pantallas de pasajeros
 * no re-consulten en cada tick. Se invalida cuando el admin crea, elimina
 * o cambia el estado de una combi.
 */

type CombiRow = {
  id_combi: number;
  id_ruta: number;
  placa: string;
  operativa: boolean;
  created_at: string;
};

const cacheByRoute = new Map<string, Combi[]>();
const inflight = new Map<string, Promise<Combi[]>>();

function routeKey(routeId: string): string {
  return routeId;
}

function idRutaFromKey(routeId: string): number {
  // Los ids de ruta del cliente son "route-<n>"; el número es id_ruta en BD.
  const m = routeId.match(/^route-(\d+)$/);
  if (!m) throw new Error(`routeId inválido: ${routeId}`);
  return Number(m[1]);
}

function mapRow(row: CombiRow): Combi {
  return {
    id: row.id_combi,
    routeId: `route-${row.id_ruta}`,
    placa: row.placa,
    operativa: row.operativa,
    createdAt: row.created_at,
  };
}

export async function loadCombisByRoute(routeId: string): Promise<Combi[]> {
  const key = routeKey(routeId);
  const cached = cacheByRoute.get(key);
  if (cached) return cached;
  const pending = inflight.get(key);
  if (pending) return pending;

  const p = (async () => {
    const { data, error } = await supabase
      .from('combis')
      .select('id_combi, id_ruta, placa, operativa, created_at')
      .eq('id_ruta', idRutaFromKey(routeId))
      .order('created_at', { ascending: true });
    if (error) {
      // eslint-disable-next-line no-console
      console.warn('[combis-repository] load', error);
      inflight.delete(key);
      return [];
    }
    const rows = (data ?? []) as CombiRow[];
    const combis = rows.map(mapRow);
    cacheByRoute.set(key, combis);
    inflight.delete(key);
    return combis;
  })();
  inflight.set(key, p);
  return p;
}

export function getCachedCombis(routeId: string): Combi[] | null {
  return cacheByRoute.get(routeKey(routeId)) ?? null;
}

export function invalidateCombisCache(routeId?: string) {
  if (routeId) cacheByRoute.delete(routeKey(routeId));
  else cacheByRoute.clear();
}

/** Devuelve las combis operativas de la ruta (o [] si no hay o si aún carga). */
export function getOperativeCombis(routeId: string): Combi[] {
  return (getCachedCombis(routeId) ?? []).filter((c) => c.operativa);
}

// -------- Admin operations (requieren sesión con role='admin') --------

export async function createCombi(routeId: string, placa: string): Promise<Combi> {
  const { data, error } = await supabase
    .from('combis')
    .insert({ id_ruta: idRutaFromKey(routeId), placa: placa.trim() })
    .select('id_combi, id_ruta, placa, operativa, created_at')
    .single();
  if (error || !data) throw error ?? new Error('No se pudo crear la combi');
  invalidateCombisCache(routeId);
  return mapRow(data as CombiRow);
}

export async function setCombiOperativa(
  combiId: number,
  operativa: boolean,
): Promise<void> {
  const { error } = await supabase
    .from('combis')
    .update({ operativa })
    .eq('id_combi', combiId);
  if (error) throw error;
  invalidateCombisCache();
}

export async function deleteCombi(combiId: number): Promise<void> {
  const { error } = await supabase.from('combis').delete().eq('id_combi', combiId);
  if (error) throw error;
  invalidateCombisCache();
}
