import * as Location from 'expo-location';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomSheet } from '@/components/bottom-sheet';
import { DestinationPicker } from '@/components/destination-picker';
import { KombiMap, type KombiMapHandle, type KombiMarker } from '@/components/map/kombi-map';
import { ThemedText } from '@/components/themed-text';
import { AREQUIPA_CENTER, Brand, Radius, Shadows, Spacing } from '@/constants/theme';
import { loadAllRoutes } from '@/data/routes-repository';
import type { LatLng, Place } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import { tripStore, useTripStore } from '@/state/trip-store';
import { haversine } from '@/utils/geo';
import { addToHistory } from '@/utils/search-history';
import { snapOriginToStreet } from '@/utils/street-snap';

type PickerMode = 'none' | 'origin' | 'destination';
type RefineMode = null | { kind: 'origin' | 'destination'; place: Place };

const SAME_PLACE_RADIUS_M = 40;

export default function HomeScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const mapRef = useRef<KombiMapHandle>(null);

  const origin = useTripStore((s) => s.origin);
  const destination = useTripStore((s) => s.destination);
  const userLocation = useTripStore((s) => s.userLocation);

  const [pickerOpen, setPickerOpen] = useState<PickerMode>('none');
  const [refine, setRefine] = useState<RefineMode>(null);
  const [pendingLocation, setPendingLocation] = useState<LatLng | null>(null);
  const [locating, setLocating] = useState(true);

  // Snap points DINÁMICOS: el max snap se recomputa según si origen y
  // destino tienen `hint`. Así el sheet abraza al contenido en cada
  // estado (sin hints, con uno, con dos) y no queda espacio muerto ni
  // arriba ni abajo del CTA.
  //
  // Base 280 = title + 2 fields sin hint + swap + CTA + chrome del sheet.
  // Cada hint suma ~22 (una línea `type="small"`).
  const hintsCount = (origin?.hint ? 1 : 0) + (destination?.hint ? 1 : 0);
  const homeSnapPoints = useMemo(() => [120, 280 + hintsCount * 22], [hintsCount]);
  const [sheetIndex, setSheetIndex] = useState(1);
  const currentSheetHeight = homeSnapPoints[sheetIndex] ?? homeSnapPoints[homeSnapPoints.length - 1];

  // Push the current padding down to the map whenever the sheet snap or
  // safe-area changes. fitTo / setView use it to recompute the visible
  // center, so the user-location dot stays in the un-occluded area.
  useEffect(() => {
    const bottomOcclusion = refine
      ? 140 + insets.bottom // refine footer + safe area
      : currentSheetHeight + insets.bottom + Spacing.three;
    mapRef.current?.setMapPadding({
      top: insets.top + 70,
      bottom: bottomOcclusion,
      left: 40,
      right: 40,
    });
  }, [currentSheetHeight, insets.top, insets.bottom, refine]);

  // Initial GPS bootstrap (don't auto-fill origin — user must pick explicitly)
  useEffect(() => {
    (async () => {
      const { status } = await Location.getForegroundPermissionsAsync();
      if (status === Location.PermissionStatus.GRANTED) {
        try {
          const pos = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          const coord: LatLng = {
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          };
          // Setting userLocation triggers the framing effect below, which
          // does setView with the correct visible-area padding.
          tripStore.setUserLocation(coord);
        } catch {}
      }
      setLocating(false);
    })();
  }, []);

  // Warm the routes cache from Supabase so RouteOptions / Tracking can
  // start instantly. Polylines are pre-computed (PostGIS LineStrings),
  // no Directions API calls needed at runtime.
  useEffect(() => {
    loadAllRoutes().catch((e) => {
      // eslint-disable-next-line no-console
      console.warn('[home] failed to preload routes', e);
    });
  }, []);

  // Compose markers for normal mode (refine mode hides them)
  const markers = useMemo<KombiMarker[]>(() => {
    if (refine) return [];
    const out: KombiMarker[] = [];
    if (origin) {
      out.push({
        id: 'origin',
        location: origin.location,
        type: 'origin',
        color: Brand.accent,
      });
    }
    if (destination) {
      out.push({
        id: 'destination',
        location: destination.location,
        type: 'destination',
        color: Brand.primary,
      });
    }
    return out;
  }, [origin, destination, refine]);

  // Re-frame the map whenever inputs that affect the visible area change:
  // sheet snap, origin/destination, or available user location. We use
  // fitTo (with the configured padding) for two-point views, and setView
  // for single-point views (just the user dot). Both go through the
  // padding-aware logic in the WebView so the content always lands in
  // the un-occluded visible center.
  useEffect(() => {
    if (refine) return;
    if (origin && destination) {
      mapRef.current?.fitTo([origin.location, destination.location]);
    } else if (origin) {
      mapRef.current?.setView(origin.location, 15);
    } else if (userLocation) {
      mapRef.current?.setView(userLocation, 15);
    }
  }, [origin, destination, userLocation, refine, currentSheetHeight]);

  // Enter refine mode for a picked place
  const enterRefine = useCallback((kind: 'origin' | 'destination', place: Place) => {
    setRefine({ kind, place });
    setPendingLocation(place.location);
    mapRef.current?.setView(place.location, 17);
  }, []);

  const cancelRefine = useCallback(() => {
    setRefine(null);
    setPendingLocation(null);
  }, []);

  const handleIdle = useCallback(
    (center: LatLng) => {
      if (refine) setPendingLocation(center);
    },
    [refine],
  );

  const validateAgainstOther = useCallback(
    (kind: 'origin' | 'destination', loc: LatLng): boolean => {
      const other = kind === 'origin' ? destination : origin;
      if (!other) return true;
      const dist = haversine(other.location, loc);
      if (dist < SAME_PLACE_RADIUS_M) {
        Alert.alert(
          'Misma ubicación',
          'El origen y el destino no pueden ser el mismo punto. Mueve el mapa para elegir otro lugar.',
        );
        return false;
      }
      return true;
    },
    [origin, destination],
  );

  const [snapping, setSnapping] = useState(false);

  const confirmRefine = useCallback(async () => {
    if (!refine || !pendingLocation || snapping) return;

    // For origin we MUST land on a street so a combi can pick the user up.
    // The snap happens silently — if it moves the pin we still validate
    // against the destination after the move.
    let finalLocation = pendingLocation;
    if (refine.kind === 'origin') {
      setSnapping(true);
      try {
        const result = await snapOriginToStreet(pendingLocation);
        finalLocation = result.point;
      } finally {
        setSnapping(false);
      }
    }

    if (!validateAgainstOther(refine.kind, finalLocation)) return;

    const refined: Place = {
      ...refine.place,
      id:
        refine.place.id === 'current-location'
          ? 'current-location'
          : `${refine.place.id}-refined`,
      location: finalLocation,
    };
    if (refine.kind === 'origin') tripStore.setOrigin(refined);
    else tripStore.setDestination(refined);
    // Persist to the per-kind history. Fire-and-forget — the persistence
    // race shouldn't block the UI transition out of refine mode.
    addToHistory(refine.kind, refined).catch(() => {});
    setRefine(null);
    setPendingLocation(null);
  }, [refine, pendingLocation, snapping, validateAgainstOther]);

  const swapPlaces = useCallback(() => {
    if (!origin || !destination) return;
    tripStore.setOrigin(destination);
    tripStore.setDestination(origin);
  }, [origin, destination]);

  const recenter = useCallback(() => {
    const target = pendingLocation ?? userLocation ?? origin?.location ?? AREQUIPA_CENTER;
    mapRef.current?.setView(target, 16);
  }, [pendingLocation, userLocation, origin]);

  const canSearch = !!origin && !!destination && !refine;

  return (
    <View style={[styles.root, { backgroundColor: theme.background }]}>
      <KombiMap
        ref={mapRef}
        userLocation={userLocation}
        markers={markers}
        onIdle={handleIdle}
        centerPin={
          refine
            ? {
                visible: true,
                color: refine.kind === 'origin' ? Brand.accent : Brand.primary,
                label: refine.kind === 'origin' ? 'A' : 'B',
              }
            : { visible: false }
        }
        style={StyleSheet.absoluteFill}
      />

      {/* Brand bar */}
      <SafeAreaView edges={['top']} style={styles.topBar} pointerEvents="box-none">
        <View style={[styles.brandPill, { backgroundColor: theme.surface }, Shadows.floating]}>
          <View style={[styles.brandDot, { backgroundColor: Brand.primary }]} />
          <ThemedText style={{ fontWeight: '800', letterSpacing: 0.5 }}>Kombi</ThemedText>
          <ThemedText type="small" themeColor="textSecondary" style={{ marginLeft: 6 }}>
            Arequipa
          </ThemedText>
        </View>
      </SafeAreaView>

      {/* Admin access — solo web (en native el panel muestra placeholder).
          Se ubica en el corner superior derecho para no competir con el
          brand pill y quedar discreto ante el usuario pasajero. */}
      {Platform.OS === 'web' && (
        <SafeAreaView edges={['top']} style={styles.adminAccessWrap} pointerEvents="box-none">
          <Pressable
            onPress={() => router.push('/admin/login' as never)}
            accessibilityLabel="Acceder al panel de administración"
            style={({ pressed }) => [
              styles.adminAccessBtn,
              { backgroundColor: theme.surface, opacity: pressed ? 0.75 : 1 },
              Shadows.floating,
            ]}>
            <View style={styles.adminAccessIcon}>
              <ThemedText style={styles.adminAccessIconText}>⚙</ThemedText>
            </View>
            <ThemedText type="small" style={{ fontWeight: '700' }}>
              Panel Admin
            </ThemedText>
          </Pressable>
        </SafeAreaView>
      )}

      {/* Recenter FAB — sigue al sheet: cuando lo colapsan a 120, el FAB
          baja con él; cuando lo expanden, se queda arriba con margen. */}
      <View
        style={[
          styles.fabWrap,
          {
            bottom:
              insets.bottom + (refine ? 160 : currentSheetHeight + Spacing.three),
          },
        ]}>
        <Pressable
          onPress={recenter}
          accessibilityLabel="Centrar mapa"
          style={({ pressed }) => [
            styles.fab,
            { backgroundColor: theme.surface, opacity: pressed ? 0.85 : 1 },
            Shadows.floating,
          ]}>
          {locating ? (
            <ActivityIndicator color={Brand.primary} />
          ) : (
            <View style={styles.fabIconOuter}>
              <View style={[styles.fabIconInner, { backgroundColor: Brand.primary }]} />
            </View>
          )}
        </Pressable>
      </View>

      {/* Refine instructions */}
      {refine && (
        <SafeAreaView edges={['top']} pointerEvents="box-none" style={styles.refineBannerWrap}>
          <View
            style={[
              styles.refineBanner,
              { backgroundColor: theme.surface },
              Shadows.floating,
            ]}>
            <View
              style={[
                styles.refineDot,
                { backgroundColor: refine.kind === 'origin' ? Brand.accent : Brand.primary },
              ]}
            />
            <View style={{ flex: 1 }}>
              <ThemedText style={{ fontWeight: '800' }}>
                Ajusta tu {refine.kind === 'origin' ? 'origen' : 'destino'}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary" numberOfLines={2}>
                {refine.kind === 'origin'
                  ? 'Mueve el mapa hasta tu calle. Te acercaremos automáticamente a una vía donde pasen combis.'
                  : `Mueve el mapa para precisar dónde bajarte cerca de ${refine.place.name}.`}
              </ThemedText>
            </View>
          </View>
        </SafeAreaView>
      )}

      {refine ? (
        <View
          style={[
            styles.refineFooter,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              paddingBottom: insets.bottom + Spacing.three,
            },
            Shadows.floating,
          ]}>
          <Pressable
            onPress={cancelRefine}
            style={({ pressed }) => [
              styles.secondaryBtn,
              { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.8 : 1 },
            ]}>
            <ThemedText style={{ fontWeight: '700' }}>Cancelar</ThemedText>
          </Pressable>
          <Pressable
            onPress={confirmRefine}
            disabled={snapping}
            style={({ pressed }) => [
              styles.primaryBtn,
              {
                backgroundColor:
                  refine.kind === 'origin' ? Brand.accent : Brand.primary,
                opacity: snapping ? 0.7 : pressed ? 0.9 : 1,
              },
            ]}>
            {snapping ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <ThemedText style={{ color: '#fff', fontWeight: '800', fontSize: 16 }}>
                Confirmar {refine.kind === 'origin' ? 'origen' : 'destino'}
              </ThemedText>
            )}
          </Pressable>
        </View>
      ) : (
        <BottomSheet
          snapPoints={homeSnapPoints}
          initialIndex={1}
          onSnapChange={setSheetIndex}
          bottomInset={insets.bottom + Spacing.two}>
          <View style={{ paddingHorizontal: Spacing.four, flex: 1 }}>
            <ThemedText style={{ fontWeight: '800', fontSize: 19, marginBottom: Spacing.one }}>
              Planifica tu viaje
            </ThemedText>

            <FieldRow
              label="Origen"
              value={origin?.name ?? 'Selecciona tu origen'}
              hint={origin?.hint}
              dotColor={Brand.accent}
              onPress={() => setPickerOpen('origin')}
            />
            <View style={styles.swapRow}>
              <View style={[styles.fieldSep, { backgroundColor: theme.border }]} />
              {origin && destination && (
                <Pressable
                  onPress={swapPlaces}
                  hitSlop={10}
                  style={({ pressed }) => [
                    styles.swapBtn,
                    { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.7 : 1 },
                  ]}>
                  <ThemedText style={{ fontWeight: '700' }}>⇅</ThemedText>
                </Pressable>
              )}
            </View>
            <FieldRow
              label="Destino"
              value={destination?.name ?? '¿A dónde vamos?'}
              hint={destination?.hint}
              dotColor={Brand.primary}
              onPress={() => setPickerOpen('destination')}
            />

            <Pressable
              disabled={!canSearch}
              onPress={() => router.push('/route-options')}
              style={({ pressed }) => [
                styles.cta,
                {
                  backgroundColor: canSearch ? Brand.primary : theme.backgroundElement,
                  opacity: pressed ? 0.9 : 1,
                },
              ]}>
              <ThemedText
                style={{
                  color: canSearch ? '#fff' : theme.textMuted,
                  fontWeight: '800',
                  fontSize: 16,
                }}>
                Buscar combis
              </ThemedText>
            </Pressable>
          </View>
        </BottomSheet>
      )}

      <DestinationPicker
        visible={pickerOpen !== 'none'}
        title={pickerOpen === 'origin' ? 'Selecciona tu origen' : '¿A dónde vamos?'}
        kind={pickerOpen === 'origin' ? 'origin' : 'destination'}
        showCurrentLocation
        onClose={() => setPickerOpen('none')}
        onSelect={async (place) => {
          const kind: 'origin' | 'destination' = pickerOpen === 'origin' ? 'origin' : 'destination';
          setPickerOpen('none');

          // GPS for origin: auto-snap silently to the nearest street so the
          // user doesn't have to drag if their phone says they're inside a
          // house. For destination we keep the GPS point as-is.
          if (place.id === 'current-location') {
            if (kind === 'destination') {
              if (!validateAgainstOther('destination', place.location)) return;
              tripStore.setDestination(place);
              return;
            }
            setSnapping(true);
            try {
              const result = await snapOriginToStreet(place.location);
              if (!validateAgainstOther('origin', result.point)) return;
              tripStore.setOrigin({
                ...place,
                location: result.point,
                hint: 'GPS · ajustado a calle',
              });
            } finally {
              setSnapping(false);
            }
            return;
          }

          // History entries are already refined (their location was saved
          // after the user dragged it into place / it was street-snapped).
          // Skip the refine flow so picking a frequent place is one tap.
          if (place.id.endsWith('-refined')) {
            if (!validateAgainstOther(kind, place.location)) return;
            if (kind === 'origin') tripStore.setOrigin(place);
            else tripStore.setDestination(place);
            addToHistory(kind, place).catch(() => {});
            return;
          }

          enterRefine(kind, place);
        }}
      />
    </View>
  );
}

