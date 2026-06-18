import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet } from 'react-native';

import { KombiMap, type KombiMapHandle, type KombiMarker } from '@/components/map/kombi-map';
import type { CombiRoute, LatLng } from '@/data/types';
import { busMarkerId, useMultiBusSimulation } from '@/hooks/use-multi-bus-simulation';
import { contrastTextOn, pickRouteAccentColor } from '@/utils/route-colors';

/**
 * Live map for the admin dashboard.
 *
 * Accepts a list of *active* routes (capped by the parent at 5) and:
 *   - draws each route's polyline in its identity colour
 *   - drops INICIO/FINAL/TERMINAL terminus markers per route
 *   - animates 3 buses along each polyline in real time
 *   - removes a route's polyline + buses cleanly when it leaves the list
 *
 * The polyline diff is imperative (upsertPolyline/removePolyline) because
 * the base KombiMap only exposes a single declarative `polyline` prop.
 * Bus markers go through the declarative `markers` array so the existing
 * diff layer handles add/remove without extra plumbing.
 */
export type AdminLiveMapProps = {
  activeRoutes: CombiRoute[];
};

export function AdminLiveMap({ activeRoutes }: AdminLiveMapProps) {
  const mapRef = useRef<KombiMapHandle>(null);
  const sims = useMultiBusSimulation(activeRoutes, mapRef);

  // Imperative polyline sync. Tracks the set of ids we've drawn so we can
  // remove ones that aren't active anymore without disturbing the rest.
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

  // Cleanup if the component unmounts: drop every polyline we drew so we
  // don't leak google.maps.Polyline instances inside the WebView.
  useEffect(() => {
    const ids = drawnIdsRef.current;
    const handle = mapRef.current;
    return () => {
      ids.forEach((id) => handle?.removePolyline(id));
    };
  }, []);

  // Terminus + live bus markers for every active route. Origin/destination
  // markers don't apply in admin (no trip).
  const markers = useMemo<KombiMarker[]>(() => {
    const out: KombiMarker[] = [];
    sims.forEach((sim) => {
      const { route, buses } = sim;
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
        out.push({
          id: busMarkerId(route.id, i),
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

  // Re-frame the map to fit every active route's polyline whenever the
  // active set changes. We don't refit on every bus tick (would jitter).
  useEffect(() => {
    if (activeRoutes.length === 0) return;
    const pts: LatLng[] = [];
    activeRoutes.forEach((r) => pts.push(...r.polyline));
    if (pts.length === 0) return;
    const t = setTimeout(() => mapRef.current?.fitTo(pts), 120);
    return () => clearTimeout(t);
  }, [activeRoutes]);

  // KombiMap's outer View uses StyleSheet.absoluteFill so it positions
  // itself against its nearest positioned ancestor — the admin's
  // `mapWrapper` div which is `position: relative`. No extra wrapping
  // View needed (and adding one would collapse to 0×0 here because the
  // parent is a plain div, not a flex container).
  return <KombiMap ref={mapRef} markers={markers} style={StyleSheet.absoluteFill} />;
}
