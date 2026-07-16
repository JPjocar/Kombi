import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet } from 'react-native';

import { KombiMap, type KombiMapHandle, type KombiMarker } from '@/components/map/kombi-map';
import { loadCombisByRoute } from '@/data/combis-repository';
import type { Combi, CombiRoute, LatLng } from '@/data/types';
import {
  busMarkerIdForCombi,
  useMultiBusSimulation,
} from '@/hooks/use-multi-bus-simulation';
import { contrastTextOn, pickRouteAccentColor } from '@/utils/route-colors';

/**
 * Live map para el dashboard admin.
 *
 * Cada ruta activa se dibuja con su polyline + terminus + N buses = combis
 * operativas asignadas a esa ruta. Si una ruta no tiene combis operativas,
 * la ruta se ve en el mapa pero sin buses.
 *
 * `combisVersion` — contador que aumenta cada vez que el admin cambia
 * combis; fuerza refetch para que el mapa refleje al instante.
 *
 * `previewPolyline` — recorrido temporal (KML recién parseado en el form
 * de nueva ruta). Se dibuja punteado en color acento con mayor grosor
 * para diferenciarlo de las rutas activas. El mapa hace fitTo automático
 * cuando aparece.
 */
export type AdminLiveMapProps = {
  activeRoutes: CombiRoute[];
  combisVersion?: number;
  previewPolyline?: LatLng[] | null;
};

const PREVIEW_POLYLINE_ID = '__preview__';
const PREVIEW_COLOR = '#4F52D6'; // AdminTokens.accent

export function AdminLiveMap({ activeRoutes, combisVersion = 0, previewPolyline }: AdminLiveMapProps) {
  const mapRef = useRef<KombiMapHandle>(null);
  const [combisByRoute, setCombisByRoute] = useState<Record<string, Combi[]>>({});

  // Fetch combis por cada ruta activa. Cuando cambia el set activo o el
  // combisVersion (indica cambio del admin), se relanza el fetch.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const entries = await Promise.all(
        activeRoutes.map(async (r) => [r.id, await loadCombisByRoute(r.id)] as const),
      );
      if (cancelled) return;
      const next: Record<string, Combi[]> = {};
      entries.forEach(([id, cs]) => (next[id] = cs));
      setCombisByRoute(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [activeRoutes, combisVersion]);

  const sims = useMultiBusSimulation(activeRoutes, combisByRoute, mapRef);

  const drawnIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const next = new Set(activeRoutes.map((r) => r.id));
    drawnIdsRef.current.forEach((id) => {
      if (!next.has(id)) mapRef.current?.removePolyline(id);
    });
    activeRoutes.forEach((route) => {
      mapRef.current?.upsertPolyline(
        route.id,
        route.polyline,
        pickRouteAccentColor(route),
      );
    });
    drawnIdsRef.current = next;
  }, [activeRoutes]);

  useEffect(() => {
    const ids = drawnIdsRef.current;
    const handle = mapRef.current;
    return () => {
      ids.forEach((id) => handle?.removePolyline(id));
    };
  }, []);

  const markers = useMemo<KombiMarker[]>(() => {
    const out: KombiMarker[] = [];
    sims.forEach((sim) => {
      const { route, buses, operativas } = sim;
      const poly = route.polyline;
      if (poly.length > 0) {
        if (route.isLoop) {
          out.push({
            id: `term-loop-${route.id}`,
            location: poly[0],
            type: 'terminus',
            endpoint: 'loop',
            color: route.colorFranja,
          });
        } else {
          out.push({
            id: `term-start-${route.id}`,
            location: poly[0],
            type: 'terminus',
            endpoint: 'start',
            color: route.colorFranja,
          });
          if (poly.length > 1) {
            out.push({
              id: `term-end-${route.id}`,
              location: poly[poly.length - 1],
              type: 'terminus',
              endpoint: 'end',
              color: route.colorFranja,
            });
          }
        }
      }
      buses.forEach((b, i) => {
        const combi = operativas[i];
        if (!combi) return;
        out.push({
          id: busMarkerIdForCombi(route.id, combi.id),
          location: b.lastPos,
          type: 'bus',
          color: route.colorPrincipal,
          stripeColor: route.colorFranja,
          label: route.code,
          labelColor: contrastTextOn(route.colorFranja),
        });
      });
    });
    return out;
  }, [sims]);

  useEffect(() => {
    if (activeRoutes.length === 0 && (!previewPolyline || previewPolyline.length === 0)) return;
    const pts: LatLng[] = [];
    activeRoutes.forEach((r) => pts.push(...r.polyline));
    if (previewPolyline) pts.push(...previewPolyline);
    if (pts.length === 0) return;
    const t = setTimeout(() => mapRef.current?.fitTo(pts), 120);
    return () => clearTimeout(t);
  }, [activeRoutes, previewPolyline]);

  // Preview polyline (KML del form de nueva ruta) — punteado, acento
  // indigo, arriba de las rutas activas (zIndex alto).
  useEffect(() => {
    const handle = mapRef.current;
    if (!handle) return;
    if (previewPolyline && previewPolyline.length >= 2) {
      handle.upsertPolyline(PREVIEW_POLYLINE_ID, previewPolyline, PREVIEW_COLOR, {
        weight: 7,
        dashed: true,
        zIndex: 100,
      });
    } else {
      handle.removePolyline(PREVIEW_POLYLINE_ID);
    }
  }, [previewPolyline]);

  return <KombiMap ref={mapRef} markers={markers} style={StyleSheet.absoluteFill} />;
}
