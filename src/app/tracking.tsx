import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
import { BusVisual } from '@/components/bus-visual';
import { KombiMap, type KombiMapHandle, type KombiMarker } from '@/components/map/kombi-map';
import { ThemedText } from '@/components/themed-text';
import { Brand, Radius, Shadows, Spacing } from '@/constants/theme';
import type { LatLng } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import { useTripStore } from '@/state/trip-store';
import { cumulativeDistances, formatMeters, lerpLatLng } from '@/utils/geo';
import { pickRouteAccentColor } from '@/utils/route-colors';

const TICK_MS = 1500;
const NUM_BUSES = 3;

/**
 * Buses move along a "virtual cycle":
 *   - Loop routes: cycle length = total polyline length. When a bus
 *     completes the cycle it teleports from the end back to the start.
 *   - Linear routes: cycle length = 2 × total. The forward leg
 *     [0, total] maps 1:1 to the polyline; the backward leg [total, 2×total]
 *     maps to (2×total − cycleDistance), so the bus visually bounces
 *     end ↔ start without any teleport.
 *
 * Spreading buses evenly across this cycle keeps the arrival-at-stop
 * interval constant in both modes.
 */

type BusState = {
  /** Distance traveled along the virtual cycle, in meters. */
  cycleDistanceM: number;
  lastPos: LatLng;
};

