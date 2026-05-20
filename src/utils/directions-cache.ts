import type { CombiRoute, LatLng } from '@/data/types';

import { fetchDirectionsHttp, type DirectionsResult } from './directions-service';

/**
 * Module-level cache of road-following polylines, keyed by routeId.
 * Each route is fetched at most once per app session. Subsequent
 * lookups are synchronous.
 */
const cache = new Map<string, LatLng[]>();
const pending = new Map<string, Promise<LatLng[] | null>>();
const lastError = new Map<string, string>();

export function getCachedPath(routeId: string): LatLng[] | null {
  return cache.get(routeId) ?? null;
}

/** Snapshot of every route polyline currently in the cache. */
export function getAllCachedPaths(): LatLng[][] {
  return Array.from(cache.values());
}

export function getCachedError(routeId: string): string | null {
  return lastError.get(routeId) ?? null;
}

export function fetchRoutePath(route: CombiRoute): Promise<LatLng[] | null> {
  const cached = cache.get(route.id);
  if (cached) return Promise.resolve(cached);
  const existing = pending.get(route.id);
  if (existing) return existing;

  // Prefer the route's curated corridor (sparse, on-road anchors). When
  // absent, fall back to all paraderos. Using paraderos directly often
  // produces detour artefacts when stop coords sit off the actual road.
  const waypoints = route.corridorWaypoints ?? route.paraderos.map((p) => p.location);
  const promise = fetchDirectionsHttp(waypoints).then((result: DirectionsResult) => {
    pending.delete(route.id);
    if (result.ok && result.path.length > 1) {
      cache.set(route.id, result.path);
      lastError.delete(route.id);
      return result.path;
    }
    lastError.set(route.id, result.ok ? 'EMPTY' : result.status);
    return null;
  });
  pending.set(route.id, promise);
  return promise;
}

/**
 * Pre-warm the cache for every route. Resolves once all requests are
 * settled, regardless of individual success/failure.
 */
export async function prefetchAllRoutes(routes: CombiRoute[]): Promise<void> {
  await Promise.all(routes.map((r) => fetchRoutePath(r)));
}
