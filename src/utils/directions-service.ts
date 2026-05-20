import type { LatLng } from '@/data/types';

/**
 * Direct HTTP client for the Google Directions API.
 *
 * We hit the REST endpoint instead of the JS SDK because:
 *   1. There's no HTTP Referer when fetching from React Native, so the
 *      request bypasses referrer restrictions that block the JS SDK
 *      when it runs inside a WebView (origin "kombi.local").
 *   2. We can pre-fetch routes at app start without needing the map
 *      WebView to be mounted.
 *   3. It's the same approach the popular `react-native-maps-directions`
 *      library uses internally.
 *
 * REQUIREMENTS on the Google Cloud project:
 *   - The "Directions API" service must be ENABLED.
 *   - The project must have BILLING enabled (Directions is a paid API
 *     covered by the $200 monthly free credit).
 *   - The API key must allow requests with no HTTP referrer, or be
 *     unrestricted. Restricting by IP address works too.
 */

/**
 * Dedicated key for the Directions HTTP endpoint. Keep it separate from
 * the Maps JS key so referrer restrictions don't conflict.
 */
const API_KEY = 'AIzaSyD0nnpD1OufRCp3CZ9psdN0AMjTSjOb87w';
const ENDPOINT = 'https://maps.googleapis.com/maps/api/directions/json';

export type DirectionsResult =
  | { ok: true; path: LatLng[] }
  | { ok: false; status: string; message?: string };

/**
 * Fetch a driving route that visits each waypoint in order.
 * Waypoints between origin and destination are passed with the
 * `via:` prefix so Directions sticks to streets but doesn't treat
 * them as stopovers (cleaner overview_polyline).
 */
export async function fetchDirectionsHttp(
  waypoints: LatLng[],
): Promise<DirectionsResult> {
  if (!waypoints || waypoints.length < 2) {
    return { ok: false, status: 'INVALID_INPUT' };
  }

  const fmt = (p: LatLng) => `${p.latitude.toFixed(6)},${p.longitude.toFixed(6)}`;
  const origin = fmt(waypoints[0]);
  const destination = fmt(waypoints[waypoints.length - 1]);

  // The Directions API caps waypoints; trim conservatively (the basic
  // plan allows up to 25, but `via:` waypoints count too).
  const middle = waypoints
    .slice(1, -1)
    .slice(0, 23)
    .map((p) => `via:${fmt(p)}`)
    .join('|');

  const params = new URLSearchParams({
    origin,
    destination,
    mode: 'driving',
    key: API_KEY,
  });
  if (middle) params.set('waypoints', middle);

  const url = `${ENDPOINT}?${params.toString()}`;

  // eslint-disable-next-line no-console
  console.log(`[Directions] fetching ${waypoints.length} waypoints (${origin} → ${destination})`);

  try {
    const res = await fetch(url);
    const data = await res.json();
    if (data.status !== 'OK') {
      // eslint-disable-next-line no-console
      console.warn(
        `[Directions] FAILED status=${data.status}`,
        data.error_message ?? '(no message)',
      );
      return { ok: false, status: data.status, message: data.error_message };
    }
    const encoded: string | undefined = data.routes?.[0]?.overview_polyline?.points;
    if (!encoded) {
      // eslint-disable-next-line no-console
      console.warn('[Directions] response had no overview_polyline');
      return { ok: false, status: 'NO_POLYLINE' };
    }
    const path = decodePolyline(encoded);
    // eslint-disable-next-line no-console
    console.log(`[Directions] OK — ${path.length} points`);
    return { ok: true, path };
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[Directions] network error', err);
    return { ok: false, status: 'NETWORK_ERROR' };
  }
}

/**
 * Snaps a free-floating coordinate to the nearest navigable road.
 *
 * Trick: ask Directions for a tiny route from the point to a decoy ~110m
 * away. The response's `start_location` is the snapped point — Google
 * already moves the request endpoints onto roads internally.
 *
 * Returns null if the call fails so the caller can fall back gracefully.
 */
export async function snapPointToRoad(point: LatLng): Promise<LatLng | null> {
  // Offset ~0.001° ≈ 110m. North-east avoids overlap with the same parcel.
  const decoy = {
    latitude: point.latitude + 0.001,
    longitude: point.longitude + 0.001,
  };
  const fmt = (p: LatLng) => `${p.latitude.toFixed(6)},${p.longitude.toFixed(6)}`;
  const params = new URLSearchParams({
    origin: fmt(point),
    destination: fmt(decoy),
    mode: 'driving',
    key: API_KEY,
  });
  const url = `${ENDPOINT}?${params.toString()}`;

  try {
    const res = await fetch(url);
    const data = await res.json();
    if (data.status !== 'OK') {
      // eslint-disable-next-line no-console
      console.warn('[Directions/snap] failed', data.status, data.error_message ?? '');
      return null;
    }
    const start = data.routes?.[0]?.legs?.[0]?.start_location;
    if (!start) return null;
    return { latitude: start.lat, longitude: start.lng };
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[Directions/snap] network error', err);
    return null;
  }
}

/**
 * Google's polyline encoding format (Algorithm Format).
 * Reference: https://developers.google.com/maps/documentation/utilities/polylinealgorithm
 */
export function decodePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  const len = encoded.length;
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < len) {
    let b: number;
    let shift = 0;
    let result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlat = result & 1 ? ~(result >> 1) : result >> 1;
    lat += dlat;

    shift = 0;
    result = 0;
    do {
      b = encoded.charCodeAt(index++) - 63;
      result |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20);
    const dlng = result & 1 ? ~(result >> 1) : result >> 1;
    lng += dlng;

    points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return points;
}
