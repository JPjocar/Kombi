import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View, useColorScheme } from 'react-native';

import { AREQUIPA_CENTER } from '@/constants/theme';
import type { LatLng } from '@/data/types';

import { buildMapHtml } from './map-html';
import type { KombiMapHandle, KombiMapProps } from './kombi-map';

export type { KombiMapHandle, KombiMapProps, KombiMarker, CenterPinConfig, MapPadding } from './kombi-map';

type Resolver = (path: LatLng[] | null) => void;

function markerSignature(m: import('./kombi-map').KombiMarker): string {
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
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const [ready, setReady] = useState(false);
  const colorScheme = useColorScheme();
  const queueRef = useRef<object[]>([]);
  const prevMarkersRef = useRef<Map<string, string>>(new Map());
  const resolversRef = useRef<Map<string, Resolver>>(new Map());
  const reqCounterRef = useRef(0);

  const html = useMemo(
    () => buildMapHtml({ initialCenter, initialZoom, isDark: colorScheme === 'dark' }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [colorScheme],
  );

  const post = useCallback(
    (msg: object) => {
      if (!ready) {
        queueRef.current.push(msg);
        return;
      }
      const win = iframeRef.current?.contentWindow as (Window & {
        handleMessage?: (m: object) => void;
      }) | null;
      win?.handleMessage?.(msg);
    },
    [ready],
  );

  useEffect(() => {
    if (!ready) return;
    const win = iframeRef.current?.contentWindow as (Window & {
      handleMessage?: (m: object) => void;
    }) | null;
    if (!win?.handleMessage) return;
    const drained = queueRef.current;
    queueRef.current = [];
    drained.forEach((msg) => win.handleMessage?.(msg));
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
        return new Promise<LatLng[] | null>((resolve) => {
          const id = `dir-${++reqCounterRef.current}`;
          resolversRef.current.set(id, resolve);
          post({ type: 'computeDirections', requestId: id, waypoints });
        });
      },
    }),
    [post],
  );

  useEffect(() => {
    const win = iframeRef.current?.contentWindow as (Window & {
      ReactNativeWebView?: { postMessage: (s: string) => void };
    }) | null;
    if (!win) return;
    win.ReactNativeWebView = {
      postMessage: (str: string) => {
        try {
          const data = JSON.parse(str);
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
    };
  }, [html, onMapPress, onMarkerPress, onIdle, onReady]);

  useEffect(() => {
    post({ type: 'setUser', location: userLocation ?? null });
  }, [userLocation, post]);

  useEffect(() => {
    const next = new Map<string, string>();
    (markers ?? []).forEach((m) => next.set(m.id, markerSignature(m)));
    const prev = prevMarkersRef.current;
    prev.forEach((sig, id) => {
      if (sig === '__imperative__') return;
      if (!next.has(id)) post({ type: 'removeMarker', id });
    });
    next.forEach((sig, id) => {
      const prevSig = prev.get(id);
      if (prevSig === sig) return;
      const marker = (markers ?? []).find((m) => m.id === id);
      if (marker) post({ type: 'upsertMarker', marker });
    });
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

  return (
    <View style={[styles.container, style]}>
      <iframe
        ref={iframeRef}
        srcDoc={html}
        title="kombi-map"
        style={{ border: 0, width: '100%', height: '100%' }}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, overflow: 'hidden' },
});
