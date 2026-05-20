import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Shadows } from '@/constants/theme';

type Size = 'sm' | 'md' | 'lg';

export type BusVisualProps = {
  code: string;
  colorPrincipal: string;
  colorFranja: string;
  size?: Size;
  style?: StyleProp<ViewStyle>;
};

const sizeMap = {
  sm: { width: 44, height: 44, radius: Radius.sm, font: 12, stripe: 8 },
  md: { width: 56, height: 56, radius: Radius.md, font: 14, stripe: 10 },
  lg: { width: 76, height: 76, radius: Radius.lg, font: 18, stripe: 14 },
} as const;

function isLightColor(hex: string): boolean {
  const cleaned = hex.replace('#', '');
  const r = parseInt(cleaned.substring(0, 2), 16);
  const g = parseInt(cleaned.substring(2, 4), 16);
  const b = parseInt(cleaned.substring(4, 6), 16);
  // Perceived luminance
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6;
}

export function BusVisual({ code, colorPrincipal, colorFranja, size = 'md', style }: BusVisualProps) {
  const s = sizeMap[size];
  const labelColor = isLightColor(colorFranja) ? '#0F1623' : '#FFFFFF';

  return (
    <View
      style={[
        styles.base,
        {
          width: s.width,
          height: s.height,
          borderRadius: s.radius,
          backgroundColor: colorPrincipal,
        },
        Shadows.card,
        style,
      ]}>
      <View
        style={[
          styles.stripe,
          { height: s.stripe, backgroundColor: colorFranja },
        ]}>
        <ThemedText
          style={{
            color: labelColor,
            fontSize: s.font,
            fontWeight: '800',
            letterSpacing: 0.5,
          }}>
          {code}
        </ThemedText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
  },
  stripe: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
});
