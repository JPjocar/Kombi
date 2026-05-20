import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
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
import { fetchRoutePath, getCachedPath } from '@/utils/directions-cache';
import { cumulativeDistances, formatMeters, lerpLatLng } from '@/utils/geo';

const TICK_MS = 1500;
const NUM_BUSES = 3;

type BusState = {
  /** Distance traveled along the route polyline, in meters. */
  distanceM: number;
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
  const [routePath, setRoutePath] = useState<LatLng[] | null>(() =>
    match ? getCachedPath(match.route.id) : null,
  );

  // Fetch road-following path via HTTP Directions API. Cache is module-level
  // and was pre-warmed in the Home screen, so this is usually a cache hit.
  useEffect(() => {
    if (!match) return;
    if (routePath && routePath.length > 1) return;
    let cancelled = false;
    (async () => {
      const path = await fetchRoutePath(match.route);
      if (cancelled) return;
      setRoutePath(path && path.length > 1 ? path : match.route.polyline);
    })();
    return () => {
      cancelled = true;
    };
  }, [match, routePath]);

  /** Effective polyline used for both display and bus simulation. */
  const polyline = routePath ?? match?.route.polyline ?? null;

  // Pre-compute cumulative distances for the polyline so the simulation
  // can place buses at exact metre offsets.
  const polyMeta = useMemo(() => {
    if (!polyline || polyline.length < 2 || !match) return null;
    const cum = cumulativeDistances(polyline);
    const total = cum[cum.length - 1];
    // Index along polyline closest to boardStop (where the user gets on).
    let boardIdx = 0;
    let best = Number.POSITIVE_INFINITY;
    for (let i = 0; i < polyline.length; i += 1) {
      const dLat = polyline[i].latitude - match.boardStop.location.latitude;
      const dLng = polyline[i].longitude - match.boardStop.location.longitude;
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

  // The 3 buses live in component state so they re-render on every tick
  // (we render them via the declarative `markers` prop so the diff layer
  // upserts them on the WebView — no flicker, no wiping).
  const [buses, setBuses] = useState<BusState[]>([]);

  // Initialize 3 buses spread EVENLY across the whole route so we always
  // see combis covering the line end-to-end.
  useEffect(() => {
    if (!polyMeta || !polyline) {
      setBuses([]);
      return;
    }
    const { total } = polyMeta;
    const initial: BusState[] = Array.from({ length: NUM_BUSES }, (_, i) => {
      // Place buses at 1/4, 2/4, 3/4 of the route — staggered but all
      // somewhere along the line, not pinned to the user's stop.
      const d = (total * (i + 1)) / (NUM_BUSES + 1);
      return { distanceM: d, lastPos: pointAtDistance(d) };
    });
    setBuses(initial);
  }, [polyMeta, polyline, pointAtDistance]);

  // Animation tick: every bus moves forward along the route. When it
  // reaches the end of the line it wraps around to the start of the line
  // (true terminus → terminus loop, the way a real combi line works).
  // The wraparound is an instant snap (`setMarkerPosition`) so the marker
  // doesn't streak across the map.
  useEffect(() => {
    if (!polyMeta || !polyline || speedMps === 0) return;
    const id = setInterval(() => {
      const dtSec = TICK_MS / 1000;
      const { total } = polyMeta;
      setBuses((prev) =>
        prev.map((b, i) => {
          let next = b.distanceM + speedMps * dtSec;
          let wrapped = false;
          if (next >= total) {
            next = next - total;
            wrapped = true;
          }
          const pos = pointAtDistance(next);
          if (wrapped) {
            mapRef.current?.setMarkerPosition(`bus-${i}`, pos);
          } else {
            mapRef.current?.animateMarker(`bus-${i}`, pos, TICK_MS);
          }
          return { distanceM: next, lastPos: pos };
        }),
      );
    }, TICK_MS);
    return () => clearInterval(id);
  }, [polyMeta, polyline, pointAtDistance, speedMps]);

  // Markers — terminus + origin, destination, board/exit stops, and live buses.
  // Buses are part of the declarative set so the diffing layer keeps them.
  const markers = useMemo<KombiMarker[]>(() => {
    if (!match || !origin || !destination) return [];
    const stops = match.route.paraderos;
    const out: KombiMarker[] = [
      { id: 'origin', location: origin.location, type: 'origin', color: Brand.accent },
      { id: 'destination', location: destination.location, type: 'destination', color: Brand.primary },
      {
        id: 'boardStop',
        location: match.boardStop.location,
        type: 'stop',
        color: match.route.colorFranja,
        active: true,
      },
      {
        id: 'exitStop',
        location: match.exitStop.location,
        type: 'stop',
        color: match.route.colorFranja,
        active: true,
      },
    ];
    if (stops.length > 0) {
      out.push({
        id: 'terminus-start',
        location: stops[0].location,
        type: 'terminus',
        endpoint: 'start',
        color: match.route.colorFranja,
      });
      if (stops.length > 1) {
        out.push({
          id: 'terminus-end',
          location: stops[stops.length - 1].location,
          type: 'terminus',
          endpoint: 'end',
          color: match.route.colorFranja,
        });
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

  // Initial map framing once both the path AND ready signal land.
  const fitMap = useCallback(() => {
    if (!mapRef.current || !match) return;
    const pts: LatLng[] = [
      match.boardStop.location,
      match.exitStop.location,
      ...(origin ? [origin.location] : []),
      ...(destination ? [destination.location] : []),
      ...buses.map((b) => b.lastPos),
    ];
    mapRef.current.fitTo(pts, [140, 80]);
  }, [match, origin, destination, buses]);

  useEffect(() => {
    if (!mapReady) return;
    // Defer one tick so the polyline + buses have a chance to draw first.
    const t = setTimeout(fitMap, 80);
    return () => clearTimeout(t);
    // Only frame on ready / first valid set of buses — not on every tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, polyMeta?.boardIdx, buses.length === NUM_BUSES]);

  // ETAs and stats. A bus past the user's stop won't pick them up — it
  // would have to complete the loop and come back, so its ETA is computed
  // with wraparound: distance forward to boardDist, allowing the route
  // length to be added once when the bus is downstream of the user.
  const etas = useMemo(() => {
    if (!polyMeta || speedMps === 0) return [] as number[];
    const { boardDist, total } = polyMeta;
    return buses.map((b) => {
      const forward = (boardDist - b.distanceM + total) % total;
      return forward / speedMps;
    });
  }, [buses, polyMeta, speedMps]);

  const nextEta = etas.length ? Math.min(...etas) : 0;
  const avgEta = etas.length ? etas.reduce((a, b) => a + b, 0) / etas.length : 0;

  // Progress bar measures how close the *next* incoming bus is. We use
  // the route's natural inter-bus interval (total / NUM_BUSES / speed)
  // as the denominator so 0% = next bus just spawned, 100% = next bus
  // about to arrive.
  const interval =
    polyMeta && speedMps > 0 ? polyMeta.total / NUM_BUSES / speedMps : 0;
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
  const loadingPath = !routePath;

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <KombiMap
        ref={mapRef}
        userLocation={userLocation}
        markers={markers}
        polyline={polyline}
        polylineColor={match.route.colorFranja}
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

      {loadingPath && (
        <View style={[styles.routeLoading, { backgroundColor: theme.surface }, Shadows.floating]}>
          <ActivityIndicator color={Brand.primary} size="small" />
          <ThemedText type="small" themeColor="textSecondary">
            Cargando ruta por las calles...
          </ThemedText>
        </View>
      )}

      <BottomSheet
        snapPoints={[140, 340]}
        initialIndex={1}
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
                Paradero {match.boardStop.name}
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
              Bájate en <ThemedText style={{ fontWeight: '700' }}>{match.exitStop.name}</ThemedText> y camina {formatMeters(match.walkFromExitM)}.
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
  routeLoading: {
    position: 'absolute',
    top: 110,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.pill,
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
