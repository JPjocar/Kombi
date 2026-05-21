import { useSyncExternalStore } from 'react';

import type { LatLng, Place } from '@/data/types';

type TripState = {
  origin: Place | null;
  destination: Place | null;
  userLocation: LatLng | null;
};

let state: TripState = {
  origin: null,
  destination: null,
  userLocation: null,
};

const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export const tripStore = {
  get(): TripState {
    return state;
  },
  setOrigin(origin: Place | null) {
    state = { ...state, origin };
    emit();
  },
  setDestination(destination: Place | null) {
    state = { ...state, destination };
    emit();
  },
  setUserLocation(userLocation: LatLng | null) {
    state = { ...state, userLocation };
    emit();
  },
  reset() {
    state = { origin: null, destination: null, userLocation: null };
    emit();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function useTripStore<T>(selector: (s: TripState) => T): T {
  return useSyncExternalStore(
    tripStore.subscribe,
    () => selector(tripStore.get()),
    () => selector(tripStore.get()),
  );
}
