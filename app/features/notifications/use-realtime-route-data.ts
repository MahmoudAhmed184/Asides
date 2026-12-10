import { useEffect, useRef, useState } from "react";
import { useFetcher } from "react-router";

import {
  broadcastNotificationSync,
  subscribeRealtimeNotificationSignals,
} from "~/features/notifications/realtime-client";

const REALTIME_ROUTE_REFRESH_DEBOUNCE_MILLISECONDS = 120;

export function useRealtimeRouteData<TData>({
  enabled = true,
  href,
  loaderData,
}: {
  enabled?: boolean | undefined;
  href: string;
  loaderData: TData;
}): TData {
  const fetcher = useFetcher<TData>();
  const fetcherData = fetcher.data as TData | undefined;
  const [synced, setSynced] = useState<
    | {
        baseLoaderData: TData;
        data: TData;
      }
    | undefined
  >(undefined);
  const loadRef = useRef(fetcher.load);
  const stateRef = useRef(fetcher.state);
  const pendingRefreshRef = useRef(false);
  const debounceTimerRef = useRef<number | undefined>(undefined);

  if (fetcherData !== undefined && synced?.data !== fetcherData) {
    setSynced({
      baseLoaderData: loaderData,
      data: fetcherData,
    });
  }

  useEffect(() => {
    loadRef.current = fetcher.load;
    stateRef.current = fetcher.state;
  }, [fetcher.load, fetcher.state]);

  useEffect(() => {
    if (
      enabled &&
      fetcher.state === "idle" &&
      pendingRefreshRef.current &&
      typeof document !== "undefined" &&
      document.visibilityState === "visible"
    ) {
      pendingRefreshRef.current = false;
      void loadRef.current(href);
    }
  }, [enabled, fetcher.state, href]);

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const triggerRefresh = () => {
      if (debounceTimerRef.current !== undefined) {
        window.clearTimeout(debounceTimerRef.current);
      }

      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = undefined;

        if (stateRef.current !== "idle") {
          pendingRefreshRef.current = true;
          return;
        }

        void loadRef.current(href);
      }, REALTIME_ROUTE_REFRESH_DEBOUNCE_MILLISECONDS);
    };

    const unsubscribe = subscribeRealtimeNotificationSignals(() => {
      triggerRefresh();
    });

    return () => {
      unsubscribe();
      if (debounceTimerRef.current !== undefined) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = undefined;
      }
    };
  }, [enabled, href]);

  return synced?.baseLoaderData === loaderData ? synced.data : loaderData;
}

export function useBroadcastSyncOnSuccess(
  trigger: unknown,
  isSuccess: boolean,
) {
  const lastSyncedTriggerRef = useRef<unknown>(undefined);

  useEffect(() => {
    if (
      trigger !== undefined &&
      isSuccess &&
      trigger !== lastSyncedTriggerRef.current
    ) {
      lastSyncedTriggerRef.current = trigger;
      broadcastNotificationSync();
    }
  }, [isSuccess, trigger]);
}
