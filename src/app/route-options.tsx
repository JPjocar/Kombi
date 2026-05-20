import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
import { KombiMap, type KombiMapHandle, type KombiMarker } from '@/components/map/kombi-map';
import { RouteCard } from '@/components/route-card';
import { ThemedText } from '@/components/themed-text';
import { Brand, Radius, Shadows, Spacing } from '@/constants/theme';
import type { LatLng, RouteMatch } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import { tripStore, useTripStore } from '@/state/trip-store';
import { fetchRoutePath, getCachedPath } from '@/utils/directions-cache';
import { findRouteMatches } from '@/utils/route-matching';

export default function RouteOptionsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<KombiMapHandle>(null);

  const origin = useTripStore((s) => s.origin);
  const destination = useTripStore((s) => s.destination);
  const userLocation = useTripStore((s) => s.userLocation);

  const matches = useMemo<RouteMatch[]>(() => {
    if (!origin || !destination) return [];
    return findRouteMatches(origin.location, destination.location);
  }, [origin, destination]);

  const [selectedId, setSelectedId] = useState<string | null>(matches[0]?.route.id ?? null);
  const [mapReady, setMapReady] = useState(false);
  const [routePaths, setRoutePaths] = useState<Record<string, LatLng[]>>(() => {
    const seed: Record<string, LatLng[]> = {};
    for (const m of matches) {
      const cached = getCachedPath(m.route.id);
      if (cached) seed[m.route.id] = cached;
    }
    return seed;
  });

  useEffect(() => {
    if (matches.length && !matches.find((m) => m.route.id === selectedId)) {
      setSelectedId(matches[0].route.id);
    }
  }, [matches, selectedId]);

  const selected = useMemo(
    () => matches.find((m) => m.route.id === selectedId) ?? matches[0] ?? null,
    [matches, selectedId],
  );

  // Fetch road-following paths for every visible route via the Directions API.
  // The cache is module-level; Home screen also pre-warms it on app start.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      for (const m of matches) {
        if (routePaths[m.route.id]) continue;
        const path = await fetchRoutePath(m.route);
        if (cancelled || !path) continue;
        setRoutePaths((prev) => ({ ...prev, [m.route.id]: path }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [matches, routePaths]);

  const selectedPath = useMemo<LatLng[] | null>(() => {
    if (!selected) return null;
    return routePaths[selected.route.id] ?? selected.route.polyline;
  }, [selected, routePaths]);

  // Markers: origin + destination + route terminus (start/end) + active stops
  const markers = useMemo<KombiMarker[]>(() => {
    if (!origin || !destination) return [];
    const out: KombiMarker[] = [
      { id: 'origin', location: origin.location, type: 'origin', color: Brand.accent },
      { id: 'destination', location: destination.location, type: 'destination', color: Brand.primary },
    ];
    if (selected) {
      const stops = selected.route.paraderos;
      if (stops.length > 0) {
        out.push({
          id: 'terminus-start',
          location: stops[0].location,
          type: 'terminus',
          endpoint: 'start',
          color: selected.route.colorFranja,
        });
        if (stops.length > 1) {
          out.push({
            id: 'terminus-end',
            location: stops[stops.length - 1].location,
            type: 'terminus',
            endpoint: 'end',
            color: selected.route.colorFranja,
          });
        }
      }
      stops.forEach((p) => {
        const isBoard = p.id === selected.boardStop.id;
        const isExit = p.id === selected.exitStop.id;
        if (isBoard || isExit) {
          out.push({
            id: `stop-${p.id}`,
            location: p.location,
            type: 'stop',
            color: selected.route.colorFranja,
            active: true,
          });
        }
      });
    }
    return out;
  }, [origin, destination, selected]);

  // Fit map tightly to origin + destination + the active polyline.
  // Runs only after the map is ready so the initial framing always lands.
  const fitMap = useCallback(() => {
    if (!mapRef.current || !origin || !destination) return;
    const pts: LatLng[] = [origin.location, destination.location];
    if (selectedPath && selectedPath.length) pts.push(...selectedPath);
    else if (selected) pts.push(...selected.route.polyline);
    mapRef.current.fitTo(pts, [120, 80]);
  }, [origin, destination, selected, selectedPath]);

  useEffect(() => {
    if (!mapReady) return;
    fitMap();
  }, [mapReady, fitMap]);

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

  const loadingPath = selected && !routePaths[selected.route.id];
  const sheetSnaps = [110, 360, 560];

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <KombiMap
        ref={mapRef}
        userLocation={userLocation}
        markers={markers}
        polyline={selectedPath}
        polylineColor={selected?.route.colorFranja ?? Brand.primary}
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

      {loadingPath && (
        <View style={[styles.routeLoading, { backgroundColor: theme.surface }, Shadows.floating]}>
          <ActivityIndicator color={Brand.primary} size="small" />
          <ThemedText type="small" themeColor="textSecondary">
            Trazando la ruta por las calles...
          </ThemedText>
        </View>
      )}

      <BottomSheet
        snapPoints={sheetSnaps}
        initialIndex={1}
        bottomInset={insets.bottom + Spacing.three}>
        <View style={{ paddingHorizontal: Spacing.four, flex: 1 }}>
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <ThemedText style={{ fontWeight: '800', fontSize: 20 }}>
                {matches.length} {matches.length === 1 ? 'opción' : 'opciones'}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Desliza esta tarjeta hacia abajo para ver la ruta en el mapa
              </ThemedText>
            </View>
          </View>

          {matches.length === 0 ? (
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

          {selected && (
            <Pressable
              onPress={() => {
                tripStore.setSelectedMatch(selected);
                router.push('/tracking');
              }}
              style={({ pressed }) => [
                styles.cta,
                { backgroundColor: Brand.primary, opacity: pressed ? 0.9 : 1 },
              ]}>
              <ThemedText style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>
                Seguir en vivo · {selected.route.code}
              </ThemedText>
            </Pressable>
          )}
        </View>
      </BottomSheet>
    </View>
  );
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
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginBottom: Spacing.three,
    gap: Spacing.three,
  },
  cta: {
    paddingVertical: Spacing.three,
    borderRadius: Radius.md,
    alignItems: 'center',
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
