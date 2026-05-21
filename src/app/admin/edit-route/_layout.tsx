import { Stack } from 'expo-router';
import React from 'react';

export default function EditRouteLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'fade' }}>
      <Stack.Screen name="[id]" />
    </Stack>
  );
}
