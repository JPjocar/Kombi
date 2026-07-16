import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View, useColorScheme, type StyleProp, type ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { AREQUIPA_CENTER } from '@/constants/theme';
import type { LatLng } from '@/data/types';

import { buildMapHtml } from './map-html';

export type KombiMarker = {
  id: string;
  location: LatLng;
  type?: 'origin' | 'destination' | 'stop' | 'bus' | 'pin' | 'terminus';
  color?: string;
  /** For bus markers — the painted stripe color. */
  stripeColor?: string;
  /** Short text rendered inside the marker (e.g. bus code). */
  label?: string;
  labelColor?: string;
  active?: boolean;
  /**
   * For terminus markers:
   *   start → INICIO (start of a linear route)
   *   end   → FINAL (end of a linear route)
   *   loop  → TERMINAL (single start/end of a closed-loop route)
   */
  endpoint?: 'start' | 'end' | 'loop';
};

export type CenterPinConfig = {
  visible: boolean;
  color?: string;
  /** Single character drawn inside the pin (e.g. "A" or "B"). */
  label?: string;
};

export type MapPadding = {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
};

export type KombiMapHandle = {
  fitTo: (points: LatLng[], padding?: [number, number] | MapPadding) => void;
  setView: (center: LatLng, zoom?: number) => void;
  animateMarker: (id: string, to: LatLng, durationMs: number) => void;
  /** Instant snap to a new location — cancels any pending animation. */
  setMarkerPosition: (id: string, location: LatLng) => void;
  upsertMarker: (marker: KombiMarker) => void;
  removeMarker: (id: string) => void;
  /**
   * Adds or replaces an additional polyline alongside the declarative
   * `polyline` prop. Used by views that need to render multiple route
   * paths at once (e.g. the admin live map).
   *
   * `options`: `weight` (px), `opacity` (0..1), `dashed` (dotted style,
   * usado para previews), `zIndex`.
   */
  upsertPolyline: (
    id: string,
    points: LatLng[],
    color?: string,
    options?: {
      weight?: number;
      opacity?: number;
      dashed?: boolean;
      zIndex?: number;
    },
  ) => void;
  removePolyline: (id: string) => void;
  setCenterPin: (config: CenterPinConfig) => void;
  /**
   * Sets the visible-area inset used by `fitTo` / `setView` so the map's
   * effective center is computed against the un-occluded region.
   * Call this whenever UI chrome over the map changes height (sheet drag,
   * banners appearing, etc.).
   */
  setMapPadding: (padding: MapPadding) => void;
  fetchDirections: (waypoints: LatLng[]) => Promise<LatLng[] | null>;
};

export type KombiMapProps = {
  initialCenter?: LatLng;
  initialZoom?: number;
  userLocation?: LatLng | null;
  /** Declarative marker set — diffed against previous render. */
  markers?: KombiMarker[];
  polyline?: LatLng[] | null;
  polylineColor?: string;
  interactive?: boolean;
  centerPin?: CenterPinConfig;
  onMapPress?: (coord: LatLng) => void;
  onMarkerPress?: (id: string) => void;
  onIdle?: (center: LatLng, zoom: number) => void;
  onReady?: () => void;
  style?: StyleProp<ViewStyle>;
};

type Resolver = (path: LatLng[] | null) => void;

/**
 * Signature used by the diff layer to detect "meaningful" marker changes.
 * Buses move every animation tick; we exclude their position from the
 * signature so the diff doesn't fire `upsertMarker` (which would snap and
 * cancel the smooth `animateMarker` interpolation). Bus position updates
 * MUST go through `animateMarker`.
 */
function markerSignature(m: KombiMarker): string {
  if (m.type === 'bus') {
    const { location, ...rest } = m;
    void location;
    return JSON.stringify(rest);
  }
  return JSON.stringify(m);
}

