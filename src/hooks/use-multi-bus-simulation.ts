import type { RefObject } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { KombiMapHandle } from '@/components/map/kombi-map';
import type { Combi, CombiRoute, LatLng } from '@/data/types';
import { cumulativeDistances, lerpLatLng } from '@/utils/geo';

const TICK_MS = 1500;

/**
 * Simulación multi-ruta para el dashboard admin.
 *
 * Cada ruta activa aporta N buses = combis operativas de esa ruta. Si el
 * admin cambia el estado de una combi mientras la ruta está activa en el
 * mapa, el consumidor debe llamar `invalidateCombisCache(routeId)` y
 * pasar un `combisByRoute` fresco — el hook re-inicializa los buses de
 * esa ruta preservando las demás.
 *
 * `combisByRoute`: map de `route.id` → array de combis (operativas y no).
 * El filtro operativa=true se hace acá adentro.
 */

export type BusState = {
  cycleDistanceM: number;
  lastPos: LatLng;
};

export type RouteSim = {
  route: CombiRoute;
  operativas: Combi[];
  buses: BusState[];
};

type Meta = {
  cum: number[];
  total: number;
  cycleLength: number;
  speedMps: number;
  isLoop: boolean;
};

export function busMarkerIdForCombi(routeId: string, combiId: number): string {
  return `bus-${routeId}-${combiId}`;
}

export function useMultiBusSimulation(
  routes: CombiRoute[],
  combisByRoute: Record<string, Combi[]>,
  mapRef: RefObject<KombiMapHandle | null>,
): RouteSim[] {
  const [sims, setSims] = useState<RouteSim[]>([]);
  const metaRef = useRef<Map<string, Meta>>(new Map());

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
          const operativas = (combisByRoute[route.id] ?? []).filter(
            (c) => c.operativa,
          );
          const previous = prevById.get(route.id);

          // Match buses previos por combiId cuando sea posible; los nuevos
          // (nueva combi operativa) entran en posiciones interpoladas
          // equiespaciadas entre los buses existentes.
          const prevByCombiId = new Map<number, BusState>();
          if (previous) {
            previous.operativas.forEach((c, i) => {
              const b = previous.buses[i];
              if (b) prevByCombiId.set(c.id, b);
            });
          }

          const buses: BusState[] = operativas.map((combi, i) => {
            const existing = prevByCombiId.get(combi.id);
            if (existing) return existing;
            // Nueva combi: colocarla equiespaciada según el N nuevo.
            const cd = (meta.cycleLength * (i + 1)) / (operativas.length + 1);
            return { cycleDistanceM: cd, lastPos: positionFromCycle(route.polyline, meta, cd) };
          });

          return { route, operativas, buses };
        })
        .filter((s): s is RouteSim => s !== null);
    });
  }, [routes, combisByRoute]);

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
            const combi = sim.operativas[i];
            if (!combi) return { cycleDistanceM: next, lastPos: pos };
            const markerId = busMarkerIdForCombi(sim.route.id, combi.id);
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
  const actual = cycleDist <= meta.total ? cycleDist : 2 * meta.total - cycleDist;
  return pointAtDistance(polyline, meta.cum, actual);
}
