import React, { useEffect } from 'react';
import { StyleSheet, View, type ViewStyle, type StyleProp } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/**
 * Placeholder animado tipo "shimmer" para cuando se está cargando data
 * cuya forma final es conocida (p.ej. filas de una lista).
 *
 * Preferido sobre spinners porque:
 *  - Muestra la estructura que va a aparecer → menos "jump" al llenar.
 *  - Sensación de progreso (movimiento continuo) sin ser molesto.
 *  - Nielsen #1: visibility of system status a nivel de item, no de app.
 *
 * En web hereda `prefers-reduced-motion` desde web-styles.web.ts (la
 * animación se congela a 0.01ms para usuarios con sensibilidad).
 */

export type SkeletonProps = {
  /** Ancho fijo (px) o 'auto' para llenar el contenedor. */
  width?: number | string;
  height?: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
};

export function Skeleton({ width = '100%', height = 14, radius = 6, style }: SkeletonProps) {
  const theme = useTheme();
  const opacity = useSharedValue(0.4);

  useEffect(() => {
    opacity.value = withRepeat(
      withTiming(0.9, { duration: 900, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
  }, [opacity]);

  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      style={[
        {
          width: width as number,
          height,
          borderRadius: radius,
          backgroundColor: theme.backgroundElement,
        },
        animatedStyle,
        style,
      ]}
      accessible
      accessibilityLabel="Cargando…"
      accessibilityRole="progressbar"
    />
  );
}

/**
 * Skeleton para una tarjeta de ruta (RouteCard) — 3 líneas de texto
 * simuladas dentro del contenedor con la misma altura aproximada que la
 * card real. Reduce el "jump" visual cuando llegan los datos.
 */
export function RouteCardSkeleton() {
  const theme = useTheme();
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
        },
      ]}>
      <View style={styles.cardRow}>
        <Skeleton width={54} height={38} radius={Radius.md} />
        <View style={styles.cardTextCol}>
          <Skeleton width="70%" height={16} radius={4} />
          <Skeleton width="45%" height={12} radius={4} style={{ marginTop: 8 }} />
        </View>
        <Skeleton width={44} height={26} radius={13} />
      </View>
      <Skeleton height={1} radius={0} style={{ marginTop: Spacing.three }} />
      <View style={{ marginTop: Spacing.three, gap: Spacing.two }}>
        <Skeleton width="90%" height={12} radius={4} />
        <Skeleton width="80%" height={12} radius={4} />
        <Skeleton width="75%" height={12} radius={4} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.lg,
    padding: Spacing.three,
    borderWidth: 1,
    marginBottom: Spacing.three,
  },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  cardTextCol: { flex: 1 },
});
