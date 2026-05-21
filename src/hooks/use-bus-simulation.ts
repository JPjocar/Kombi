import type { RefObject } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { KombiMapHandle } from '@/components/map/kombi-map';
import type { LatLng, RouteMatch } from '@/data/types';
import { cumulativeDistances, lerpLatLng } from '@/utils/geo';

const TICK_MS = 1500;
const NUM_BUSES = 3;

/**
 * Live-bus simulation as a hook.
 *
 * Buses move along a "virtual cycle":
 *   - Loop routes: cycleLength = total polyline length. When a bus
 *     completes a cycle it teleports from end → start.
 *   - Linear routes: cycleLength = 2 × total. The forward leg [0, total]
 *     maps 1:1 to the polyline; the backward leg [total, 2×total] maps
 *     to (2×total − cycleDistance) so the bus visually bounces end ↔
 *     start with no teleport.
 *
 * Spreading buses evenly across the cycle keeps the arrival interval at
 * the user's stop constant in both modes.
 *
 * Marker management: the hook drives animateMarker/setMarkerPosition on
 * `mapRef` using ids of the form `bus-${route.id}-${i}`. Callers should
 * emit markers with matching ids so the WebView keeps them in sync. When
 * `match` switches, the screen's memoised marker array drops the old
 * route's bus ids (the diff removes them) and adds the new route's at
 * the freshly-initialised positions — no half-animated stragglers.
 */

export type BusState = {
  /** Distance traveled along the virtual cycle, in meters. */
  cycleDistanceM: number;
  lastPos: LatLng;
};

export type BusSimulation = {
  buses: BusState[];
  /** Seconds until the next bus reaches the user's board point. */
  nextEta: number;
  /** Mean ETA across all buses in seconds (display only). */
  avgEta: number;
  /** 0..1 progress toward the next arrival, for animated bars. */
  progress: number;
  /** Number of simulated buses (constant). */
  numBuses: number;
  /** Marker id helper so the screen can mirror our scheme. */
  markerIdFor: (index: number) => string;
};