export const KombiMap = forwardRef<KombiMapHandle, KombiMapProps>(function KombiMap(
  {
    initialCenter = AREQUIPA_CENTER,
    initialZoom = 14,
    userLocation,
    markers,
    polyline,
    polylineColor,
    interactive = true,
    centerPin,
    onMapPress,
    onMarkerPress,
    onIdle,
    onReady,
    style,
  },
  ref,
) {
  const webRef = useRef<WebView>(null);
  const [ready, setReady] = useState(false);
  const colorScheme = useColorScheme();

  // Queue of messages issued before the WebView's JS bridge is alive.
  // Flushed in-order once `ready` flips to true.
  const queueRef = useRef<object[]>([]);
  // Last marker set we sent to the WebView, used for diff-based syncing.
  const prevMarkersRef = useRef<Map<string, string>>(new Map());
  // Outstanding fetchDirections promises keyed by requestId.
  const resolversRef = useRef<Map<string, Resolver>>(new Map());
  const reqCounterRef = useRef(0);

  const html = useMemo(
    () => buildMapHtml({ initialCenter, initialZoom, isDark: colorScheme === 'dark' }),
    // Rebuild only on theme change — initial center/zoom are frozen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [colorScheme],
  );

  /** Send a message to the WebView, or queue it until ready. */
  const post = useCallback(
    (msg: object) => {
      if (!ready) {
        queueRef.current.push(msg);
        return;
      }
      if (!webRef.current) return;
      const json = JSON.stringify(msg);
      webRef.current.injectJavaScript(
        `window.handleMessage && window.handleMessage(${json}); true;`,
      );
    },
    [ready],
  );

  // Flush queued messages once the bridge becomes available.
  useEffect(() => {
    if (!ready || !webRef.current) return;
    const drained = queueRef.current;
    queueRef.current = [];
    drained.forEach((msg) => {
      const json = JSON.stringify(msg);
      webRef.current?.injectJavaScript(
        `window.handleMessage && window.handleMessage(${json}); true;`,
      );
    });
  }, [ready]);

  useImperativeHandle(
    ref,
    () => ({
      fitTo(points, padding) {
        post({ type: 'fitTo', points, padding });
      },
      setView(center, zoom) {
        post({ type: 'setView', center, zoom });
      },
      animateMarker(id, to, durationMs) {
        post({ type: 'animateMarker', id, to, durationMs });
      },
      setMarkerPosition(id, location) {
        post({ type: 'setMarkerPosition', id, location });
      },
      setMapPadding(padding) {
        post({ type: 'setPadding', padding });
      },
      upsertMarker(marker) {
        // Mark this id as imperatively-managed so the diff effect leaves it alone.
        prevMarkersRef.current.set(marker.id, '__imperative__');
        post({ type: 'upsertMarker', marker });
      },
      removeMarker(id) {
        prevMarkersRef.current.delete(id);
        post({ type: 'removeMarker', id });
      },
      upsertPolyline(id, points, color, options) {
        post({ type: 'upsertPolyline', id, points, color, options });
      },
      removePolyline(id) {
        post({ type: 'removePolyline', id });
      },
      setCenterPin(config) {
        post({
          type: 'setCenterPin',
          visible: config.visible,
          color: config.color,
          label: config.label,
        });
      },
      fetchDirections(waypoints) {
        return new Promise((resolve) => {
          const id = `dir-${++reqCounterRef.current}`;
          resolversRef.current.set(id, resolve);
          post({ type: 'computeDirections', requestId: id, waypoints });
        });
      },
    }),
    [post],
  );

  // Sync user location
  useEffect(() => {
    post({ type: 'setUser', location: userLocation ?? null });
  }, [userLocation, post]);

  // Diff-based marker sync — only sends upsert/remove for changed IDs.
  // Markers added via the imperative `upsertMarker` API are left untouched
  // because their stored signature is the special '__imperative__' sentinel.
  useEffect(() => {
    const next = new Map<string, string>();
    (markers ?? []).forEach((m) => {
      next.set(m.id, markerSignature(m));
    });
    const prev = prevMarkersRef.current;
    // Remove ids that are no longer in the declarative set AND weren't imperative.
    prev.forEach((sig, id) => {
      if (sig === '__imperative__') return;
      if (!next.has(id)) {
        post({ type: 'removeMarker', id });
      }
    });
    // Upsert added or changed ids.
    next.forEach((sig, id) => {
      const prevSig = prev.get(id);
      if (prevSig === sig) return;
      const marker = (markers ?? []).find((m) => m.id === id);
      if (marker) post({ type: 'upsertMarker', marker });
    });
    // Merge so imperative markers remain tracked.
    const merged = new Map<string, string>();
    prev.forEach((sig, id) => {
      if (sig === '__imperative__') merged.set(id, sig);
    });
    next.forEach((sig, id) => merged.set(id, sig));
    prevMarkersRef.current = merged;
  }, [markers, post]);

  useEffect(() => {
    post({ type: 'setPolyline', points: polyline ?? null, color: polylineColor });
  }, [polyline, polylineColor, post]);

  useEffect(() => {
    post({ type: 'setInteractive', enabled: interactive });
  }, [interactive, post]);

  useEffect(() => {
    post({
      type: 'setCenterPin',
      visible: !!centerPin?.visible,
      color: centerPin?.color,
      label: centerPin?.label,
    });
  }, [centerPin?.visible, centerPin?.color, centerPin?.label, post]);

  const handleMessage = useCallback(
    (event: WebViewMessageEvent) => {
      try {
        const data = JSON.parse(event.nativeEvent.data);
        if (data.type === 'ready') {
          setReady(true);
          onReady?.();
        } else if (data.type === 'press' && onMapPress) {
          onMapPress({ latitude: data.latitude, longitude: data.longitude });
        } else if (data.type === 'markerPress' && onMarkerPress) {
          onMarkerPress(data.id);
        } else if (data.type === 'idle' && onIdle) {
          onIdle({ latitude: data.latitude, longitude: data.longitude }, data.zoom);
        } else if (data.type === 'directions') {
          const resolver = resolversRef.current.get(data.requestId);
          if (resolver) {
            resolver(Array.isArray(data.path) ? data.path : null);
            resolversRef.current.delete(data.requestId);
          }
        }
      } catch {}
    },
    [onMapPress, onMarkerPress, onIdle, onReady],
  );

  return (
    <View style={[styles.container, style]}>
      <WebView
        ref={webRef}
        originWhitelist={['*']}
        source={{ html, baseUrl: 'https://kombi.local/' }}
        onMessage={handleMessage}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        androidLayerType="hardware"
        mixedContentMode="always"
        style={styles.web}
        containerStyle={styles.web}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden' },
  web: { flex: 1, backgroundColor: 'transparent' },
});