export default function TrackingScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<KombiMapHandle>(null);

  const origin = useTripStore((s) => s.origin);
  const destination = useTripStore((s) => s.destination);
  const userLocation = useTripStore((s) => s.userLocation);
  const match = useTripStore((s) => s.selectedMatch);

  const [mapReady, setMapReady] = useState(false);

  const trackingSnaps = [140, 340];
  const [sheetIndex, setSheetIndex] = useState(1);
  const currentSheetHeight = trackingSnaps[sheetIndex] ?? trackingSnaps[trackingSnaps.length - 1];

  // Sync padding with the bottom sheet so origin/destination/board point
  // stay framed above the sheet, not behind it.
  useEffect(() => {
    mapRef.current?.setMapPadding({
      top: insets.top + 110,
      bottom: currentSheetHeight + insets.bottom + Spacing.three,
      left: 40,
      right: 40,
    });
  }, [currentSheetHeight, insets.top, insets.bottom]);

  /**
   * Polyline comes straight from the route (pre-computed road-following
   * geometry stored in Supabase as a PostGIS LineString). No runtime
   * Directions API calls needed.
   */
  const polyline = match?.route.polyline ?? null;

  // Pre-compute cumulative distances + the arc distance of the user's
  // board point along the polyline. The board point itself is already
  // computed in route-matching (closest point on the polyline to origin).
  const polyMeta = useMemo(() => {
    if (!polyline || polyline.length < 2 || !match) return null;
    const cum = cumulativeDistances(polyline);
    const total = cum[cum.length - 1];
    // Find the polyline index closest to the board point.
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

  /**
   * Translates a position on the virtual cycle into a real lat/lng on
   * the polyline. Linear routes "fold" the second half of the cycle
   * back onto the polyline (bounce).
   */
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

  // Spawn N buses evenly distributed on the virtual cycle. Equal spacing
  // is preserved over time because every bus advances at the same speed.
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

  // Animation tick. For linear routes the position changes smoothly across
  // the cycle boundary (end → end → still at end, just reverses), so we
  // animate normally. For loop routes the cycle wrap is a teleport from
  // end-of-polyline back to start, so we snap with setMarkerPosition.
  useEffect(() => {
    if (!polyMeta || !polyline || speedMps === 0 || cycleLength === 0) return;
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
          if (wrappedCircular) {
            mapRef.current?.setMarkerPosition(`bus-${i}`, pos);
          } else {
            mapRef.current?.animateMarker(`bus-${i}`, pos, TICK_MS);
          }
          return { cycleDistanceM: next, lastPos: pos };
        }),
      );
    }, TICK_MS);
    return () => clearInterval(id);
  }, [polyMeta, polyline, cycleLength, isLoop, positionFromCycle, speedMps]);

  // Markers — terminus + origin, destination, dynamic board/exit, live buses.
  const markers = useMemo<KombiMarker[]>(() => {
    if (!match || !origin || !destination) return [];
    const poly = match.route.polyline;
    const out: KombiMarker[] = [
      { id: 'origin', location: origin.location, type: 'origin', color: Brand.accent },
      { id: 'destination', location: destination.location, type: 'destination', color: Brand.primary },
      {
        id: 'boardPoint',
        location: match.boardPoint,
        type: 'stop',
        color: match.route.colorFranja,
        active: true,
      },
      {
        id: 'exitPoint',
        location: match.exitPoint,
        type: 'stop',
        color: match.route.colorFranja,
        active: true,
      },
    ];
    if (poly.length > 0) {
      if (match.route.isLoop) {
        out.push({
          id: 'terminus-loop',
          location: poly[0],
          type: 'terminus',
          endpoint: 'loop',
          color: match.route.colorFranja,
        });
      } else {
        out.push({
          id: 'terminus-start',
          location: poly[0],
          type: 'terminus',
          endpoint: 'start',
          color: match.route.colorFranja,
        });
        if (poly.length > 1) {
          out.push({
            id: 'terminus-end',
            location: poly[poly.length - 1],
            type: 'terminus',
            endpoint: 'end',
            color: match.route.colorFranja,
          });
        }
      }
    }
    buses.forEach((b, i) => {
      out.push({
        id: `bus-${i}`,
        location: b.lastPos,
        type: 'bus',
        color: match.route.colorPrincipal,
        stripeColor: match.route.colorFranja,
        label: match.route.code,
        labelColor: contrastOn(match.route.colorFranja),
      });
    });
    return out;
  }, [match, origin, destination, buses]);

  const fitMap = useCallback(() => {
    if (!mapRef.current || !match) return;
    const pts: LatLng[] = [
      match.boardPoint,
      match.exitPoint,
      ...(origin ? [origin.location] : []),
      ...(destination ? [destination.location] : []),
      ...buses.map((b) => b.lastPos),
    ];
    mapRef.current.fitTo(pts);
  }, [match, origin, destination, buses]);

  useEffect(() => {
    if (!mapReady) return;
    const t = setTimeout(fitMap, 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, polyMeta?.boardIdx, buses.length === NUM_BUSES, currentSheetHeight]);

  // ETAs based on the bus's cycle position. We compute time until the bus
  // next reaches a cycle position that corresponds to the user's board
  // point on the polyline:
  //   - Loop: one cycle position per cycle (the forward pass).
  //   - Linear: two cycle positions per cycle — forward at `boardDist`
  //     AND backward at `2*total − boardDist` (same physical place).
  // Taking the minimum delta is the next visit regardless of direction.
  const etas = useMemo(() => {
    if (!polyMeta || speedMps === 0 || cycleLength === 0) return [] as number[];
    const { boardDist, total } = polyMeta;
    const targets = isLoop
      ? [boardDist]
      : [boardDist, 2 * total - boardDist];
    return buses.map((b) => {
      let bestDelta = Number.POSITIVE_INFINITY;
      for (const t of targets) {
        const delta = ((t - b.cycleDistanceM + cycleLength) % cycleLength);
        if (delta < bestDelta) bestDelta = delta;
      }
      return bestDelta / speedMps;
    });
  }, [buses, polyMeta, speedMps, isLoop, cycleLength]);

  const nextEta = etas.length ? Math.min(...etas) : 0;
  const avgEta = etas.length ? etas.reduce((a, b) => a + b, 0) / etas.length : 0;

  // Expected interval between consecutive arrivals at the user's stop.
  // For loops, N buses each visit the stop once per cycle. For linear
  // routes they visit twice (ida + vuelta), so the visit rate doubles —
  // dividing by 2*NUM_BUSES yields the same gap a real bouncing line
  // would have for the same total length and fleet size.
  const visitsPerCycle = isLoop ? NUM_BUSES : NUM_BUSES * 2;
  const interval =
    cycleLength > 0 && speedMps > 0 ? cycleLength / visitsPerCycle / speedMps : 0;
  const progress = interval > 0 ? 1 - Math.min(1, nextEta / interval) : 0;
  const progressShared = useSharedValue(0);
  useEffect(() => {
    progressShared.value = withTiming(Math.max(0, Math.min(1, progress)), { duration: 600 });
  }, [progress, progressShared]);
  const progressStyle = useAnimatedStyle(() => ({
    width: `${Math.min(100, Math.max(0, progressShared.value * 100))}%`,
  }));

  if (!match || !origin || !destination) {
    return (
      <SafeAreaView style={[styles.empty, { backgroundColor: theme.background }]}>
        <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
          Selecciona primero una ruta
        </ThemedText>
        <Pressable
          onPress={() => router.replace('/')}
          style={({ pressed }) => [
            styles.backCta,
            { backgroundColor: Brand.primary, opacity: pressed ? 0.85 : 1 },
          ]}>
          <ThemedText style={{ color: '#fff', fontWeight: '800' }}>Ir al inicio</ThemedText>
        </Pressable>
      </SafeAreaView>
    );
  }

  const here = nextEta <= 10;
  const formatClock = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.round(sec % 60);
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <KombiMap
        ref={mapRef}
        userLocation={userLocation}
        markers={markers}
        polyline={polyline}
        polylineColor={pickRouteAccentColor(match.route)}
        interactive
        onReady={() => setMapReady(true)}
        style={StyleSheet.absoluteFill}
      />

      <SafeAreaView edges={['top']} style={styles.topBar} pointerEvents="box-none">
        <Pressable
          onPress={() => router.back()}
          accessibilityLabel="Volver"
          style={({ pressed }) => [
            styles.backBtn,
            { backgroundColor: theme.surface, opacity: pressed ? 0.85 : 1 },
            Shadows.floating,
          ]}>
          <ThemedText style={{ fontWeight: '800', fontSize: 18 }}>‹</ThemedText>
        </Pressable>

        <View
          style={[styles.routeChip, { backgroundColor: theme.surface }, Shadows.floating]}>
          <BusVisual
            code={match.route.code}
            colorPrincipal={match.route.colorPrincipal}
            colorFranja={match.route.colorFranja}
            size="sm"
          />
          <View style={{ marginLeft: Spacing.two, flex: 1 }}>
            <ThemedText style={{ fontWeight: '700' }} numberOfLines={1}>
              {match.route.name}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {match.route.operator} · {NUM_BUSES} combis en vivo
            </ThemedText>
          </View>
        </View>
      </SafeAreaView>

      <BottomSheet
        snapPoints={trackingSnaps}
        initialIndex={1}
        onSnapChange={setSheetIndex}
        bottomInset={insets.bottom + Spacing.three}>
        <View style={{ paddingHorizontal: Spacing.four, flex: 1 }}>
          <View style={styles.etaRow}>
            <View style={{ flex: 1 }}>
              <ThemedText type="small" themeColor="textSecondary">
                {here ? 'Tu combi llegó' : 'Próxima combi en'}
              </ThemedText>
              {here ? (
                <ThemedText style={[styles.etaBig, { color: Brand.success }]}>¡Sube!</ThemedText>
              ) : (
                <ThemedText style={[styles.etaBig, { color: Brand.primary }]}>
                  {formatClock(nextEta)}
                </ThemedText>
              )}
              <ThemedText type="small" themeColor="textSecondary">
                A {formatMeters(match.walkToBoardM)} caminando del recorrido
              </ThemedText>
            </View>
            <View style={styles.statsCol}>
              <Stat label="Promedio" value={formatClock(avgEta)} />
              <Stat label="Tarifa" value={`S/ ${match.route.fare.toFixed(2)}`} />
              <Stat label="Caminata" value={formatMeters(match.walkToBoardM + match.walkFromExitM)} />
            </View>
          </View>

          <View style={[styles.progressTrack, { backgroundColor: theme.backgroundElement }]}>
            <Animated.View
              style={[styles.progressFill, { backgroundColor: Brand.primary }, progressStyle]}
            />
          </View>

          <View style={styles.tipsRow}>
            <Tip color={Brand.accent}>
              Busca una combi {colorWord(match.route.colorPrincipal)} con franja {colorWord(match.route.colorFranja)} —{' '}
              <ThemedText style={{ fontWeight: '700' }}>{match.route.code}</ThemedText>.
            </Tip>
            <Tip color={Brand.warning}>
              Bájate cuando la combi pase cerca de tu destino — quedarás a {formatMeters(match.walkFromExitM)} caminando.
            </Tip>
            <Tip color={Brand.secondary}>
              Estamos siguiendo {NUM_BUSES} combis en vivo de esta ruta.
            </Tip>
          </View>
        </View>
      </BottomSheet>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText style={{ fontWeight: '700' }}>{value}</ThemedText>
    </View>
  );
}

