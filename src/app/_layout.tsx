import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { useColorScheme } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

// Side-effect import: inyecta Inter + focus rings + reset + keyframes en
// web (pasajero + admin). En native Metro resuelve el stub .ts vacío.
import '@/lib/web-styles';

export default function RootLayout() {
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={isDark ? DarkTheme : DefaultTheme}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: isDark ? '#0B1020' : '#FFFFFF' },
            animation: 'slide_from_right',
          }}>
          <Stack.Screen
            name="index"
            options={{ title: 'Kombi — Combis en tiempo real de Arequipa' }}
          />
          <Stack.Screen
            name="route-options"
            options={{
              animation: 'slide_from_bottom',
              title: 'Opciones de ruta · Kombi',
            }}
          />
        </Stack>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
