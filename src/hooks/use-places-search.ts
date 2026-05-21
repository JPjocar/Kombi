import { useCallback, useEffect, useRef, useState } from 'react';

import {
  autocompletePlaces,
  generateSessionToken,
  type PlacePrediction,
} from '@/utils/places-service';

const DEBOUNCE_MS = 280;
const MIN_CHARS = 2;

export type PlacesSearchState = {
  results: PlacePrediction[];
  loading: boolean;
  /**
   * Current Places session token. Pass this to `getPlaceDetails` when
   * the user finally selects a result — that's what closes the billed
   * session.
   */
  sessionToken: string;
  /** Mint a new session token (call after a place has been picked). */
  resetSession: () => void;
};

/**
 * Debounced Places-autocomplete hook.
 *
 * - Waits DEBOUNCE_MS after the user stops typing before hitting the API.
 * - Cancels in-flight requests when the query changes again.
 * - Holds a single session token across keystrokes for billing efficiency.
 */
export function usePlacesSearch(query: string): PlacesSearchState {
  const [results, setResults] = useState<PlacePrediction[]>([]);
  const [loading, setLoading] = useState(false);
  const [sessionToken, setSessionToken] = useState(() => generateSessionToken());
  const sessionRef = useRef(sessionToken);
  sessionRef.current = sessionToken;

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < MIN_CHARS) {
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const r = await autocompletePlaces(trimmed, sessionRef.current, {
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setResults(r);
      setLoading(false);
    }, DEBOUNCE_MS);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [query]);

  const resetSession = useCallback(() => {
    setSessionToken(generateSessionToken());
  }, []);

  return { results, loading, sessionToken, resetSession };
}
