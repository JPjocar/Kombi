import type { LatLng } from '@/data/types';

/**
 * Thin client for the Google Places API (New).
 *
 * Endpoints used:
 *   POST https://places.googleapis.com/v1/places:autocomplete
 *   GET  https://places.googleapis.com/v1/places/{placeId}
 *
 * BILLING — Google charges per "session" (autocomplete + 1 details call).
 * A session token groups all autocomplete keystrokes that lead to one
 * place selection into a single billable Autocomplete session. Always
 * pass the same token across autocomplete calls until the user picks a
 * place; then mint a new token for the next search.
 *
 * BIAS — results are biased toward Arequipa (25 km circle) but not
 * strictly restricted, so users can still find places further away if
 * they really want.
 */

const API_KEY = 'AIzaSyD0nnpD1OufRCp3CZ9psdN0AMjTSjOb87w';
const AUTOCOMPLETE_URL = 'https://places.googleapis.com/v1/places:autocomplete';
const DETAILS_URL = 'https://places.googleapis.com/v1/places';

const AREQUIPA_CENTER = { latitude: -16.39889, longitude: -71.535 };
const BIAS_RADIUS_M = 25_000;

export type PlacePrediction = {
  placeId: string;
  /** Primary label (e.g. "Plaza de Armas Arequipa") */
  mainText: string;
  /** Sub-label (e.g. "Arequipa 04001, Peru") */
  secondaryText?: string;
  /** Full text — fallback when structured parts are missing */
  fullText: string;
};

export type PlaceDetails = {
  placeId: string;
  name: string;
  formattedAddress?: string;
  location: LatLng;
};

/**
 * Cryptographically light session token. The Places billing model
 * doesn't require a v4 UUID — any unique opaque string works.
 */
export function generateSessionToken(): string {
  const arr = new Array(32);
  for (let i = 0; i < arr.length; i += 1) {
    arr[i] = Math.floor(Math.random() * 16).toString(16);
  }
  return arr.join('');
}

export async function autocompletePlaces(
  query: string,
  sessionToken: string,
  options: { signal?: AbortSignal } = {},
): Promise<PlacePrediction[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  try {
    const res = await fetch(AUTOCOMPLETE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': API_KEY,
      },
      body: JSON.stringify({
        input: trimmed,
        sessionToken,
        languageCode: 'es',
        regionCode: 'PE',
        locationBias: {
          circle: {
            center: {
              latitude: AREQUIPA_CENTER.latitude,
              longitude: AREQUIPA_CENTER.longitude,
            },
            radius: BIAS_RADIUS_M,
          },
        },
      }),
      signal: options.signal,
    });
    if (!res.ok) {
      // eslint-disable-next-line no-console
      console.warn('[places] autocomplete', res.status, await safeText(res));
      return [];
    }
    const data = await res.json();
    const suggestions: unknown[] = Array.isArray(data?.suggestions) ? data.suggestions : [];
    return suggestions
      .map(toPrediction)
      .filter((p): p is PlacePrediction => p !== null);
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') return [];
    // eslint-disable-next-line no-console
    console.warn('[places] autocomplete network error', err);
    return [];
  }
}

export async function getPlaceDetails(
  placeId: string,
  sessionToken: string,
): Promise<PlaceDetails | null> {
  try {
    const url = `${DETAILS_URL}/${encodeURIComponent(placeId)}?sessionToken=${encodeURIComponent(sessionToken)}`;
    const res = await fetch(url, {
      headers: {
        'X-Goog-Api-Key': API_KEY,
        'X-Goog-FieldMask': 'id,displayName,formattedAddress,location',
      },
    });
    if (!res.ok) {
      // eslint-disable-next-line no-console
      console.warn('[places] details', res.status, await safeText(res));
      return null;
    }
    const data = await res.json();
    if (!data?.location || typeof data.location.latitude !== 'number') return null;
    return {
      placeId: data.id ?? placeId,
      name: data.displayName?.text ?? data.formattedAddress ?? 'Lugar seleccionado',
      formattedAddress: data.formattedAddress,
      location: {
        latitude: data.location.latitude,
        longitude: data.location.longitude,
      },
    };
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[places] details network error', err);
    return null;
  }
}

function toPrediction(s: unknown): PlacePrediction | null {
  const sug = s as { placePrediction?: any };
  const p = sug?.placePrediction;
  if (!p?.placeId) return null;
  return {
    placeId: p.placeId,
    mainText: p.structuredFormat?.mainText?.text ?? p.text?.text ?? '(sin nombre)',
    secondaryText: p.structuredFormat?.secondaryText?.text,
    fullText: p.text?.text ?? p.structuredFormat?.mainText?.text ?? '',
  };
}

async function safeText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return '';
  }
}
