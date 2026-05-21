import type { LatLng } from '@/data/types';

/**
 * Lightweight KML parser. We don't need to understand styles, icons or
 * placemarks — just the LineString that defines the route polyline.
 *
 * KML structure we care about:
 *   <Placemark>
 *     <LineString>
 *       <coordinates>
 *         lng1,lat1,alt1 lng2,lat2,alt2 lng3,lat3,alt3 ...
 *       </coordinates>
 *     </LineString>
 *   </Placemark>
 *
 * Notes:
 *  - KML uses lng,lat order (GeoJSON convention).
 *  - The altitude (3rd value) is optional and we ignore it.
 *  - Tuples are whitespace-separated (newlines OK).
 *  - We take the FIRST LineString found. Files with multiple lines (e.g.
 *    ida + vuelta as separate LineStrings) would need a different strategy.
 */

export type KmlParseResult = {
  /** Name of the KML document or the matched placemark, if available. */
  name?: string;
  /** Coordinates extracted from the first <LineString>. */
  points: LatLng[];
  /** True if at least one LineString was found. */
  found: boolean;
};

export function parseKml(raw: string): KmlParseResult {
  if (!raw) return { points: [], found: false };

  const name = extractFirstTagText(raw, 'name');

  // Pull every LineString and pick the one with the most points — the
  // "main" route. Smaller LineStrings in the same file are usually
  // accessory geometry.
  const lineStringMatches = matchAll(raw, /<LineString[^>]*>([\s\S]*?)<\/LineString>/g);
  if (lineStringMatches.length === 0) {
    return { name, points: [], found: false };
  }

  let bestPoints: LatLng[] = [];
  for (const block of lineStringMatches) {
    const coordsText = extractFirstTagText(block, 'coordinates');
    if (!coordsText) continue;
    const pts = parseCoordinatesText(coordsText);
    if (pts.length > bestPoints.length) bestPoints = pts;
  }

  return { name, points: bestPoints, found: bestPoints.length > 0 };
}

function parseCoordinatesText(text: string): LatLng[] {
  return text
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((triple) => {
      const parts = triple.split(',');
      const lng = Number(parts[0]);
      const lat = Number(parts[1]);
      return { latitude: lat, longitude: lng };
    })
    .filter(
      (p) =>
        Number.isFinite(p.latitude) &&
        Number.isFinite(p.longitude) &&
        Math.abs(p.latitude) <= 90 &&
        Math.abs(p.longitude) <= 180,
    );
}

function extractFirstTagText(src: string, tag: string): string | undefined {
  // Allows attributes on the opening tag; captures inner text incl. newlines.
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`);
  const m = src.match(re);
  return m ? m[1].trim() : undefined;
}

function matchAll(src: string, re: RegExp): string[] {
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    out.push(m[0]);
  }
  return out;
}

/**
 * Returns a PostGIS EWKT representation of the polyline ready to be
 * inserted into a geometry(LineString, 4326) column.
 * Coordinates are emitted in lng-lat order (PostGIS convention).
 */
export function polylineToEwkt(points: LatLng[]): string {
  if (points.length < 2) {
    throw new Error('Need at least 2 points to build a LineString');
  }
  const coords = points
    .map((p) => `${p.longitude.toFixed(6)} ${p.latitude.toFixed(6)}`)
    .join(', ');
  return `SRID=4326;LINESTRING(${coords})`;
}
