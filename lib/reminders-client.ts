// This device's address for push messages, from Firebase Cloud Messaging.
// Loaded on demand (components/reminders/useReminder.ts), after the student
// said yes: nothing of it is in the app's first load.
//
// The address is the Firebase Installation ID (`register` + `onRegistered`):
// `getToken` is deprecated in the installed SDK. It goes in DeviceDoc.token, and
// the sending side names it `fid` (lib/send-daily.ts).

import type { FirebaseApp } from "firebase/app";
import { loadFirebaseApp } from "./account/client.ts";
import { WEB_PUSH_PUBLIC_KEY } from "./account/firebase-config.ts";

type MessagingModule = Pick<
  typeof import("firebase/messaging"),
  "getMessaging" | "isSupported" | "onRegistered" | "register" | "unregister"
>;

export interface ReminderClient {
  register(): Promise<string>;
  unregister(): Promise<void>;
}

export interface ReminderClientOptions {
  /** The app's own service worker, active. Rejects without one. */
  worker(): Promise<ServiceWorkerRegistration>;
  loadApp(): Promise<FirebaseApp>;
  loadMessaging(): Promise<MessagingModule>;
  timeoutMs?: number;
}

const WORKER_PATH = "/sw.js";
const TIMEOUT_MS = 30_000;

const withTimeout = async <T>(work: Promise<T>, ms: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error("timeout")), ms);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
};

export const createReminderClient = ({
  worker,
  loadApp,
  loadMessaging,
  timeoutMs = TIMEOUT_MS
}: ReminderClientOptions): ReminderClient => ({
  register: () =>
    withTimeout(
      (async () => {
        // First, so that without a worker (dev) nothing of Firebase is loaded.
        const serviceWorkerRegistration = await worker();
        const [app, fcm] = await Promise.all([loadApp(), loadMessaging()]);
        // Asked before getMessaging, whose own check fails outside any promise.
        if (!(await fcm.isSupported())) {
          throw new Error("unsupported");
        }
        const messaging = fcm.getMessaging(app);
        const subscribed = async () =>
          (await serviceWorkerRegistration.pushManager.getSubscription()) !== null;
        let stopListening: () => void = () => undefined;
        const ask = () =>
          new Promise<string>((resolve, reject) => {
            stopListening();
            stopListening = fcm.onRegistered(messaging, resolve);
            fcm
              .register(messaging, { vapidKey: WEB_PUSH_PUBLIC_KEY, serviceWorkerRegistration })
              .catch(reject);
          });
        try {
          const address = await ask();
          if (await subscribed()) {
            return address;
          }
          // For a week the SDK answers from its own memory, even when the
          // browser has dropped the subscription (a permission withdrawn, then
          // given back): the reminder would look on and never come.
          await fcm.unregister(messaging);
          const renewed = await ask();
          if (!(await subscribed())) {
            throw new Error("no push subscription");
          }
          return renewed;
        } finally {
          stopListening();
        }
      })(),
      timeoutMs
    ),

  unregister: () =>
    withTimeout(
      (async () => {
        const registration = await worker();
        const [app, fcm] = await Promise.all([loadApp(), loadMessaging()]);
        if (!(await fcm.isSupported())) {
          return;
        }
        await fcm.unregister(fcm.getMessaging(app));
        await (await registration.pushManager.getSubscription())?.unsubscribe();
      })(),
      timeoutMs
    )
});

/**
 * The worker VocabularyApp registers, never one of ours: `ready` alone would
 * wait for ever where there is none (dev, or a browser that refused it).
 */
const milaWorker = async (): Promise<ServiceWorkerRegistration> => {
  if (!(await navigator.serviceWorker.getRegistration("/"))) {
    throw new Error("no service worker");
  }
  const registration = await navigator.serviceWorker.ready;
  if (new URL(registration.active?.scriptURL ?? "/", location.origin).pathname !== WORKER_PATH) {
    throw new Error("another service worker");
  }
  return registration;
};

export const reminderClient: ReminderClient = createReminderClient({
  worker: milaWorker,
  loadApp: loadFirebaseApp,
  loadMessaging: () => import("firebase/messaging")
});
