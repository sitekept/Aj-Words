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
  readDeviceId,
  readQueue,
  shouldReopen,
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

// A 4xx other than 408 (timeout) and 429 (rate limit) will never be accepted:
// the batch is dropped, or one bad row would block the queue forever.
const isRejected = (status: number): boolean =>
  status >= 400 && status < 500 && status !== 408 && status !== 429;

/** `queue` without the events of `sent` (each removed once, by content). */
const withoutSent = (queue: UsageEvent[], sent: UsageEvent[]): UsageEvent[] => {
  const pending = new Map<string, number>();
  for (const event of sent) {
    const key = JSON.stringify(event);
    pending.set(key, (pending.get(key) ?? 0) + 1);
  }
  return queue.filter((event) => {
    const key = JSON.stringify(event);
    const count = pending.get(key) ?? 0;
    if (count > 0) {
      pending.set(key, count - 1);
      return false;
    }
    return true;
  });
};

export const useUsageTracking = (
  locale: Locale | null,
  ready: boolean
): UsageTracking => {
  const localeRef = useRef<Locale | null>(locale);
  const trackerRef = useRef<ReturnType<typeof createRunTracker> | null>(null);
  const deviceRef = useRef<string | null>(null);
  // The queue when storage is unavailable (blocked, private mode).
  const memoryQueueRef = useRef<UsageEvent[]>([]);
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

    const load = (): UsageEvent[] => {
      const store = getStore();
      return store ? readQueue(store) : memoryQueueRef.current;
    };

    const save = (queue: UsageEvent[]) => {
      const store = getStore();
      if (store) {
        writeQueue(store, queue);
      } else {
        memoryQueueRef.current = queue;
      }
    };

    const flush = () => {
      if (typeof window === "undefined" || inFlightRef.current) {
        return;
      }
      const batch = load();
      if (batch.length === 0) {
        return;
      }
      inFlightRef.current = true;
      let sent = false;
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
            if (response.ok || isRejected(response.status)) {
              save(withoutSent(load(), batch));
              sent = response.ok;
            }
          })
          .catch(() => undefined)
          .finally(() => {
            inFlightRef.current = false;
            // Events queued while this batch was in flight go next.
            if (sent && load().length > 0) {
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
