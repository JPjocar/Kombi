import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Brand, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Native (mobile) placeholder for the admin route creator.
 * The actual form lives in `new-route.web.tsx` and is only intended for
 * the web build — the bundler picks the right file per platform.
 */
export default function NewRouteAdminMobile() {
  const theme = useTheme();
  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.background }]}>
      <View style={styles.box}>
        <ThemedText type="subtitle" style={{ textAlign: 'center' }}>
          Formulario solo para web
        </ThemedText>
        <ThemedText
          themeColor="textSecondary"
          style={{ textAlign: 'center', marginTop: Spacing.three }}>
          Para crear nuevas rutas, abre la app en el navegador y entra a{'\n'}
          /admin/new-route.
        </ThemedText>
        <Pressable
          onPress={() => router.replace('/')}
          style={({ pressed }) => [
            styles.btn,
            { backgroundColor: Brand.primary, opacity: pressed ? 0.85 : 1 },
          ]}>
          <ThemedText style={{ color: '#fff', fontWeight: '800' }}>Volver al inicio</ThemedText>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
  box: { alignItems: 'center', gap: Spacing.three },
  btn: {
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderRadius: Radius.pill,
    marginTop: Spacing.four,
  },
});