function FieldRow({
  label,
  value,
  hint,
  dotColor,
  onPress,
}: {
  label: string;
  value: string;
  hint?: string;
  dotColor: string;
  onPress?: () => void;
}) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.field, { opacity: pressed ? 0.7 : 1 }]}>
      <View style={[styles.fieldDot, { borderColor: dotColor }]} />
      <View style={{ flex: 1 }}>
        <ThemedText type="small" themeColor="textSecondary">
          {label}
        </ThemedText>
        <ThemedText style={{ fontWeight: '600' }} numberOfLines={1}>
          {value}
        </ThemedText>
        {hint ? (
          <ThemedText type="small" themeColor="textMuted" numberOfLines={1}>
            {hint}
          </ThemedText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingTop: Spacing.two,
  },
  brandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.pill,
    gap: Spacing.one,
  },
  brandDot: { width: 10, height: 10, borderRadius: 5, marginRight: 6 },
  adminAccessWrap: {
    position: 'absolute',
    top: 0,
    right: 0,
    alignItems: 'flex-end',
    paddingTop: Spacing.two,
    paddingRight: Spacing.three,
  },
  adminAccessBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.pill,
    gap: Spacing.two,
  },
  adminAccessIcon: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Brand.secondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adminAccessIconText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 14,
  },
  fabWrap: { position: 'absolute', right: Spacing.three },
  fab: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabIconOuter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 3,
    borderColor: '#3478F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabIconInner: { width: 8, height: 8, borderRadius: 4 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.two,
    gap: Spacing.three,
  },
  fieldDot: { width: 16, height: 16, borderRadius: 8, borderWidth: 4 },
  fieldSep: { flex: 1, height: StyleSheet.hairlineWidth, marginLeft: 28 },
  swapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  swapBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.one,
  },
  cta: {
    marginTop: Spacing.three,
    paddingVertical: Spacing.three,
    borderRadius: Radius.md,
    alignItems: 'center',
  },
  refineBannerWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: Spacing.three,
    paddingTop: 64,
  },
  refineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderRadius: Radius.md,
  },
  refineDot: { width: 14, height: 14, borderRadius: 7 },
  refineFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    borderTopWidth: 1,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
  },
  secondaryBtn: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtn: {
    flex: 1,
    paddingVertical: Spacing.three,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
