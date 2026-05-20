import type { CombiRoute, LatLng } from './types';

/**
 * Builds a fallback polyline by linearly interpolating between stops.
 * Only used until the Directions API populates the real geometry.
 */
function buildPolyline(stops: LatLng[], stepsBetween = 6): LatLng[] {
  const out: LatLng[] = [];
  for (let i = 0; i < stops.length - 1; i += 1) {
    const a = stops[i];
    const b = stops[i + 1];
    for (let s = 0; s < stepsBetween; s += 1) {
      const t = s / stepsBetween;
      out.push({
        latitude: a.latitude + (b.latitude - a.latitude) * t,
        longitude: a.longitude + (b.longitude - a.longitude) * t,
      });
    }
  }
  out.push(stops[stops.length - 1]);
  return out;
}

/**
 * Three real-world combi lines operating in Arequipa.
 *
 *   L-3 : Socabaya → Centro → Cayma (NE–SW axis)
 *   L-14: Mariano Melgar → Centro → Tiabaya (E–W axis)
 *   L-8 : Cono Norte / Cerro Colorado → Centro → Paucarpata
 *
 * IMPORTANT: each route exposes `corridorWaypoints` — a sparse, road-aligned
 * list of ~4 anchor points used to query Directions API. Using all paraderos
 * as waypoints produces "branches" when paraderos sit off the actual driving
 * road; the sparse corridor lets Google pick the optimal continuous path
 * through real streets. The full `paraderos` list is still used for the
 * timeline UI, route matching, and ETA computation.
 */
