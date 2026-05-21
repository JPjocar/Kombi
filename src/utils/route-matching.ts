import { getCachedRoutes } from '@/data/routes-repository';
import type { CombiRoute, LatLng, RouteMatch } from '@/data/types';

import { cumulativeDistances, haversine, nearestPointWithArc } from './geo';

const WALKING_SPEED_MPS = 1.35;

/**
 * Scores combi routes for an origin → destination pair.
 *
 * Design: there is NO paradero list. Combis in Arequipa stop wherever you
 * flag them, so any point along a route's polyline is a viable boarding
 * spot. The "boarding stop" is computed dynamically as the closest point
 * on the polyline to the user's origin (same for the exit point and the
 * destination).
 *
 * For loop routes the bus only goes one direction, so we use the forward
 * arc distance with wraparound. For linear routes we skip matches where
 * the exit is upstream of the board.
 *
 * If no route passes the walking threshold, we relax it and surface the
 * best available so the user always sees at least a few options.
 */
export function findRouteMatches(
  origin: LatLng,
  destination: LatLng,
  options: { routes?: CombiRoute[]; maxWalkM?: number; maxResults?: number; minResults?: number } = {},
): RouteMatch[] {
  const routes = options.routes ?? getCachedRoutes() ?? [];
  const maxWalk = options.maxWalkM ?? 1000;
  const maxResults = options.maxResults ?? 6;
  const minResults = options.minResults ?? 3;

  const totalDirect = haversine(origin, destination);
  const scored: { match: RouteMatch; effectiveWalk: number }[] = [];

  for (const route of routes) {
    if (!route.polyline || route.polyline.length < 2) continue;
    const cum = cumulativeDistances(route.polyline);

    const board = nearestPointWithArc(origin, route.polyline, cum);
    const exit = nearestPointWithArc(destination, route.polyline, cum);
    if (!board || !exit) continue;

    // Distance the user actually rides on the bus.
    //   - Loop routes: one-way, start → end. The combi does NOT serve
    //     trips where the exit is upstream of the board point, even if
    //     the polyline ends near where it began — once the bus reaches
    //     the terminus it dead-heads back without passengers and starts
    //     a new run, so wraparound would mean waiting a whole cycle.
    //   - Linear routes: bidirectional (ida + vuelta on the SAME line),
    //     so the magnitude of the arc difference is what the user travels
    //     regardless of which leg picks them up.
    const rawForward = exit.arc - board.arc;
    const inBus = route.isLoop ? rawForward : Math.abs(rawForward);
    // Negative inBus (loop with exit upstream of board) is filtered here
    // since the threshold rejects anything under 500m anyway.
    if (inBus < 500) continue;

    const walkM = board.distance + exit.distance;
    const walkMin = walkM / WALKING_SPEED_MPS / 60;
    const busMin = (inBus / 1000 / route.avgSpeedKmh) * 60;
    const waitMin = 3 + Math.random() * 4;
    const totalEtaMin = walkMin + busMin + waitMin;

    const directness = inBus / Math.max(totalDirect, 1);
    const score = 100 - walkMin * 2.5 - busMin * 0.5 - Math.abs(directness - 1.2) * 20;

    scored.push({
      match: {
        route,
        boardPoint: board.point,
        exitPoint: exit.point,
        walkToBoardM: board.distance,
        walkFromExitM: exit.distance,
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

  // Primary: matches whose walking legs fit the budget, sorted by ETA.
  const within = scored
    .filter(
      (s) =>
        s.match.walkToBoardM <= maxWalk &&
        s.match.walkFromExitM <= maxWalk &&
        s.effectiveWalk <= maxWalk * 2,
    )
    .sort((a, b) => a.match.totalEtaMin - b.match.totalEtaMin);

  if (within.length >= minResults) {
    return within.slice(0, maxResults).map((s) => s.match);
  }

  // Fallback: relax and return the best we have so the UI never empties.
  const relaxed = [...scored].sort((a, b) => {
    const wa = a.effectiveWalk + a.match.totalEtaMin * 80;
    const wb = b.effectiveWalk + b.match.totalEtaMin * 80;
    return wa - wb;
  });
  return relaxed.slice(0, maxResults).map((s) => s.match);
}
