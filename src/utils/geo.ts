import type { LatLng } from '@/data/types';

const R = 6371000;

/** Haversine great-circle distance in meters. */
export function haversine(a: LatLng, b: LatLng): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);

  const s =
    Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.sqrt(s));
}

/** Linear interpolation between two coordinates. */
export function lerpLatLng(a: LatLng, b: LatLng, t: number): LatLng {
  return {
    latitude: a.latitude + (b.latitude - a.latitude) * t,
    longitude: a.longitude + (b.longitude - a.longitude) * t,
  };
}

/** Cumulative distances (m) along an ordered list of coordinates. */
export function cumulativeDistances(points: LatLng[]): number[] {
  const acc: number[] = [0];
  for (let i = 1; i < points.length; i += 1) {
    acc.push(acc[i - 1] + haversine(points[i - 1], points[i]));
  }
  return acc;
}

/**
 * Returns the point at fraction `t` (0..1) along the polyline,
 * preserving real-world distance proportions.
 */
export function pointAlongPolyline(points: LatLng[], t: number): LatLng {
  if (points.length === 0) return { latitude: 0, longitude: 0 };
  if (points.length === 1 || t <= 0) return points[0];
  if (t >= 1) return points[points.length - 1];

  const cum = cumulativeDistances(points);
  const total = cum[cum.length - 1];
  const target = total * t;

  for (let i = 1; i < cum.length; i += 1) {
    if (cum[i] >= target) {
      const segLen = cum[i] - cum[i - 1];
      const local = segLen === 0 ? 0 : (target - cum[i - 1]) / segLen;
      return lerpLatLng(points[i - 1], points[i], local);
    }
  }
  return points[points.length - 1];
}

/**
 * Projects a point onto the line segment a–b using an equirectangular
 * approximation (accurate at city scale).
 */
export function projectOnSegment(p: LatLng, a: LatLng, b: LatLng): LatLng {
  const ax = a.longitude;
  const ay = a.latitude;
  const bx = b.longitude;
  const by = b.latitude;
  const px = p.longitude;
  const py = p.latitude;
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  return { latitude: ay + t * dy, longitude: ax + t * dx };
}

/**
 * Finds the closest point on a polyline (path) to the given point.
 * Returns null for empty paths. Distance is in meters.
 */
export function nearestPointOnPath(
  point: LatLng,
  path: LatLng[],
): { point: LatLng; distance: number } | null {
  if (!path || path.length === 0) return null;
  if (path.length === 1) {
    return { point: path[0], distance: haversine(point, path[0]) };
  }
  let bestPoint = path[0];
  let bestDist = haversine(point, path[0]);
  for (let i = 0; i < path.length - 1; i += 1) {
    const proj = projectOnSegment(point, path[i], path[i + 1]);
    const d = haversine(point, proj);
    if (d < bestDist) {
      bestDist = d;
      bestPoint = proj;
    }
  }
  return { point: bestPoint, distance: bestDist };
}

/**
 * Like nearestPointOnPath but also returns the *arc distance* of the
 * projected point along the polyline (cumulative metres from index 0).
 * Used by the route-matching algorithm to compute in-bus travel distance.
 *
 * `cum` must be cumulativeDistances(path). Passed in to avoid recomputing
 * it when this helper is called multiple times against the same polyline.
 */
export function nearestPointWithArc(
  point: LatLng,
  path: LatLng[],
  cum: number[],
): { point: LatLng; distance: number; arc: number } | null {
  if (!path || path.length === 0) return null;
  if (path.length === 1) {
    return { point: path[0], distance: haversine(point, path[0]), arc: 0 };
  }
  let bestPoint = path[0];
  let bestDist = haversine(point, path[0]);
  let bestArc = 0;
  for (let i = 0; i < path.length - 1; i += 1) {
    const a = path[i];
    const b = path[i + 1];
    // Inline projection to also capture t (interpolation parameter).
    const ax = a.longitude;
    const ay = a.latitude;
    const bx = b.longitude;
    const by = b.latitude;
    const px = point.longitude;
    const py = point.latitude;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    let t = lenSq === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const proj: LatLng = { latitude: ay + t * dy, longitude: ax + t * dx };
    const d = haversine(point, proj);
    if (d < bestDist) {
      bestDist = d;
      bestPoint = proj;
      const segLen = cum[i + 1] - cum[i];
      bestArc = cum[i] + t * segLen;
    }
  }
  return { point: bestPoint, distance: bestDist, arc: bestArc };
}

export function formatMeters(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

export function formatMinutes(min: number): string {
  if (min < 1) return '< 1 min';
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m > 0 ? `${h} h ${m} min` : `${h} h`;
}
