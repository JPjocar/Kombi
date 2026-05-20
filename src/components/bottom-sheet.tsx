import React, { useEffect, useImperativeHandle, useMemo } from 'react';
import { Dimensions, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { Radius, Shadows } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export type BottomSheetHandle = {
  /** Snap to one of the configured indices. */
  snapTo: (index: number) => void;
};

export type BottomSheetProps = {
  /**
   * Ordered list of sheet heights in pixels, from smallest to largest.
   * Index 0 is the most collapsed snap point.
   */
  snapPoints: number[];
  initialIndex?: number;
  /** Notified whenever the user settles on a new snap point. */
  onSnapChange?: (index: number) => void;
  /** Extra padding added to the bottom (e.g. safe area). */
  bottomInset?: number;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children: React.ReactNode;
};

const SPRING = { damping: 22, stiffness: 200, mass: 0.7 } as const;

export const BottomSheet = React.forwardRef<BottomSheetHandle, BottomSheetProps>(function BottomSheet(
  {
    snapPoints,
    initialIndex = snapPoints.length - 1,
    onSnapChange,
    bottomInset = 0,
    style,
    contentStyle,
    children,
  },
  ref,
) {
  const theme = useTheme();
  const screenHeight = Dimensions.get('window').height;

  // Sort ascending so index 0 is the smallest (most collapsed)
  const points = useMemo(() => [...snapPoints].sort((a, b) => a - b), [snapPoints]);
  const maxHeight = points[points.length - 1];

  // translateY: how far the sheet is pushed DOWN from its fully-expanded state.
  // 0 = fully expanded, (maxHeight - smallest) = most collapsed.
  const translateY = useSharedValue(maxHeight - points[Math.min(initialIndex, points.length - 1)]);
  const startY = useSharedValue(0);

  const snapToIndex = (index: number) => {
    'worklet';
    const clamped = Math.max(0, Math.min(points.length - 1, index));
    const targetTy = maxHeight - points[clamped];
    translateY.value = withSpring(targetTy, SPRING);
    if (onSnapChange) runOnJS(onSnapChange)(clamped);
  };

  useImperativeHandle(ref, () => ({
    snapTo(index: number) {
      const clamped = Math.max(0, Math.min(points.length - 1, index));
      const targetTy = maxHeight - points[clamped];
      translateY.value = withSpring(targetTy, SPRING);
      onSnapChange?.(clamped);
    },
  }));

  useEffect(() => {
    // Re-sync when snapPoints change at runtime
    translateY.value = withSpring(
      maxHeight - points[Math.min(initialIndex, points.length - 1)],
      SPRING,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [maxHeight]);

  const pan = Gesture.Pan()
    .onStart(() => {
      startY.value = translateY.value;
    })
    .onUpdate((e) => {
      const next = startY.value + e.translationY;
      const min = 0;
      const max = maxHeight - points[0];
      translateY.value = Math.max(min, Math.min(max, next));
    })
    .onEnd((e) => {
      const projected = translateY.value + e.velocityY * 0.15;
      let bestIdx = 0;
      let bestDist = Number.POSITIVE_INFINITY;
      for (let i = 0; i < points.length; i += 1) {
        const ty = maxHeight - points[i];
        const d = Math.abs(projected - ty);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      snapToIndex(bestIdx);
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  return (
    <Animated.View
      style={[
        styles.root,
        {
          height: maxHeight + bottomInset,
          backgroundColor: theme.surface,
          borderColor: theme.border,
          maxHeight: screenHeight - 80,
        },
        Shadows.floating,
        style,
        animatedStyle,
      ]}
      pointerEvents="box-none">
      <GestureDetector gesture={pan}>
        <View style={styles.handleArea}>
          <View style={styles.grabber} />
        </View>
      </GestureDetector>
      <View style={[{ flex: 1, paddingBottom: bottomInset }, contentStyle]}>{children}</View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    borderTopWidth: 1,
    overflow: 'hidden',
  },
  handleArea: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 8,
  },
  grabber: {
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: '#D8DEEA',
  },
});
