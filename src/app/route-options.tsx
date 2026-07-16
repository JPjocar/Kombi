import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
import { BusVisual } from '@/components/bus-visual';
import { KombiMap, type KombiMapHandle, type KombiMarker } from '@/components/map/kombi-map';
import { RouteCard } from '@/components/route-card';
import { RouteCardSkeleton } from '@/components/skeleton';
import { ThemedText } from '@/components/themed-text';
import { Brand, Radius, Shadows, Spacing } from '@/constants/theme';
import { loadCombisByRoute } from '@/data/combis-repository';
import { getCachedRoutes, loadAllRoutes } from '@/data/routes-repository';
import type { Combi, CombiRoute, LatLng, RouteMatch } from '@/data/types';
import { useBusSimulation } from '@/hooks/use-bus-simulation';
import { useTheme } from '@/hooks/use-theme';
import { useTripStore } from '@/state/trip-store';
import { formatMeters } from '@/utils/geo';
import { pickRouteAccentColor } from '@/utils/route-colors';
import { findRouteMatches } from '@/utils/route-matching';

/**
 * Fused options + live-tracking screen.
 *
 * Tapping "Buscar combis" on Home lands here. The currently selected
 * route's polyline is drawn on the map, its terminus/board/exit markers
 * are placed, and live buses for that route start moving immediately.
 * Tapping another option swaps polyline, markers, and buses in place —
 * no extra navigation.
 */

