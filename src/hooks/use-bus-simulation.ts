import type { RefObject } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { KombiMapHandle } from '@/components/map/kombi-map';
import type { Combi, LatLng, RouteMatch } from '@/data/types';
import { cumulativeDistances, lerpLatLng } from '@/utils/geo';

const TICK_MS = 1500;

/**
 * Simulación de combis para UNA ruta.
 *
 * Un bus por cada combi OPERATIVA de la ruta. Si el admin marca una combi
 * como "fuera de servicio", su ID desaparece del listado y el diff de
 * markers de KombiMap la remueve del mapa automáticamente. Si no hay
 * combis operativas, `buses` queda vacío y el marker set no incluye
 * ningún bus — el mapa muestra solo el polyline + terminus.
 *
 * Modelo "virtual cycle":
 *   - Loop: cycleLength = total polyline.
 *   - Linear: cycleLength = 2 × total (con "pliegue" en la segunda mitad).
 *
 * Los buses se distribuyen equiespaciados sobre el ciclo cuando la lista
 * cambia (ya sea porque se agregó una nueva combi o se cambió su estado).
 */

export type BusState = {
  cycleDistanceM: number;
  lastPos: LatLng;
};

export type BusSimulation = {
  buses: BusState[];
  /** Segundos hasta la próxima llegada al board point (Infinity si no hay combis). */
  nextEta: number;
  /** Promedio de ETAs en segundos. */
  avgEta: number;
  /** 0..1 progreso hacia la próxima llegada, para barras animadas. */
  progress: number;
  /** Cantidad de combis animándose (== buses operativas). */
  numBuses: number;
  /** Helper para que la vista use el mismo esquema de ids que el hook. */
  markerIdFor: (index: number) => string;
};

export function useBusSimulation(
  match: RouteMatch | null,
  combis: Combi[],
  mapRef: RefObject<KombiMapHandle | null>,
): BusSimulation {
  const polyline = match?.route.polyline ?? null;
  const routeId = match?.route.id ?? null;

  const operativas = useMemo(
    () => combis.filter((c) => c.operativa && c.routeId === routeId),
    [combis, routeId],
  );
  const numBuses = operativas.length;

  const markerIdFor = useCallback(
    (index: number) => {
      const combi = operativas[index];
      return combi
        ? `bus-${routeId ?? 'none'}-${combi.id}`
        : `bus-${routeId ?? 'none'}-${index}`;
    },
    [operativas, routeId],
  );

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
        cycleDist <= polyMeta.total ? cycleDist : 2 * polyMeta.total - cycleDist;
      return pointAtDistance(actual);
    },
    [polyline, polyMeta, isLoop, pointAtDistance],
  );

  const [buses, setBuses] = useState<BusState[]>([]);

  // Rehacer buses cuando cambia la ruta o el set de combis operativas.
  useEffect(() => {
    if (!polyMeta || !polyline || cycleLength === 0 || numBuses === 0) {
      setBuses([]);
      return;
    }
    const initial: BusState[] = Array.from({ length: numBuses }, (_, i) => {
      const cd = (cycleLength * (i + 1)) / (numBuses + 1);
      return { cycleDistanceM: cd, lastPos: positionFromCycle(cd) };
    });
    setBuses(initial);
  }, [polyMeta, polyline, cycleLength, positionFromCycle, numBuses]);

  useEffect(() => {
    if (!polyMeta || !polyline || speedMps === 0 || cycleLength === 0 || !routeId || numBuses === 0)
      return;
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
          const markerId = markerIdFor(i);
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
  }, [
    polyMeta,
    polyline,
    cycleLength,
    isLoop,
    positionFromCycle,
    speedMps,
    routeId,
    mapRef,
    markerIdFor,
    numBuses,
  ]);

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

  const nextEta = etas.length ? Math.min(...etas) : Number.POSITIVE_INFINITY;
  const avgEta = etas.length ? etas.reduce((a, b) => a + b, 0) / etas.length : 0;

  const visitsPerCycle = isLoop ? Math.max(1, numBuses) : Math.max(1, numBuses * 2);
  const interval =
    cycleLength > 0 && speedMps > 0 ? cycleLength / visitsPerCycle / speedMps : 0;
  const progress =
    interval > 0 && Number.isFinite(nextEta) ? 1 - Math.min(1, nextEta / interval) : 0;

  return {
    buses,
    nextEta,
    avgEta,
    progress: Math.max(0, Math.min(1, progress)),
    numBuses,
    markerIdFor,
  };
}
