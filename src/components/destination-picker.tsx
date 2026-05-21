import * as Location from 'expo-location';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Brand, Radius, Spacing } from '@/constants/theme';
import type { Place } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import { usePlacesSearch } from '@/hooks/use-places-search';
import { clearHistory, getHistory, type HistoryKind } from '@/utils/search-history';
import { getPlaceDetails, type PlacePrediction } from '@/utils/places-service';

export type DestinationPickerProps = {
  visible: boolean;
  title?: string;
  /** Which list to read/write history against. */
  kind: HistoryKind;
  /** Show the "Current location" entry at the top. */
  showCurrentLocation?: boolean;
  onClose: () => void;
  onSelect: (place: Place) => void;
};

type ListItem =
  | { kind: 'currentLocation' }
  | { kind: 'sectionHeader'; label: string; action?: { label: string; onPress: () => void } }
  | { kind: 'history'; place: Place }
  | { kind: 'prediction'; prediction: PlacePrediction }
  | { kind: 'empty'; label: string };

export function DestinationPicker({
  visible,
  title = '¿A dónde vamos?',
  kind,
  showCurrentLocation = true,
  onClose,
  onSelect,
}: DestinationPickerProps) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [resolvingGps, setResolvingGps] = useState(false);
  const [fetchingDetails, setFetchingDetails] = useState<string | null>(null);
  const [history, setHistory] = useState<Place[]>([]);

  const { results, loading, sessionToken, resetSession } = usePlacesSearch(query);

  // Reload the per-kind history whenever the modal opens so the list
  // reflects whatever was saved during prior sessions or earlier picks
  // in the same session.
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    getHistory(kind).then((entries) => {
      if (!cancelled) setHistory(entries);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, kind]);

  const useCurrentLocation = async () => {
    setResolvingGps(true);
    try {
      let { status } = await Location.getForegroundPermissionsAsync();
      if (status !== Location.PermissionStatus.GRANTED) {
        const req = await Location.requestForegroundPermissionsAsync();
        status = req.status;
      }
      if (status !== Location.PermissionStatus.GRANTED) {
        Alert.alert(
          'Ubicación desactivada',
          'Activa los permisos de ubicación o elige un punto del mapa manualmente.',
        );
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      onSelect({
        id: 'current-location',
        name: 'Mi ubicación actual',
        hint: 'Detectada por GPS',
        location: { latitude: pos.coords.latitude, longitude: pos.coords.longitude },
      });
      setQuery('');
    } catch {
      Alert.alert(
        'No pudimos obtener tu ubicación',
        'Intenta de nuevo o elige un punto del mapa.',
      );
    } finally {
      setResolvingGps(false);
    }
  };

  const handlePrediction = async (prediction: PlacePrediction) => {
    setFetchingDetails(prediction.placeId);
    try {
      const details = await getPlaceDetails(prediction.placeId, sessionToken);
      if (!details) {
        Alert.alert('No pudimos cargar este lugar', 'Intenta con otra opción.');
        return;
      }
      // Reset the session token now that this billed session is closed.
      resetSession();
      onSelect({
        id: details.placeId,
        name: details.name,
        hint: details.formattedAddress,
        location: details.location,
      });
      setQuery('');
    } finally {
      setFetchingDetails(null);
    }
  };

  const handleHistoryPress = (place: Place) => {
    onSelect(place);
    setQuery('');
  };

  const handleClearHistory = () => {
    Alert.alert(
      'Borrar historial',
      `¿Borrar el historial de ${kind === 'origin' ? 'orígenes' : 'destinos'}?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Borrar',
          style: 'destructive',
          onPress: async () => {
            await clearHistory(kind);
            setHistory([]);
          },
        },
      ],
    );
  };

  // List composition:
  //  - "Mi ubicación actual" stays pinned on top when enabled.
  //  - With no query, we surface the per-kind history. First time it's
  //    empty so we show a friendly hint instead.
  //  - As soon as the user types ≥ 2 chars we switch to live Places
  //    autocomplete results.
  const trimmed = query.trim();
  const isSearching = trimmed.length >= 2;
  const items: ListItem[] = [];
  if (showCurrentLocation) items.push({ kind: 'currentLocation' });
  if (isSearching) {
    if (results.length > 0) {
      items.push({ kind: 'sectionHeader', label: 'Resultados' });
      results.forEach((p) => items.push({ kind: 'prediction', prediction: p }));
    } else if (!loading) {
      items.push({ kind: 'empty', label: 'Sin coincidencias. Prueba otro término.' });
    }
  } else if (history.length > 0) {
    items.push({
      kind: 'sectionHeader',
      label: kind === 'origin' ? 'Orígenes recientes' : 'Destinos recientes',
      action: { label: 'Borrar', onPress: handleClearHistory },
    });
    history.forEach((place) => items.push({ kind: 'history', place }));
  } else {
    items.push({
      kind: 'empty',
      label:
        kind === 'origin'
          ? 'Aún no tienes orígenes recientes. Busca una calle o lugar para empezar.'
          : 'Aún no tienes destinos recientes. Busca una calle o lugar para empezar.',
    });
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent={false}
      onRequestClose={onClose}
      presentationStyle="formSheet">
      <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]} edges={['top']}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}>
          <View style={styles.header}>
            <ThemedText type="subtitle" style={{ fontSize: 22, lineHeight: 28 }}>
              {title}
            </ThemedText>
            <Pressable
              onPress={onClose}
              style={({ pressed }) => [
                styles.closeBtn,
                { backgroundColor: theme.backgroundElement, opacity: pressed ? 0.7 : 1 },
              ]}>
              <ThemedText style={{ fontWeight: '700' }}>Cancelar</ThemedText>
            </Pressable>
          </View>

          <View
            style={[
              styles.searchRow,
              { backgroundColor: theme.backgroundElement, borderColor: theme.border },
            ]}>
            <View style={[styles.searchDot, { backgroundColor: Brand.primary }]} />
            <TextInput
              autoFocus
              placeholder="Busca una calle, lugar o dirección..."
              placeholderTextColor={theme.textMuted}
              value={query}
              onChangeText={setQuery}
              style={[styles.input, { color: theme.text }]}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
            />
            {loading && <ActivityIndicator color={Brand.primary} size="small" />}
          </View>

          <FlatList
            data={items}
            keyExtractor={keyForItem}
            contentContainerStyle={{ paddingHorizontal: Spacing.four, paddingBottom: Spacing.six }}
            keyboardShouldPersistTaps="handled"
            ItemSeparatorComponent={() => null}
            renderItem={({ item }) =>
              renderItem({
                item,
                theme,
                resolvingGps,
                fetchingDetails,
                onCurrentLocation: useCurrentLocation,
                onPrediction: handlePrediction,
                onHistory: handleHistoryPress,
              })
            }
            ListFooterComponent={
              isSearching && loading && results.length === 0 ? (
                <View style={{ paddingVertical: Spacing.three, alignItems: 'center' }}>
                  <ActivityIndicator color={Brand.primary} />
                </View>
              ) : null
            }
          />
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

function keyForItem(item: ListItem, index: number): string {
  switch (item.kind) {
    case 'currentLocation': return 'curr';
    case 'sectionHeader': return `section-${item.label}-${index}`;
    case 'history': return `hist-${item.place.id}-${index}`;
    case 'prediction': return `pred-${item.prediction.placeId}`;
    case 'empty': return `empty-${index}`;
  }
}

function renderItem({
  item,
  theme,
  resolvingGps,
  fetchingDetails,
  onCurrentLocation,
  onPrediction,
  onHistory,
}: {
  item: ListItem;
  theme: ReturnType<typeof useTheme>;
  resolvingGps: boolean;
  fetchingDetails: string | null;
  onCurrentLocation: () => void;
  onPrediction: (prediction: PlacePrediction) => void;
  onHistory: (place: Place) => void;
}) {
  if (item.kind === 'currentLocation') {
    return (
      <Pressable
        onPress={onCurrentLocation}
        disabled={resolvingGps}
        style={({ pressed }) => [
          styles.currentLocItem,
          {
            backgroundColor: theme.backgroundElement,
            opacity: pressed ? 0.7 : 1,
            borderColor: Brand.accent,
          },
        ]}>
        <View style={[styles.currentLocIcon, { backgroundColor: Brand.accent }]}>
          {resolvingGps ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <View style={styles.gpsRing}>
              <View style={styles.gpsDot} />
            </View>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <ThemedText style={{ fontWeight: '700' }}>Mi ubicación actual</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {resolvingGps ? 'Detectando GPS...' : 'Usar mi posición actual del GPS'}
          </ThemedText>
        </View>
      </Pressable>
    );
  }

  if (item.kind === 'sectionHeader') {
    return (
      <View style={styles.sectionHeaderRow}>
        <ThemedText
          type="small"
          themeColor="textMuted"
          style={styles.sectionHeaderLabel}>
          {item.label}
        </ThemedText>
        {item.action && (
          <Pressable
            onPress={item.action.onPress}
            hitSlop={8}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
            <ThemedText type="small" style={{ color: Brand.primary, fontWeight: '700' }}>
              {item.action.label}
            </ThemedText>
          </Pressable>
        )}
      </View>
    );
  }

  if (item.kind === 'empty') {
    return (
      <ThemedText
        themeColor="textSecondary"
        style={{ paddingVertical: Spacing.three, textAlign: 'center' }}>
        {item.label}
      </ThemedText>
    );
  }

  if (item.kind === 'history') {
    return (
      <Pressable
        onPress={() => onHistory(item.place)}
        style={({ pressed }) => [styles.item, { opacity: pressed ? 0.65 : 1 }]}>
        <View style={[styles.itemIcon, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText style={{ fontSize: 16 }}>🕘</ThemedText>
        </View>
        <View style={{ flex: 1 }}>
          <ThemedText style={{ fontWeight: '600' }} numberOfLines={1}>
            {item.place.name}
          </ThemedText>
          {item.place.hint ? (
            <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
              {item.place.hint}
            </ThemedText>
          ) : null}
        </View>
      </Pressable>
    );
  }

  // prediction
  const { prediction } = item;
  const busy = fetchingDetails === prediction.placeId;
  return (
    <Pressable
      onPress={() => onPrediction(prediction)}
      disabled={busy}
      style={({ pressed }) => [styles.item, { opacity: pressed ? 0.65 : 1 }]}>
      <View style={[styles.itemIcon, { backgroundColor: theme.backgroundElement }]}>
        {busy ? (
          <ActivityIndicator color={Brand.primary} size="small" />
        ) : (
          <ThemedText style={{ fontSize: 18 }}>📍</ThemedText>
        )}
      </View>
      <View style={{ flex: 1 }}>
        <ThemedText style={{ fontWeight: '600' }} numberOfLines={1}>
          {prediction.mainText}
        </ThemedText>
        {prediction.secondaryText ? (
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {prediction.secondaryText}
          </ThemedText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  closeBtn: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.pill,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: Spacing.four,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    borderRadius: Radius.md,
    borderWidth: 1,
    gap: Spacing.three,
    marginBottom: Spacing.three,
  },
  searchDot: { width: 12, height: 12, borderRadius: 6 },
  input: { flex: 1, fontSize: 16, paddingVertical: 0 },
  currentLocItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
    gap: Spacing.three,
    borderRadius: Radius.md,
    borderWidth: 1,
    marginBottom: Spacing.two,
  },
  currentLocIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpsRing: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpsDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.three,
    gap: Spacing.three,
  },
  itemIcon: {
    width: 40,
    height: 40,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: Spacing.three,
    marginBottom: Spacing.two,
  },
  sectionHeaderLabel: {
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    fontWeight: '700',
  },
});