function Tip({ color, children }: { color: string; children: React.ReactNode }) {
  return (
    <View style={styles.tipRow}>
      <View style={[styles.tipDot, { backgroundColor: color }]} />
      <ThemedText type="small" style={{ flex: 1 }}>
        {children}
      </ThemedText>
    </View>
  );
}

const NAMED_COLORS: Array<{ name: string; r: number; g: number; b: number }> = [
  { name: 'blanca', r: 255, g: 255, b: 255 },
  { name: 'negra', r: 14, g: 27, b: 51 },
  { name: 'azul', r: 30, g: 90, b: 230 },
  { name: 'roja', r: 231, g: 76, b: 94 },
  { name: 'amarilla', r: 242, g: 199, b: 68 },
  { name: 'verde', r: 43, g: 196, b: 180 },
  { name: 'naranja', r: 255, g: 106, b: 61 },
];

function colorWord(hex: string): string {
  const c = hex.replace('#', '');
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  let best = NAMED_COLORS[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const nc of NAMED_COLORS) {
    const d = (nc.r - r) ** 2 + (nc.g - g) ** 2 + (nc.b - b) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = nc;
    }
  }
  return best.name;
}

function contrastOn(hex: string): string {
  const c = hex.replace('#', '');
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#0F1623' : '#FFFFFF';
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.three,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routeChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.two,
    borderRadius: Radius.md,
  },
  etaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    marginBottom: Spacing.three,
  },
  etaBig: { fontSize: 44, fontWeight: '800', lineHeight: 50 },
  statsCol: { gap: Spacing.two },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
    marginBottom: Spacing.three,
  },
  progressFill: { height: '100%', borderRadius: 4 },
  tipsRow: { gap: Spacing.two, marginBottom: Spacing.two },
  tipRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  tipDot: { width: 8, height: 8, borderRadius: 4 },
  empty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
  },
  backCta: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderRadius: Radius.pill,
  },
});
