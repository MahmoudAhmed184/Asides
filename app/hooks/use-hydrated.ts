import { useSyncExternalStore } from "react";

const emptySubscribe = () => () => undefined;

/**
 * Returns `true` after client hydration while returning `false` during SSR.
 */
export function useHydrated() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}
