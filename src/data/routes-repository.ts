import { supabase } from '@/lib/supabase';

import type { CombiRoute, LatLng } from './types';

/**
 * Fetches combi routes from the Supabase `rutas` table. Postgres'
 * PostGIS extension returns the `recorrido` LineString as a parsed
 * GeoJSON object via PostgREST — no client-side WKB decoding needed.
 *
 * Coordinates come back as [longitude, latitude] (GeoJSON convention).
 * We re-shape them into the app's { latitude, longitude } objects.
 */

type RutaRow = {
  id_ruta: number;
  codigo: string | null;
  nombre_ruta: string;
  color_hex: string | null;
  color_franja: string | null;
  descripcion_visual: string | null;
  tarifa: number | string | null;
  velocidad_kmh: number | string | null;
  es_circular: boolean | null;
  recorrido: { type: 'LineString'; coordinates: [number, number][] } | null;
  empresas_transporte: { nombre: string } | { nombre: string }[] | null;
};

/**
 * Velocidad fija usada por la simulación cliente de combis.
 * El campo `velocidad_kmh` en BD ya no se pide en el form del admin y se
 * ignora en runtime — la animación siempre corre a esta velocidad.
 */
export const DEFAULT_SIM_SPEED_KMH = 22;

// Module-level cache: routes don't change during a session, so a single
// fetch hydrates every screen.
let cache: CombiRoute[] | null = null;
let inflight: Promise<CombiRoute[]> | null = null;
const byId = new Map<string, CombiRoute>();

function asNumber(value: number | string | null | undefined, fallback: number): number {
  if (value === null || value === undefined) return fallback;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function mapRow(row: RutaRow): CombiRoute {
  const coords = row.recorrido?.coordinates ?? [];
  const polyline: LatLng[] = coords.map(([lng, lat]) => ({
    latitude: lat,
    longitude: lng,
  }));
  // Supabase returns embedded relations as object OR array depending on
  // the cardinality it infers — normalize.
  const op = Array.isArray(row.empresas_transporte)
    ? row.empresas_transporte[0]
    : row.empresas_transporte;
  return {
    id: `route-${row.id_ruta}`,
    code: row.codigo ?? `ruta-${row.id_ruta}`,
    name: row.nombre_ruta,
    operator: op?.nombre ?? 'Operador desconocido',
    colorPrincipal: row.color_hex ?? '#1F2A44',
    colorFranja: row.color_franja ?? '#FFFFFF',
    descripcionVisual: row.descripcion_visual ?? undefined,
    fare: asNumber(row.tarifa, 1.3),
    // Ignoramos velocidad_kmh de BD: la simulación usa un valor fijo. Se
    // guarda por retrocompatibilidad pero no influye en el runtime.
    avgSpeedKmh: DEFAULT_SIM_SPEED_KMH,
    isLoop: row.es_circular ?? false,
    polyline,
  };
}

export async function loadAllRoutes(): Promise<CombiRoute[]> {
  if (cache) return cache;
  if (inflight) return inflight;

  inflight = (async () => {
    const { data, error } = await supabase
      .from('rutas')
      .select(
        `id_ruta, codigo, nombre_ruta, color_hex, color_franja,
         descripcion_visual, tarifa, velocidad_kmh, es_circular, recorrido,
         empresas_transporte ( nombre )`,
      )
      .order('codigo');

    if (error) {
      // eslint-disable-next-line no-console
      console.warn('[routes-repository] supabase error', error);
      inflight = null;
      return [];
    }

    const rows = (data ?? []) as unknown as RutaRow[];
    const routes = rows
      .map(mapRow)
      .filter((r) => r.polyline.length > 1); // drop rows without geometry
    cache = routes;
    routes.forEach((r) => byId.set(r.id, r));
    inflight = null;
    return routes;
  })();

  return inflight;
}

export function getCachedRoutes(): CombiRoute[] | null {
  return cache;
}

export function getCachedRoute(id: string): CombiRoute | null {
  return byId.get(id) ?? null;
}

/** Force a re-fetch on next call (e.g., after pull-to-refresh). */
export function invalidateRoutesCache() {
  cache = null;
  inflight = null;
  byId.clear();
}
