import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
import { KombiMap, type KombiMapHandle, type KombiMarker } from '@/components/map/kombi-map';
import { RouteCard } from '@/components/route-card';
import { ThemedText } from '@/components/themed-text';
import { Brand, Radius, Shadows, Spacing } from '@/constants/theme';
import { getCachedRoutes, loadAllRoutes } from '@/data/routes-repository';
import type { CombiRoute, LatLng, RouteMatch } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import { tripStore, useTripStore } from '@/state/trip-store';
import { pickRouteAccentColor } from '@/utils/route-colors';
import { findRouteMatches } from '@/utils/route-matching';

export default function RouteOptionsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<KombiMapHandle>(null);

  const origin = useTripStore((s) => s.origin);
  const destination = useTripStore((s) => s.destination);
  const userLocation = useTripStore((s) => s.userLocation);

  const [routes, setRoutes] = useState<CombiRoute[]>(() => getCachedRoutes() ?? []);
  const [loadingRoutes, setLoadingRoutes] = useState(routes.length === 0);

  // Load routes from Supabase on mount (cache-aware).
  useEffect(() => {
    if (routes.length > 0) return;
    let cancelled = false;
    (async () => {
      const data = await loadAllRoutes();
      if (cancelled) return;
      setRoutes(data);
      setLoadingRoutes(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [routes.length]);

  const matches = useMemo<RouteMatch[]>(() => {
    if (!origin || !destination || routes.length === 0) return [];
    return findRouteMatches(origin.location, destination.location, { routes });
  }, [origin, destination, routes]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const sheetSnaps = [110, 360, 560];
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

  // Markers: origin + destination + route terminus + dynamic board/exit points
  const markers = useMemo<KombiMarker[]>(() => {
    if (!origin || !destination) return [];
    const out: KombiMarker[] = [
      { id: 'origin', location: origin.location, type: 'origin', color: Brand.accent },
      { id: 'destination', location: destination.location, type: 'destination', color: Brand.primary },
    ];
    if (selected) {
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
      // Dynamic board/exit markers — the "paraderos virtuales" computed
      // as the closest points on the polyline to the user's origin/destination.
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
    }
    return out;
  }, [origin, destination, selected]);

  // Keep the map's visible-area inset in sync with the bottom sheet
  useEffect(() => {
    mapRef.current?.setMapPadding({
      top: insets.top + 110,
      bottom: currentSheetHeight + insets.bottom + Spacing.three,
      left: 40,
      right: 40,
    });
  }, [currentSheetHeight, insets.top, insets.bottom]);

  const fitMap = useCallback(() => {
    if (!mapRef.current || !origin || !destination) return;
    const pts: LatLng[] = [origin.location, destination.location];
    if (selected) pts.push(...selected.route.polyline);
    mapRef.current.fitTo(pts);
  }, [origin, destination, selected]);

  useEffect(() => {
    if (!mapReady) return;
    fitMap();
  }, [mapReady, fitMap, currentSheetHeight]);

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

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <KombiMap
        ref={mapRef}
        userLocation={userLocation}
        markers={markers}
        polyline={selected?.route.polyline ?? null}
        polylineColor={selected ? pickRouteAccentColor(selected.route) : Brand.primary}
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
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <ThemedText style={{ fontWeight: '800', fontSize: 20 }}>
                {loadingRoutes
                  ? 'Cargando rutas...'
                  : `${matches.length} ${matches.length === 1 ? 'opción' : 'opciones'}`}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                Desliza esta tarjeta hacia abajo para ver la ruta en el mapa
              </ThemedText>
            </View>
          </View>

          {loadingRoutes ? (
            <View style={{ paddingVertical: Spacing.four, alignItems: 'center' }}>
              <ActivityIndicator color={Brand.primary} />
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
