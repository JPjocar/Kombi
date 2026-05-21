import AsyncStorage from '@react-native-async-storage/async-storage';

import type { Place } from '@/data/types';

/**
 * Per-kind search history (origins ↔ destinations).
 *
 * Persisted in AsyncStorage so it survives app restarts. On web the
 * package falls back to localStorage automatically.
 *
 * The lists are kept short (MAX_ENTRIES) and de-duplicated by place id —
 * picking the same place again moves it to the top instead of adding
 * a duplicate. "current-location" is never stored: the live GPS entry
 * is always rendered separately and a frozen GPS coordinate from a
 * previous session would be misleading.
 */

const MAX_ENTRIES = 8;
const KEY_PREFIX = 'kombi.history';

export type HistoryKind = 'origin' | 'destination';

type HistoryEntry = Place & { /** Unix ms timestamp of the last selection. */ usedAt: number };

function storageKey(kind: HistoryKind): string {
  return `${KEY_PREFIX}.${kind}`;
}

export async function getHistory(kind: HistoryKind): Promise<HistoryEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(kind));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as HistoryEntry[];
    return Array.isArray(parsed) ? parsed.filter(isValidEntry) : [];
  } catch {
    return [];
  }
}

export async function addToHistory(kind: HistoryKind, place: Place): Promise<HistoryEntry[]> {
  if (place.id === 'current-location') return getHistory(kind);
  const current = await getHistory(kind);
  const entry: HistoryEntry = { ...place, usedAt: Date.now() };
  // Drop any prior entry with the same id (or with a "-refined" suffix that
  // points to the same underlying Google Places result) so the same place
  // never appears twice.
  const baseId = place.id.replace(/-refined$/, '');
  const filtered = current.filter((e) => e.id !== place.id && e.id.replace(/-refined$/, '') !== baseId);
  const next = [entry, ...filtered].slice(0, MAX_ENTRIES);
  try {
    await AsyncStorage.setItem(storageKey(kind), JSON.stringify(next));
  } catch {
    // Best-effort persistence; in-memory result is still returned.
  }
  return next;
}

export async function clearHistory(kind: HistoryKind): Promise<void> {
  try {
    await AsyncStorage.removeItem(storageKey(kind));
  } catch {
    // Ignore.
  }
}

function isValidEntry(e: unknown): e is HistoryEntry {
  if (!e || typeof e !== 'object') return false;
  const r = e as Record<string, unknown>;
  const loc = r.location as Record<string, unknown> | undefined;
  return (
    typeof r.id === 'string' &&
    typeof r.name === 'string' &&
    !!loc &&
    typeof loc.latitude === 'number' &&
    typeof loc.longitude === 'number'
  );
}
