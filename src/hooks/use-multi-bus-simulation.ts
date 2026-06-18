import type { RefObject } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { KombiMapHandle } from '@/components/map/kombi-map';
import type { CombiRoute, LatLng } from '@/data/types';
import { cumulativeDistances, lerpLatLng } from '@/utils/geo';

const TICK_MS = 1500;
const NUM_BUSES_PER_ROUTE = 3;

/**
 * Live-bus simulation for *multiple* routes at once. Used by the admin
 * dashboard where the operator can keep up to N routes active on a single
 * map and watch the combis move in real time.
 *
 * Behaves like `useBusSimulation` but indexed by route id:
 *   - Loop routes: cycle = total polyline length, wraps end → start.
 *   - Linear routes: cycle = 2 × total, bounces end ↔ start.
 *
 * Marker management: drives animateMarker / setMarkerPosition using ids
 * of the form `bus-${routeId}-${i}`. Callers should mirror the same id
 * scheme in their declarative `markers` prop so the WebView diff renders
 * the bus icons at the right positions.
 *
 * Adding a route → buses spawn evenly distributed on its cycle.
 * Removing a route → its buses fade out of the next render (the diff layer
 * sees the ids disappear and calls removeMarker for each one).
 */

export type BusState = {
  cycleDistanceM: number;
  lastPos: LatLng;
};

export type RouteSim = {
  route: CombiRoute;
  buses: BusState[];
};

type Meta = {
  cum: number[];
  total: number;
  cycleLength: number;
  speedMps: number;
  isLoop: boolean;
};

export const BUSES_PER_ROUTE = NUM_BUSES_PER_ROUTE;

export function busMarkerId(routeId: string, index: number): string {
  return `bus-${routeId}-${index}`;
}

export function useMultiBusSimulation(
  routes: CombiRoute[],
  mapRef: RefObject<KombiMapHandle | null>,
): RouteSim[] {
  const [sims, setSims] = useState<RouteSim[]>([]);
  // Per-route precomputed geometry / speed metadata. Kept in a ref so the
  // tick effect can read the latest without re-subscribing on every change.
  const metaRef = useRef<Map<string, Meta>>(new Map());

  // Whenever the active route set changes: build/refresh per-route meta,
  // initialise buses for newly-added routes, and drop state for removed
  // ones. Existing buses keep their cycle position so the UI stays smooth
  // when other routes are toggled around them.
  useEffect(() => {
    const nextMeta = new Map<string, Meta>();
    routes.forEach((route) => {
      if (!route.polyline || route.polyline.length < 2) return;
      const cum = cumulativeDistances(route.polyline);
      const total = cum[cum.length - 1];
      const isLoop = !!route.isLoop;
      nextMeta.set(route.id, {
        cum,
        total,
        cycleLength: isLoop ? total : 2 * total,
        speedMps: (route.avgSpeedKmh * 1000) / 3600,
        isLoop,
      });
    });
    metaRef.current = nextMeta;

    setSims((prev) => {
      const prevById = new Map(prev.map((s) => [s.route.id, s]));
      return routes
        .map((route): RouteSim | null => {
          const meta = nextMeta.get(route.id);
          if (!meta) return null;
          const existing = prevById.get(route.id);
          if (existing) {
            // Reuse positions but rebind to the current CombiRoute object
            // in case any of its display fields changed.
            return { route, buses: existing.buses };
          }
          const buses: BusState[] = Array.from(
            { length: NUM_BUSES_PER_ROUTE },
            (_, i) => {
              const cd = (meta.cycleLength * (i + 1)) / (NUM_BUSES_PER_ROUTE + 1);
              return { cycleDistanceM: cd, lastPos: positionFromCycle(route.polyline, meta, cd) };
            },
          );
          return { route, buses };
        })
        .filter((s): s is RouteSim => s !== null);
    });
  }, [routes]);

  // Single ticker that advances every bus across every active route. Using
  // one interval (rather than one per route) keeps the bridge work batched
  // and the buses synchronised tick-by-tick.
  useEffect(() => {
    if (sims.length === 0) return;
    const id = setInterval(() => {
      const dtSec = TICK_MS / 1000;
      setSims((prev) =>
        prev.map((sim) => {
          const meta = metaRef.current.get(sim.route.id);
          if (!meta) return sim;
          const nextBuses = sim.buses.map((b, i) => {
            let next = b.cycleDistanceM + meta.speedMps * dtSec;
            let wrappedCircular = false;
            if (next >= meta.cycleLength) {
              next -= meta.cycleLength;
              wrappedCircular = meta.isLoop;
            }
            const pos = positionFromCycle(sim.route.polyline, meta, next);
            const markerId = busMarkerId(sim.route.id, i);
            if (wrappedCircular) {
              mapRef.current?.setMarkerPosition(markerId, pos);
            } else {
              mapRef.current?.animateMarker(markerId, pos, TICK_MS);
            }
            return { cycleDistanceM: next, lastPos: pos };
          });
          return { ...sim, buses: nextBuses };
        }),
      );
    }, TICK_MS);
    return () => clearInterval(id);
  }, [sims.length, mapRef]);

  return sims;
}

function pointAtDistance(polyline: LatLng[], cum: number[], distance: number): LatLng {
  if (polyline.length === 0) return { latitude: 0, longitude: 0 };
  if (distance <= 0) return polyline[0];
  const total = cum[cum.length - 1];
  if (distance >= total) return polyline[polyline.length - 1];
  for (let i = 1; i < cum.length; i += 1) {
    if (cum[i] >= distance) {
      const segLen = cum[i] - cum[i - 1];
      const t = segLen === 0 ? 0 : (distance - cum[i - 1]) / segLen;
      return lerpLatLng(polyline[i - 1], polyline[i], t);
    }
  }
  return polyline[polyline.length - 1];
}

function positionFromCycle(polyline: LatLng[], meta: Meta, cycleDist: number): LatLng {
  if (meta.isLoop) return pointAtDistance(polyline, meta.cum, cycleDist);
  // Linear routes fold the second half of the cycle so the bus bounces
  // back along the same polyline (ida + vuelta visual).
  const actual = cycleDist <= meta.total ? cycleDist : 2 * meta.total - cycleDist;
  return pointAtDistance(polyline, meta.cum, actual);
}
