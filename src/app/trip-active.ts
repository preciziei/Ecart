/** Whether a trip is running, without importing the store (the store pulls in the theme). */
let active = false;
const listeners = new Set<() => void>();

export function setTripActive(next: boolean): void {
  if (active === next) return;
  active = next;
  for (const listener of listeners) listener();
}

export function getTripActive(): boolean {
  return active;
}

export function subscribeTripActive(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
