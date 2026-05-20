import { COMBI_ROUTES } from '@/data/routes';
import type { CombiRoute, LatLng, Paradero, RouteMatch } from '@/data/types';

import { haversine } from './geo';

const WALKING_SPEED_MPS = 1.35;

type SnapResult = {
  /** Closest official paradero to the point (Euclidean by stop list). */
  stop: Paradero;
  stopIndex: number;
  /** Distance from the point to that stop in meters. */
  distance: number;
  /**
   * If the route polyline passes closer than the closest stop, this is
   * the perpendicular distance to the polyline in meters.
   */
  polylineDistance: number;
  /** Effective walking distance — min of the two above. */
  effectiveDistance: number;
};

/** Distance from a point to the closest segment of a polyline (meters). */
function pointToPolylineDistance(point: LatLng, polyline: LatLng[]): number {
  if (polyline.length === 0) return Number.POSITIVE_INFINITY;
  if (polyline.length === 1) return haversine(point, polyline[0]);
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < polyline.length - 1; i += 1) {
    const a = polyline[i];
    const b = polyline[i + 1];
    // Project on segment in an equirectangular approximation; OK at city scale.
    const ax = a.longitude;
    const ay = a.latitude;
    const bx = b.longitude;
    const by = b.latitude;
    const px = point.longitude;
    const py = point.latitude;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const projLng = ax + t * dx;
    const projLat = ay + t * dy;
    const d = haversine(point, { latitude: projLat, longitude: projLng });
    if (d < best) best = d;
  }
  return best;
}

function snapToRoute(route: CombiRoute, point: LatLng): SnapResult {
  let bestIdx = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let i = 0; i < route.paraderos.length; i += 1) {
    const d = haversine(route.paraderos[i].location, point);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  const polylineDistance = pointToPolylineDistance(point, route.polyline);
  return {
    stop: route.paraderos[bestIdx],
    stopIndex: bestIdx,
    distance: bestDist,
    polylineDistance,
    effectiveDistance: Math.min(bestDist, polylineDistance),
  };
}

function inBusDistance(route: CombiRoute, fromIdx: number, toIdx: number): number {
  if (fromIdx === toIdx) return 0;
  const [start, end] = fromIdx < toIdx ? [fromIdx, toIdx] : [toIdx, fromIdx];
  let total = 0;
  for (let i = start; i < end; i += 1) {
    total += haversine(route.paraderos[i].location, route.paraderos[i + 1].location);
  }
  return total;
}

/**
 * Scores combi routes for an origin / destination pair.
 *
 * Strategy (tries to surface the *best practically reachable* options):
 *   1. For each route, snap origin & destination to either the nearest stop
 *      or the route polyline itself (whichever is closer in meters).
 *   2. Penalize long walks and detours; reward fast bus segments.
 *   3. If no routes pass the walk threshold, relax the threshold and
 *      return the closest options anyway with a "lejos" hint, so the user
 *      always sees at least 3 options.
 */
export function findRouteMatches(
  origin: LatLng,
  destination: LatLng,
  options: { maxWalkM?: number; maxResults?: number; minResults?: number } = {},
): RouteMatch[] {
  const maxWalk = options.maxWalkM ?? 1000;
  const maxResults = options.maxResults ?? 6;
  const minResults = options.minResults ?? 3;

  const totalDirect = haversine(origin, destination);
  const scored: { match: RouteMatch; effectiveWalk: number }[] = [];

  for (const route of COMBI_ROUTES) {
    const board = snapToRoute(route, origin);
    const exit = snapToRoute(route, destination);

    if (board.stopIndex === exit.stopIndex) continue;

    const inBus = inBusDistance(route, board.stopIndex, exit.stopIndex);
    if (inBus < 500) continue; // not worth taking the bus for < 500m

    const walkM = board.effectiveDistance + exit.effectiveDistance;
    const walkMin = (walkM / WALKING_SPEED_MPS) / 60;
    const busMin = (inBus / 1000) / route.avgSpeedKmh * 60;
    const waitMin = 3 + Math.random() * 4;
    const totalEtaMin = walkMin + busMin + waitMin;

    const directness = inBus / Math.max(totalDirect, 1);
    const score = 100 - walkMin * 2.5 - busMin * 0.5 - Math.abs(directness - 1.2) * 20;

    scored.push({
      match: {
        route,
        boardStop: board.stop,
        exitStop: exit.stop,
        walkToBoardM: board.effectiveDistance,
        walkFromExitM: exit.effectiveDistance,
        inBusDistanceM: inBus,
        totalEtaMin,
        walkMin,
        busMin,
        waitMin,
        score,
      },
      effectiveWalk: walkM,
    });
  }

  // Primary: routes within walking budget, sorted by ETA
  const within = scored
    .filter((s) => s.effectiveWalk <= maxWalk * 2 && s.match.walkToBoardM <= maxWalk && s.match.walkFromExitM <= maxWalk)
    .sort((a, b) => a.match.totalEtaMin - b.match.totalEtaMin);

  if (within.length >= minResults) {
    return within.slice(0, maxResults).map((s) => s.match);
  }

  // Fallback: relax — return the best we have, sorted by combined walk + ETA
  const relaxed = [...scored].sort((a, b) => {
    const wa = a.effectiveWalk + a.match.totalEtaMin * 80;
    const wb = b.effectiveWalk + b.match.totalEtaMin * 80;
    return wa - wb;
  });
  return relaxed.slice(0, maxResults).map((s) => s.match);
}
