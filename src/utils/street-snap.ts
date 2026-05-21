import { getCachedRoutes } from '@/data/routes-repository';
import type { LatLng } from '@/data/types';

import { snapPointToRoad } from './directions-service';
import { haversine, nearestPointOnPath } from './geo';

export type SnapResult = {
  point: LatLng;
  /** Distance in meters from the input to the snapped point. */
  movedBy: number;
  /** How the snap was resolved. */
  source: 'combi-route' | 'directions-api' | 'fallback';
};

/**
 * Snaps a point to the closest reachable street.
 *
 * Strategy (in order):
 *   1. Cached combi-route polylines from Supabase (best — guarantees the
 *      snapped point sits on a road served by at least one combi).
 *   2. Google Directions API decoy-route trick (any drivable road).
 *   3. Fallback: return the original point unchanged.
 *
 * Threshold: if the closest combi polyline is farther than
 * `maxCombiDistanceM` we skip strategy 1 and go to Directions instead —
 * snapping the user 800m away from where they actually are would be jarring.
 */
export async function snapOriginToStreet(
  point: LatLng,
  options: { maxCombiDistanceM?: number } = {},
): Promise<SnapResult> {
  const maxCombiDistanceM = options.maxCombiDistanceM ?? 350;

  // 1. Closest combi route polyline.
  let bestCombi: { point: LatLng; distance: number } | null = null;
  for (const route of getCachedRoutes() ?? []) {
    const np = nearestPointOnPath(point, route.polyline);
    if (np && (!bestCombi || np.distance < bestCombi.distance)) {
      bestCombi = np;
    }
  }
  if (bestCombi && bestCombi.distance <= maxCombiDistanceM) {
    return {
      point: bestCombi.point,
      movedBy: bestCombi.distance,
      source: 'combi-route',
    };
  }

  // 2. Directions snap.
  const snapped = await snapPointToRoad(point);
  if (snapped) {
    return {
      point: snapped,
      movedBy: haversine(point, snapped),
      source: 'directions-api',
    };
  }

  // 3. Fallback: keep the original. The user can drag again if they want.
  return { point, movedBy: 0, source: 'fallback' };
}