export default function RouteOptionsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<KombiMapHandle>(null);

  const origin = useTripStore((s) => s.origin);
  const destination = useTripStore((s) => s.destination);
  const userLocation = useTripStore((s) => s.userLocation);

  const [routes, setRoutes] = useState<CombiRoute[]>(() => getCachedRoutes() ?? []);
  const [loadingRoutes, setLoadingRoutes] = useState(routes.length === 0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (routes.length > 0) return;
    let cancelled = false;
    setLoadingRoutes(true);
    setLoadError(null);
    (async () => {
      try {
        const data = await loadAllRoutes();
        if (cancelled) return;
        setRoutes(data);
        if (data.length === 0) {
          setLoadError('No pudimos cargar las rutas. Revisa tu conexión.');
        }
      } catch (e) {
        if (cancelled) return;
        setLoadError('No pudimos cargar las rutas. Revisa tu conexión.');
      } finally {
        if (!cancelled) setLoadingRoutes(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [routes.length, retryTick]);

  const retryLoad = useCallback(() => setRetryTick((t) => t + 1), []);

  const matches = useMemo<RouteMatch[]>(() => {
    if (!origin || !destination || routes.length === 0) return [];
    return findRouteMatches(origin.location, destination.location, { routes });
  }, [origin, destination, routes]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const sheetSnaps = [180, 420, 660];
  const [sheetIndex, setSheetIndex] = useState(1);
  const currentSheetHeight = sheetSnaps[sheetIndex] ?? sheetSnaps[sheetSnaps.length - 1];

  useEffect(() => {
    if (!matches.length) return;
    if (!selectedId || !matches.find((m) => m.route.id === selectedId)) {
      setSelectedId(matches[0].route.id);
    }
  }, [matches, selectedId]);

  const selected = useMemo(
    () => matches.find((m) => m.route.id === selectedId) ?? matches[0] ?? null,
    [matches, selectedId],
  );

  // Combis operativas de la ruta seleccionada. Se recargan cada vez que
  // cambia el `selected.route.id`. Los pasajeros ven el estado actual al
  // entrar; no polleamos en vivo por ahora.
  const [combisByRoute, setCombisByRoute] = useState<Record<string, Combi[]>>({});
  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    loadCombisByRoute(selected.route.id).then((cs) => {
      if (cancelled) return;
      setCombisByRoute((prev) => ({ ...prev, [selected.route.id]: cs }));
    });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const combisSelected = selected
    ? combisByRoute[selected.route.id] ?? []
    : [];

  // Live simulation for the currently-selected route. Los buses = 1 por
  // combi operativa; si no hay combis operativas, `buses` queda vacío y
  // el ETA card muestra estado "sin combis en circulación".
  const { buses, nextEta, avgEta, progress, numBuses, markerIdFor } = useBusSimulation(
    selected,
    combisSelected,
    mapRef,
  );

  // Markers: origin + destination + terminus + dynamic board/exit + live buses
  const markers = useMemo<KombiMarker[]>(() => {
    if (!origin || !destination) return [];
    const out: KombiMarker[] = [
      { id: 'origin', location: origin.location, type: 'origin', color: Brand.accent },
      { id: 'destination', location: destination.location, type: 'destination', color: Brand.primary },
    ];
    if (!selected) return out;
    const poly = selected.route.polyline;
    if (poly.length > 0) {
      if (selected.route.isLoop) {
        out.push({
          id: 'terminus-loop',
          location: poly[0],
          type: 'terminus',
          endpoint: 'loop',
          color: selected.route.colorFranja,
        });
      } else {
        out.push({
          id: 'terminus-start',
          location: poly[0],
          type: 'terminus',
          endpoint: 'start',
          color: selected.route.colorFranja,
        });
        if (poly.length > 1) {
          out.push({
            id: 'terminus-end',
            location: poly[poly.length - 1],
            type: 'terminus',
            endpoint: 'end',
            color: selected.route.colorFranja,
          });
        }
      }
    }
    out.push({
      id: 'board-point',
      location: selected.boardPoint,
      type: 'stop',
      color: selected.route.colorFranja,
      active: true,
    });
    out.push({
      id: 'exit-point',
      location: selected.exitPoint,
      type: 'stop',
      color: selected.route.colorFranja,
      active: true,
    });
    buses.forEach((b, i) => {
      out.push({
        id: markerIdFor(i),
        location: b.lastPos,
        type: 'bus',
        color: selected.route.colorPrincipal,
        stripeColor: selected.route.colorFranja,
        label: selected.route.code,
        labelColor: contrastOn(selected.route.colorFranja),
      });
    });
    return out;
  }, [origin, destination, selected, buses, markerIdFor]);

  useEffect(() => {
    mapRef.current?.setMapPadding({
      top: insets.top + 110,
      bottom: currentSheetHeight + insets.bottom + Spacing.three,
      left: 40,
      right: 40,
    });
  }, [currentSheetHeight, insets.top, insets.bottom]);

  const fitMap = useCallback(() => {
    if (!mapRef.current || !selected) return;
    const pts: LatLng[] = [
      selected.boardPoint,
      selected.exitPoint,
      ...(origin ? [origin.location] : []),
      ...(destination ? [destination.location] : []),
      ...buses.map((b) => b.lastPos),
    ];
    mapRef.current.fitTo(pts);
  }, [selected, origin, destination, buses]);

  // Re-frame when the map first becomes ready, when the selected route
  // changes, when buses populate, or when the sheet height changes the
  // visible area. We don't refit on every bus tick (would jitter).
  useEffect(() => {
    if (!mapReady) return;
    const t = setTimeout(fitMap, 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, selected?.route.id, buses.length === numBuses, currentSheetHeight]);

  const progressShared = useSharedValue(0);
  useEffect(() => {
    progressShared.value = withTiming(progress, { duration: 600 });
  }, [progress, progressShared]);
  const progressStyle = useAnimatedStyle(() => ({
    width: `${Math.min(100, Math.max(0, progressShared.value * 100))}%`,
  }));

  if (!origin || !destination) {
    return (
      <SafeAreaView style={[styles.empty, { backgroundColor: theme.background }]}>
        <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
          Falta tu origen o destino
        </ThemedText>
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [
            styles.backCta,
            { backgroundColor: Brand.primary, opacity: pressed ? 0.85 : 1 },
          ]}>
          <ThemedText style={{ color: '#fff', fontWeight: '800' }}>Volver</ThemedText>
        </Pressable>
      </SafeAreaView>
    );
  }

  const here = selected ? nextEta <= 10 : false;

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <KombiMap
        ref={mapRef}
        userLocation={userLocation}
        markers={markers}
        polyline={selected?.route.polyline ?? null}
        polylineColor={selected ? pickRouteAccentColor(selected.route) : Brand.primary}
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
          style={[
            styles.routeSummary,
            { backgroundColor: theme.surface },
            Shadows.floating,
          ]}>
          <View style={styles.summaryRow}>
            <View style={[styles.summaryDot, { backgroundColor: Brand.accent }]} />
            <ThemedText style={{ fontWeight: '700', flex: 1 }} numberOfLines={1}>
              {origin.name}
            </ThemedText>
          </View>
          <View style={[styles.summaryConnector, { backgroundColor: theme.border }]} />
          <View style={styles.summaryRow}>
            <View style={[styles.summaryDot, { backgroundColor: Brand.primary }]} />
            <ThemedText style={{ fontWeight: '700', flex: 1 }} numberOfLines={1}>
              {destination.name}
            </ThemedText>
          </View>
        </View>
      </SafeAreaView>

      <BottomSheet
        snapPoints={sheetSnaps}
        initialIndex={1}
        onSnapChange={setSheetIndex}
        bottomInset={insets.bottom + Spacing.three}>
        <View style={{ paddingHorizontal: Spacing.four, flex: 1 }}>
          {selected && (
            <View
              style={[
                styles.liveCard,
                { backgroundColor: theme.backgroundElement, borderColor: theme.border },
              ]}>
              <View style={styles.liveTopRow}>
                <BusVisual
                  code={selected.route.code}
                  colorPrincipal={selected.route.colorPrincipal}
                  colorFranja={selected.route.colorFranja}
                  size="sm"
                />
                <View style={{ flex: 1, marginLeft: Spacing.two }}>
                  <ThemedText style={{ fontWeight: '700' }} numberOfLines={1}>
                    {selected.route.name}
                  </ThemedText>
                  <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
                    {numBuses === 0
                      ? 'Sin combis en circulación'
                      : `${numBuses} ${numBuses === 1 ? 'combi' : 'combis'} en vivo`}{' '}
                    · S/ {selected.route.fare.toFixed(2)}
                  </ThemedText>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <ThemedText type="small" themeColor="textSecondary">
                    {numBuses === 0 ? '—' : here ? '¡Sube!' : 'Próxima en'}
                  </ThemedText>
                  <ThemedText
                    style={{
                      fontSize: 26,
                      fontWeight: '800',
                      color:
                        numBuses === 0
                          ? theme.textMuted
                          : here
                            ? Brand.success
                            : Brand.primary,
                      lineHeight: 30,
                    }}>
                    {numBuses === 0 ? '—:—' : here ? '0:00' : formatClock(nextEta)}
                  </ThemedText>
                </View>
              </View>

              <View
                style={[styles.progressTrack, { backgroundColor: theme.background }]}>
                <Animated.View
                  style={[styles.progressFill, { backgroundColor: Brand.primary }, progressStyle]}
                />
              </View>

              <View style={styles.liveMetaRow}>
                <Meta label="Promedio" value={formatClock(avgEta)} />
                <Meta label="Caminata" value={formatMeters(selected.walkToBoardM + selected.walkFromExitM)} />
                <Meta label="Hasta el paso" value={formatMeters(selected.walkToBoardM)} />
              </View>
            </View>
          )}

          <View style={styles.sheetHeader}>
            <ThemedText style={{ fontWeight: '800', fontSize: 18 }}>
              {loadingRoutes
                ? 'Cargando rutas…'
                : matches.length === 0
                  ? 'Sin opciones'
                  : matches.length === 1
                    ? '1 opción'
                    : `${matches.length} opciones`}
            </ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Toca otra para ver su ruta y combis
            </ThemedText>
          </View>

          {loadingRoutes ? (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: Spacing.four }}>
              <RouteCardSkeleton />
              <RouteCardSkeleton />
              <RouteCardSkeleton />
            </ScrollView>
          ) : loadError ? (
            <View style={{ paddingVertical: Spacing.four, alignItems: 'center' }}>
              <ThemedText type="subtitle" style={{ fontSize: 18, textAlign: 'center' }}>
                No pudimos cargar las rutas
              </ThemedText>
              <ThemedText
                type="small"
                themeColor="textSecondary"
                style={{ textAlign: 'center', marginTop: Spacing.two, marginBottom: Spacing.three }}>
                Revisa tu conexión a internet y vuelve a intentar.
              </ThemedText>
              <Pressable
                onPress={retryLoad}
                style={({ pressed }) => [
                  {
                    paddingHorizontal: Spacing.four,
                    paddingVertical: Spacing.three,
                    borderRadius: Radius.pill,
                    backgroundColor: Brand.primary,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}>
                <ThemedText style={{ color: '#fff', fontWeight: '700' }}>↻ Reintentar</ThemedText>
              </Pressable>
            </View>
          ) : matches.length === 0 ? (
            <View style={{ paddingVertical: Spacing.four, alignItems: 'center' }}>
              <ThemedText type="subtitle" style={{ fontSize: 18, textAlign: 'center' }}>
                No encontramos combis directas
              </ThemedText>
              <ThemedText
                type="small"
                themeColor="textSecondary"
                style={{ textAlign: 'center', marginTop: Spacing.two }}>
                Mueve tu origen o destino más cerca de una avenida principal.
              </ThemedText>
            </View>
          ) : (
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: Spacing.four }}>
              {matches.map((m) => (
                <RouteCard
                  key={m.route.id}
                  match={m}
                  selected={m.route.id === selectedId}
                  onPress={() => setSelectedId(m.route.id)}
                />
              ))}
            </ScrollView>
          )}
        </View>
      </BottomSheet>
    </View>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'flex-start' }}>
      <ThemedText type="small" themeColor="textSecondary">
        {label}
      </ThemedText>
      <ThemedText style={{ fontWeight: '700' }}>{value}</ThemedText>
    </View>
  );
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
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
  routeSummary: {
    flex: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.md,
  },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  summaryDot: { width: 10, height: 10, borderRadius: 5 },
  summaryConnector: { width: 2, height: 8, marginLeft: 4, marginVertical: 1 },
  liveCard: {
    borderRadius: Radius.lg,
    borderWidth: 1,
    padding: Spacing.three,
    marginBottom: Spacing.three,
  },
  liveTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  progressTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: Spacing.three,
  },
  progressFill: { height: '100%', borderRadius: 3 },
  liveMetaRow: {
    flexDirection: 'row',
    marginTop: Spacing.three,
    gap: Spacing.three,
  },
  sheetHeader: {
    marginBottom: Spacing.two,
  },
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