export function useBusSimulation(
  match: RouteMatch | null,
  mapRef: RefObject<KombiMapHandle | null>,
): BusSimulation {
  const polyline = match?.route.polyline ?? null;
  const routeId = match?.route.id ?? null;

  const markerIdFor = useCallback(
    (index: number) => `bus-${routeId ?? 'none'}-${index}`,
    [routeId],
  );

  // Cumulative distances + the polyline index closest to the board point
  // — the user's "paradero virtual". Used both for animation and ETAs.
  const polyMeta = useMemo(() => {
    if (!polyline || polyline.length < 2 || !match) return null;
    const cum = cumulativeDistances(polyline);
    const total = cum[cum.length - 1];
    let boardIdx = 0;
    let best = Number.POSITIVE_INFINITY;
    for (let i = 0; i < polyline.length; i += 1) {
      const dLat = polyline[i].latitude - match.boardPoint.latitude;
      const dLng = polyline[i].longitude - match.boardPoint.longitude;
      const d = dLat * dLat + dLng * dLng;
      if (d < best) {
        best = d;
        boardIdx = i;
      }
    }
    return { cum, total, boardIdx, boardDist: cum[boardIdx] ?? 0 };
  }, [polyline, match]);

  const pointAtDistance = useCallback(
    (distance: number): LatLng => {
      if (!polyline || !polyMeta) return { latitude: 0, longitude: 0 };
      const { cum } = polyMeta;
      if (distance <= 0) return polyline[0];
      if (distance >= cum[cum.length - 1]) return polyline[polyline.length - 1];
      for (let i = 1; i < cum.length; i += 1) {
        if (cum[i] >= distance) {
          const segLen = cum[i] - cum[i - 1];
          const t = segLen === 0 ? 0 : (distance - cum[i - 1]) / segLen;
          return lerpLatLng(polyline[i - 1], polyline[i], t);
        }
      }
      return polyline[polyline.length - 1];
    },
    [polyline, polyMeta],
  );

  const speedMps = match ? (match.route.avgSpeedKmh * 1000) / 3600 : 0;
  const isLoop = match?.route.isLoop ?? true;
  const cycleLength = polyMeta ? (isLoop ? polyMeta.total : 2 * polyMeta.total) : 0;

  const positionFromCycle = useCallback(
    (cycleDist: number): LatLng => {
      if (!polyline || !polyMeta) return { latitude: 0, longitude: 0 };
      if (isLoop) return pointAtDistance(cycleDist);
      const actual =
        cycleDist <= polyMeta.total
          ? cycleDist
          : 2 * polyMeta.total - cycleDist;
      return pointAtDistance(actual);
    },
    [polyline, polyMeta, isLoop, pointAtDistance],
  );

  const [buses, setBuses] = useState<BusState[]>([]);

  // Re-spawn N buses whenever the underlying route changes.
  useEffect(() => {
    if (!polyMeta || !polyline || cycleLength === 0) {
      setBuses([]);
      return;
    }
    const initial: BusState[] = Array.from({ length: NUM_BUSES }, (_, i) => {
      const cd = (cycleLength * (i + 1)) / (NUM_BUSES + 1);
      return { cycleDistanceM: cd, lastPos: positionFromCycle(cd) };
    });
    setBuses(initial);
  }, [polyMeta, polyline, cycleLength, positionFromCycle]);

  // Animation tick: advance the cycle distance and push the new position
  // to the map. Wraps trigger a hard snap for loops (teleport from end to
  // start) and a smooth animate for linear routes (bounce).
  useEffect(() => {
    if (!polyMeta || !polyline || speedMps === 0 || cycleLength === 0 || !routeId) return;
    const id = setInterval(() => {
      const dtSec = TICK_MS / 1000;
      setBuses((prev) =>
        prev.map((b, i) => {
          let next = b.cycleDistanceM + speedMps * dtSec;
          let wrappedCircular = false;
          if (next >= cycleLength) {
            next -= cycleLength;
            wrappedCircular = isLoop;
          }
          const pos = positionFromCycle(next);
          const markerId = `bus-${routeId}-${i}`;
          if (wrappedCircular) {
            mapRef.current?.setMarkerPosition(markerId, pos);
          } else {
            mapRef.current?.animateMarker(markerId, pos, TICK_MS);
          }
          return { cycleDistanceM: next, lastPos: pos };
        }),
      );
    }, TICK_MS);
    return () => clearInterval(id);
  }, [polyMeta, polyline, cycleLength, isLoop, positionFromCycle, speedMps, routeId, mapRef]);

  // ETAs based on the bus's cycle position. The forward pass at
  // `boardDist` always counts; for linear routes the backward pass also
  // visits the same physical stop at `2*total − boardDist`, so we take
  // the smaller delta — the next visit regardless of direction.
  const etas = useMemo(() => {
    if (!polyMeta || speedMps === 0 || cycleLength === 0) return [] as number[];
    const { boardDist, total } = polyMeta;
    const targets = isLoop ? [boardDist] : [boardDist, 2 * total - boardDist];
    return buses.map((b) => {
      let bestDelta = Number.POSITIVE_INFINITY;
      for (const t of targets) {
        const delta = (t - b.cycleDistanceM + cycleLength) % cycleLength;
        if (delta < bestDelta) bestDelta = delta;
      }
      return bestDelta / speedMps;
    });
  }, [buses, polyMeta, speedMps, isLoop, cycleLength]);

  const nextEta = etas.length ? Math.min(...etas) : 0;
  const avgEta = etas.length ? etas.reduce((a, b) => a + b, 0) / etas.length : 0;

  // Expected gap between consecutive arrivals at the user's stop. Loops:
  // each bus visits once per cycle. Linear: each bus visits twice (ida
  // + vuelta), so dividing by 2*NUM_BUSES yields the equivalent gap a
  // real bouncing line would have for the same length + fleet size.
  const visitsPerCycle = isLoop ? NUM_BUSES : NUM_BUSES * 2;
  const interval =
    cycleLength > 0 && speedMps > 0 ? cycleLength / visitsPerCycle / speedMps : 0;
  const progress = interval > 0 ? 1 - Math.min(1, nextEta / interval) : 0;

  return {
    buses,
    nextEta,
    avgEta,
    progress: Math.max(0, Math.min(1, progress)),
    numBuses: NUM_BUSES,
    markerIdFor,
  };
}