export const COMBI_ROUTES: CombiRoute[] = [
  (() => {
    const paraderos = [
      {
        id: 'l3-1',
        name: 'Plaza Socabaya',
        location: { latitude: -16.4524, longitude: -71.534 },
      },
      {
        id: 'l3-2',
        name: 'Av. Andrés A. Cáceres',
        location: { latitude: -16.4264, longitude: -71.5237 },
      },
      {
        id: 'l3-3',
        name: 'Hospital Honorio Delgado',
        location: { latitude: -16.4067, longitude: -71.5278 },
      },
      {
        id: 'l3-4',
        name: 'Av. Goyeneche',
        location: { latitude: -16.4022, longitude: -71.5285 },
      },
      {
        id: 'l3-5',
        name: 'Plaza de Armas',
        location: { latitude: -16.3989, longitude: -71.5358 },
      },
      {
        id: 'l3-6',
        name: 'Puente Grau',
        location: { latitude: -16.3935, longitude: -71.541 },
      },
      {
        id: 'l3-7',
        name: 'Av. Ejército',
        location: { latitude: -16.389, longitude: -71.555 },
      },
      {
        id: 'l3-8',
        name: 'Plaza Cayma',
        location: { latitude: -16.38, longitude: -71.5654 },
      },
    ];
    return {
      id: 'route-l3',
      code: 'L-3',
      name: 'Socabaya – Cayma',
      operator: 'Cooperativa Soyuz Arequipa',
      colorPrincipal: '#FFFFFF',
      colorFranja: '#1E5AE6',
      fare: 1.5,
      paraderos,
      // Sparse corridor — sticks to Av. A.A. Cáceres → Av. Goyeneche → Centro
      // → Puente Grau → Av. Ejército → Cayma without forcing detours.
      corridorWaypoints: [
        { latitude: -16.4524, longitude: -71.534 },   // Plaza Socabaya
        { latitude: -16.4264, longitude: -71.5237 },  // Av. A.A. Cáceres
        { latitude: -16.4022, longitude: -71.5285 },  // Av. Goyeneche
        { latitude: -16.3935, longitude: -71.541 },   // Puente Grau
        { latitude: -16.38, longitude: -71.5654 },    // Plaza Cayma
      ],
      polyline: buildPolyline(paraderos.map((p) => p.location)),
      avgSpeedKmh: 22,
    };
  })(),

  (() => {
    const paraderos = [
      {
        id: 'l14-1',
        name: 'Plaza Mariano Melgar',
        location: { latitude: -16.4134, longitude: -71.5045 },
      },
      {
        id: 'l14-2',
        name: 'Av. Mariscal Castilla',
        location: { latitude: -16.4108, longitude: -71.5163 },
      },
      {
        id: 'l14-3',
        name: 'Av. Goyeneche',
        location: { latitude: -16.4022, longitude: -71.5285 },
      },
      {
        id: 'l14-4',
        name: 'Plaza de Armas',
        location: { latitude: -16.3989, longitude: -71.5358 },
      },
      {
        id: 'l14-5',
        name: 'Av. La Marina',
        location: { latitude: -16.3939, longitude: -71.5436 },
      },
      {
        id: 'l14-6',
        name: 'Av. Parra',
        location: { latitude: -16.4096, longitude: -71.5527 },
      },
      {
        id: 'l14-7',
        name: 'Av. La Pampilla',
        location: { latitude: -16.421, longitude: -71.567 },
      },
      {
        id: 'l14-8',
        name: 'Plaza Tiabaya',
        location: { latitude: -16.4458, longitude: -71.5852 },
      },
    ];
    return {
      id: 'route-l14',
      code: 'L-14',
      name: 'Mariano Melgar – Tiabaya',
      operator: 'Empresa de Transportes Servis 14',
      colorPrincipal: '#E74C5E',
      colorFranja: '#F2C744',
      fare: 1.8,
      paraderos,
      corridorWaypoints: [
        { latitude: -16.4134, longitude: -71.5045 },  // Mariano Melgar
        { latitude: -16.4022, longitude: -71.5285 },  // Av. Goyeneche
        { latitude: -16.3989, longitude: -71.5358 },  // Plaza de Armas
        { latitude: -16.4096, longitude: -71.5527 },  // Av. Parra
        { latitude: -16.4458, longitude: -71.5852 },  // Plaza Tiabaya
      ],
      polyline: buildPolyline(paraderos.map((p) => p.location)),
      avgSpeedKmh: 24,
    };
  })(),

  (() => {
    const paraderos = [
      {
        id: 'l8-1',
        name: 'Zamácola — Cono Norte',
        location: { latitude: -16.3552, longitude: -71.58 },
      },
      {
        id: 'l8-2',
        name: 'Plaza Cerro Colorado',
        location: { latitude: -16.372, longitude: -71.5775 },
      },
      {
        id: 'l8-3',
        name: 'Av. Cayma',
        location: { latitude: -16.385, longitude: -71.5614 },
      },
      {
        id: 'l8-4',
        name: 'Av. La Marina',
        location: { latitude: -16.3939, longitude: -71.5436 },
      },
      {
        id: 'l8-5',
        name: 'Plaza de Armas',
        location: { latitude: -16.3989, longitude: -71.5358 },
      },
      {
        id: 'l8-6',
        name: 'Av. Salaverry',
        location: { latitude: -16.413, longitude: -71.519 },
      },
      {
        id: 'l8-7',
        name: 'Av. Porongoche — Mall Aventura',
        location: { latitude: -16.4239, longitude: -71.5048 },
      },
      {
        id: 'l8-8',
        name: 'Plaza Paucarpata',
        location: { latitude: -16.43, longitude: -71.501 },
      },
    ];
    return {
      id: 'route-l8',
      code: 'L-8',
      name: 'Cono Norte – Paucarpata',
      operator: 'Empresa de Transportes 8 SRL',
      colorPrincipal: '#2BC4B4',
      colorFranja: '#FFFFFF',
      fare: 2,
      paraderos,
      corridorWaypoints: [
        { latitude: -16.3552, longitude: -71.58 },    // Zamácola
        { latitude: -16.372, longitude: -71.5775 },   // Cerro Colorado
        { latitude: -16.3989, longitude: -71.5358 },  // Plaza de Armas
        { latitude: -16.4239, longitude: -71.5048 },  // Mall Aventura
        { latitude: -16.43, longitude: -71.501 },     // Plaza Paucarpata
      ],
      polyline: buildPolyline(paraderos.map((p) => p.location)),
      avgSpeedKmh: 26,
    };
  })(),
];
