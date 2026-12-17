import { useEffect, useRef } from "react";

type Handler = () => boolean;
const handlers: Handler[] = [];

/** Runs the most recently registered handler that returns true. Used by the Android back button. */
export function runBackHandlers(): boolean {
  for (let i = handlers.length - 1; i >= 0; i--) if (handlers[i]()) return true;
  return false;
}

/** Register a handler for the Android back button. Return true when it consumed the press. */
export function useBackHandler(fn: Handler): void {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const h: Handler = () => ref.current();
    handlers.push(h);
    return () => {
      const i = handlers.indexOf(h);
      if (i >= 0) handlers.splice(i, 1);
    };
  }, []);
}
