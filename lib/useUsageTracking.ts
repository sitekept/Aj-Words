"use client";

// The browser side of the anonymous usage events (lib/usage-events.ts holds
// the pure logic): the env gate, the listeners, the `fetch` to PostgREST.
//
// Off (USAGE_ENDPOINT null: every local build, every test, preview
// deployments) the hook is inert: no storage key is read or written, no
// listener is added, nothing is sent. On, nothing is ever shown either: every
// storage and network failure is swallowed.

import { useEffect, useMemo, useRef } from "react";
import { APP_BUILD_LABEL } from "@/lib/app-version";
import type { Locale } from "@/lib/locale";
import { USAGE_ENDPOINT } from "@/lib/usage-config";
import {
  appendToQueue,
  createRunTracker,
  flushResult,
  readDeviceId,
  readQueue,
  shouldFlushAgain,
  shouldReopen,
  takeBatch,
  withoutSent,
  writeQueue,
  type KeyValueStore,
  type UsageEnded,
  type UsageEvent,
  type UsageExercise
} from "@/lib/usage-events";

export interface UsageTracking {
  startExercise(exercise: UsageExercise, resumed: boolean): void;
  endExercise(ended: UsageEnded): void;
}

type RunEvent = ReturnType<ReturnType<typeof createRunTracker>["start"]>[number];

const NO_TRACKING: UsageTracking = {
  startExercise: () => undefined,
  endExercise: () => undefined
};

const getStore = (): KeyValueStore | null => {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
};

const newDeviceId = (): string => {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
  } catch {
    // Fall through.
  }
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
};

export const useUsageTracking = (
  locale: Locale | null,
  ready: boolean
): UsageTracking => {
  const localeRef = useRef<Locale | null>(locale);
  const trackerRef = useRef<ReturnType<typeof createRunTracker> | null>(null);
  const deviceRef = useRef<string | null>(null);
  // The queue when storage is unavailable (blocked, private mode, full).
  const memoryQueueRef = useRef<UsageEvent[]>([]);
  // Once a write of the stored queue fails, the queue lives in memory for the
  // rest of the visit: the stale stored copy is never read again, or the
  // events it still holds would be posted over and over.
  const memoryOnlyRef = useRef(false);
  const inFlightRef = useRef(false);
  const openedRef = useRef(false);
  const hiddenAtRef = useRef<number | null>(null);

  useEffect(() => {
    localeRef.current = locale;
  }, [locale]);

  const tracking = useMemo<UsageTracking & { open(): void; flush(): void }>(() => {
    const endpoint = USAGE_ENDPOINT;
    if (!endpoint) {
      return { ...NO_TRACKING, open: () => undefined, flush: () => undefined };
    }

    const storeInUse = (): KeyValueStore | null =>
      memoryOnlyRef.current ? null : getStore();

    const load = (): UsageEvent[] => {
      const store = storeInUse();
      return store ? readQueue(store) : memoryQueueRef.current;
    };

    const save = (queue: UsageEvent[]) => {
      const store = storeInUse();
      if (store && writeQueue(store, queue)) {
        return;
      }
      if (store) {
        memoryOnlyRef.current = true;
      }
      memoryQueueRef.current = queue;
    };

    const flush = () => {
      if (typeof window === "undefined" || inFlightRef.current) {
        return;
      }
      const batch = takeBatch(load());
      if (batch.length === 0) {
        return;
      }
      inFlightRef.current = true;
      let again = false;
      try {
        fetch(endpoint.url, {
          method: "POST",
          keepalive: true,
          headers: {
            apikey: endpoint.key,
            Authorization: `Bearer ${endpoint.key}`,
            "Content-Type": "application/json",
            Prefer: "return=minimal"
          },
          body: JSON.stringify(batch)
        })
          .then((response) => {
            if (flushResult(response.status) === "kept") {
              return;
            }
            // Sent, or dropped for good: only those events leave the queue.
            const before = load();
            save(withoutSent(before, batch));
            again = shouldFlushAgain(before.length, load().length);
          })
          .catch(() => undefined)
          .finally(() => {
            inFlightRef.current = false;
            // The rest of a long queue, and events queued while this batch
            // was in flight, go next — never an unchanged queue again.
            if (again) {
              flush();
            }
          });
      } catch {
        inFlightRef.current = false;
      }
    };

    const emit = (events: RunEvent[] | [{ kind: "open" }]) => {
      const currentLocale = localeRef.current;
      if (typeof window === "undefined" || !currentLocale || events.length === 0) {
        return;
      }
      if (!deviceRef.current) {
        deviceRef.current = readDeviceId(getStore(), newDeviceId);
      }
      const at = new Date().toISOString();
      let queue = load();
      for (const event of events) {
        queue = appendToQueue(queue, {
          device: deviceRef.current,
          kind: event.kind,
          format: "format" in event ? event.format : null,
          locale: currentLocale,
          family: "family" in event ? event.family : null,
          list_id: "list_id" in event ? event.list_id : null,
          ended: "ended" in event ? event.ended : null,
          build: APP_BUILD_LABEL,
          at
        });
      }
      save(queue);
      flush();
    };

    const tracker = () => {
      if (!trackerRef.current) {
        trackerRef.current = createRunTracker();
      }
      return trackerRef.current;
    };

    return {
      startExercise: (exercise, resumed) => emit(tracker().start(exercise, resumed)),
      endExercise: (ended) => emit(tracker().end(ended)),
      open: () => emit([{ kind: "open" }]),
      flush
    };
  }, []);

  // `open` once the app is ready with a language (refs survive StrictMode's
  // double-invoked effects, so it is never sent twice).
  useEffect(() => {
    if (!USAGE_ENDPOINT || !ready || !locale || openedRef.current) {
      return;
    }
    openedRef.current = true;
    tracking.open();
  }, [ready, locale, tracking]);

  useEffect(() => {
    if (!USAGE_ENDPOINT) {
      return;
    }
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now();
        return;
      }
      const reopen = openedRef.current && shouldReopen(hiddenAtRef.current, Date.now());
      hiddenAtRef.current = null;
      if (reopen) {
        tracking.open();
      } else {
        tracking.flush();
      }
    };
    const onFlush = () => tracking.flush();

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("online", onFlush);
    window.addEventListener("pagehide", onFlush);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("online", onFlush);
      window.removeEventListener("pagehide", onFlush);
    };
  }, [tracking]);

  return useMemo(
    () => ({
      startExercise: tracking.startExercise,
      endExercise: tracking.endExercise
    }),
    [tracking]
  );
};
