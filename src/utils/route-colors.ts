import type { CombiRoute } from '@/data/types';

function relativeLuminance(hex: string): number {
  const c = hex.replace('#', '');
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

/**
 * Returns the route's most visible identity color — the darker of body
 * vs. stripe. We draw the route polyline in this color so a "white with
 * blue stripe" combi (L-3) renders as blue, and a "teal with white stripe"
 * combi (L-8) renders as teal. Light franjas would be invisible against
 * the light map background otherwise.
 */
export function pickRouteAccentColor(
  route: Pick<CombiRoute, 'colorPrincipal' | 'colorFranja'>,
): string {
  return relativeLuminance(route.colorPrincipal) < relativeLuminance(route.colorFranja)
    ? route.colorPrincipal
    : route.colorFranja;
}

/** Returns either dark or white, whichever contrasts best with the given hex. */
export function contrastTextOn(hex: string): string {
  return relativeLuminance(hex) > 0.6 ? '#0F1623' : '#FFFFFF';
}
