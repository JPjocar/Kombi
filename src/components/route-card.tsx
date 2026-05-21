import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BusVisual } from '@/components/bus-visual';
import { ThemedText } from '@/components/themed-text';
import { Brand, Radius, Shadows, Spacing } from '@/constants/theme';
import type { RouteMatch } from '@/data/types';
import { useTheme } from '@/hooks/use-theme';
import { formatMeters, formatMinutes } from '@/utils/geo';

export type RouteCardProps = {
  match: RouteMatch;
  selected?: boolean;
  onPress?: () => void;
};

export function RouteCard({ match, selected, onPress }: RouteCardProps) {
  const theme = useTheme();
  const { route } = match;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor: selected ? Brand.primary : theme.border,
          opacity: pressed ? 0.92 : 1,
        },
        selected && { borderWidth: 2 },
        Shadows.card,
      ]}>
      <View style={styles.headerRow}>
        <BusVisual
          code={route.code}
          colorPrincipal={route.colorPrincipal}
          colorFranja={route.colorFranja}
          size="md"
        />
        <View style={{ flex: 1, marginLeft: Spacing.three }}>
          <ThemedText style={{ fontWeight: '700', fontSize: 16 }} numberOfLines={1}>
            {route.name}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {route.operator} · S/ {route.fare.toFixed(2)}
          </ThemedText>
        </View>
        <View style={styles.etaBlock}>
          <ThemedText style={{ fontSize: 22, fontWeight: '800', color: Brand.primary }}>
            {Math.round(match.totalEtaMin)}
          </ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            min
          </ThemedText>
        </View>
      </View>

      <View style={[styles.divider, { backgroundColor: theme.border }]} />

      <View style={styles.timelineRow}>
        <Step
          icon="🚶"
          title="Camina al recorrido"
          detail={`${formatMeters(match.walkToBoardM)} hasta el punto más cercano`}
        />
        <Step
          icon="🚐"
          title={`Sube al ${route.code}`}
          detail={`${formatMinutes(match.busMin)} a bordo · ${formatMeters(match.inBusDistanceM)}`}
        />
        <Step
          icon="📍"
          title="Bájate cerca de tu destino"
          detail={`${formatMeters(match.walkFromExitM)} a pie hasta llegar`}
        />
      </View>

      <View style={[styles.footerRow, { borderTopColor: theme.border }]}>
        <View style={[styles.tag, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="small" themeColor="textSecondary">
            Espera ~ {Math.round(match.waitMin)} min
          </ThemedText>
        </View>
        <View style={[styles.tag, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText type="small" themeColor="textSecondary">
            Caminata total {formatMeters(match.walkToBoardM + match.walkFromExitM)}
          </ThemedText>
        </View>
        {route.isLoop && (
          <View
            style={[
              styles.tag,
              { backgroundColor: theme.backgroundElement, flexDirection: 'row', alignItems: 'center', gap: 4 },
            ]}>
            <ThemedText type="small" style={{ fontWeight: '700' }}>
              ↻ Ruta circular
            </ThemedText>
          </View>
        )}
      </View>
    </Pressable>
  );
}

function Step({ icon, title, detail }: { icon: string; title: string; detail: string }) {
  return (
    <View style={styles.step}>
      <ThemedText style={{ fontSize: 18 }}>{icon}</ThemedText>
      <View style={{ flex: 1 }}>
        <ThemedText style={{ fontWeight: '600' }}>{title}</ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          {detail}
        </ThemedText>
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  etaBlock: {
    alignItems: 'flex-end',
    minWidth: 56,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: Spacing.three,
  },
  timelineRow: {
    gap: Spacing.three,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  footerRow: {
    marginTop: Spacing.three,
    paddingTop: Spacing.three,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  tag: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    borderRadius: Radius.pill,
  },
});
