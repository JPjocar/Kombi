import * as Location from 'expo-location';
import React, { useMemo, useState } from 'react';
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
import { POPULAR_PLACES } from '@/data/places';
import type { Place } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';

export type DestinationPickerProps = {
  visible: boolean;
  title?: string;
  /** Show the "Current location" entry at the top. */
  showCurrentLocation?: boolean;
  onClose: () => void;
  onSelect: (place: Place) => void;
};

export function DestinationPicker({
  visible,
  title = '¿A dónde vamos?',
  showCurrentLocation = true,
  onClose,
  onSelect,
}: DestinationPickerProps) {
  const theme = useTheme();
  const [query, setQuery] = useState('');
  const [resolvingGps, setResolvingGps] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return POPULAR_PLACES;
    return POPULAR_PLACES.filter(
      (p) => p.name.toLowerCase().includes(q) || (p.hint ?? '').toLowerCase().includes(q),
    );
  }, [query]);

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
              placeholder="Busca un lugar, parque o centro..."
              placeholderTextColor={theme.textMuted}
              value={query}
              onChangeText={setQuery}
              style={[styles.input, { color: theme.text }]}
            />
          </View>

          <FlatList
            data={filtered}
            keyExtractor={(p) => p.id}
            contentContainerStyle={{ paddingHorizontal: Spacing.four, paddingBottom: Spacing.six }}
            keyboardShouldPersistTaps="handled"
            ItemSeparatorComponent={() => (
              <View style={[styles.separator, { backgroundColor: theme.border }]} />
            )}
            ListHeaderComponent={
              showCurrentLocation ? (
                <Pressable
                  onPress={useCurrentLocation}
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
              ) : null
            }
            ListEmptyComponent={() => (
              <ThemedText themeColor="textSecondary" style={{ paddingVertical: Spacing.four }}>
                No encontramos coincidencias.
              </ThemedText>
            )}
            renderItem={({ item }) => (
              <Pressable
                onPress={() => {
                  onSelect(item);
                  setQuery('');
                }}
                style={({ pressed }) => [styles.item, { opacity: pressed ? 0.65 : 1 }]}>
                <View style={[styles.itemIcon, { backgroundColor: theme.backgroundElement }]}>
                  <View style={[styles.pin, { borderColor: Brand.primary }]} />
                </View>
                <View style={{ flex: 1 }}>
                  <ThemedText style={{ fontWeight: '600' }}>{item.name}</ThemedText>
                  {item.hint ? (
                    <ThemedText type="small" themeColor="textSecondary">
                      {item.hint}
                    </ThemedText>
                  ) : null}
                </View>
              </Pressable>
            )}
          />
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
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
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 56 },
  currentLocItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
    gap: Spacing.three,
    borderRadius: Radius.md,
    borderWidth: 1,
    marginBottom: Spacing.three,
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
  pin: { width: 14, height: 14, borderRadius: 7, borderWidth: 3 },
});
