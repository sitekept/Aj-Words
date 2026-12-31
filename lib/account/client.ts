// Firebase, loaded on demand: nothing of it is in the app's first load, and
// nothing is asked to Google before the student presses « Se connecter » (or
// opens the app already signed in). No static import of "firebase/*" here but
// types — a value import would put it back in the main bundle.

import type { FirebaseApp } from "firebase/app";
import type { User } from "firebase/auth";
import { APP_CHECK_SITE_KEY, FIREBASE_CONFIG } from "./firebase-config.ts";
import { MAX_FIRST_NAME } from "./model.ts";
import { withWindowOpen } from "./open-window.ts";
import type { AccountDb } from "./sync.ts";

export interface AccountUser {
  uid: string;
  firstName: string;
  /** From the Google session, for display only: never stored. */
  photoUrl: string | null;
  /**
   * Google's own id of the person, kept on the device only: it survives the
   * deletion of the Mila account, so the same person is recognized after it.
   */
  person: string;
}

export interface AccountClient {
  db: AccountDb;
  /** Called with the current user, then at each change; null once signed out. */
  onUser(listener: (user: AccountUser | null) => void): () => void;
  /** Opens Google's window. Rejects with an error `signInErrorKind` can read. */
  signIn(locale: string): Promise<AccountUser>;
  signOut(): Promise<void>;
  /**
   * Google's window again, if the sign-in is too old for Firebase to accept a
   * deletion (`force`: in any case). First thing after the press: later, the
   * browser blocks windows.
   */
  confirmIdentity(force?: boolean): Promise<void>;
  /**
   * Deletes the Firebase account (not the Google one). Rejects with an error
   * `needsRecentSignIn` recognizes when `confirmIdentity` is needed first.
   */
  deleteUser(): Promise<void>;
}

/** Firebase wants a sign-in of less than five minutes for a deletion. */
const RECENT_SIGN_IN_MS = 4 * 60 * 1000;

export const firstNameOf = (displayName: string | null | undefined): string =>
  (displayName ?? "")
    .trim()
    .split(/\s+/)[0]
    .slice(0, MAX_FIRST_NAME)
    // Never half of a character cut in two.
    .replace(/[\uD800-\uDBFF]$/, "");

const accountUser = (user: User): AccountUser => ({
  uid: user.uid,
  firstName: firstNameOf(user.displayName),
  photoUrl: user.photoURL,
  person: user.providerData.find(({ providerId }) => providerId === "google.com")?.uid ?? ""
});

/** `load`, run once; a failure (offline) is forgotten, so the next call tries again. */
const once = <T>(load: () => Promise<T>): (() => Promise<T>) => {
  let result: Promise<T> | null = null;
  return () => {
    result ??= load().catch((error) => {
      result = null;
      throw error;
    });
    return result;
  };
};

/**
 * The app of the Firebase project, shared by everything that uses Firebase
 * (the sync, the coach, the notifications, the dashboard). App Check is started
 * with it, and only when the maintainer has created its key.
 */
export const loadFirebaseApp = once(async (): Promise<FirebaseApp> => {
  const { getApp, getApps, initializeApp } = await import("firebase/app");
  const app = getApps().some(({ name }) => name === "[DEFAULT]")
    ? getApp()
    : initializeApp(FIREBASE_CONFIG);

  if (APP_CHECK_SITE_KEY) {
    try {
      const { initializeAppCheck, ReCaptchaEnterpriseProvider } = await import(
        "firebase/app-check"
      );
      initializeAppCheck(app, {
        provider: new ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY),
        isTokenAutoRefreshEnabled: true
      });
    } catch {
      // Only the coach needs it: the account must work without.
    }
  }
  return app;
});

/** Fetches the code from Mila's own address, starts nothing: Google is not reached. */
export const preloadAccountCode = (): void => {
  void Promise.all([
    import("firebase/app"),
    import("firebase/auth"),
    import("firebase/firestore/lite"),
    import("./firestore-db.ts"),
    APP_CHECK_SITE_KEY ? import("firebase/app-check") : null
  ]).catch(() => undefined);
};

export const loadAccountClient = once(async (): Promise<AccountClient> => {
  const [app, authModule, lite, { createFirestoreDb }] = await Promise.all([
    loadFirebaseApp(),
    import("firebase/auth"),
    import("firebase/firestore/lite"),
    import("./firestore-db.ts")
  ]);
  const auth = authModule.getAuth(app);

  const googleProvider = () => {
    const provider = new authModule.GoogleAuthProvider();
    // A shared phone: never sign in silently with whoever used it last.
    provider.setCustomParameters({ prompt: "select_account" });
    return provider;
  };

  const currentUser = (): User => {
    if (!auth.currentUser) {
      throw Object.assign(new Error("signed out"), { code: "auth/null-user" });
    }
    return auth.currentUser;
  };

  return {
    db: createFirestoreDb(app, lite),
    onUser: (listener) =>
      authModule.onAuthStateChanged(auth, (user) =>
        listener(user ? accountUser(user) : null)
      ),
    signIn: async (locale) => {
      auth.languageCode = locale;
      const { user } = await withWindowOpen(() =>
        authModule.signInWithPopup(auth, googleProvider())
      );
      return accountUser(user);
    },
    signOut: () => authModule.signOut(auth),
    confirmIdentity: async (force = false) => {
      const user = currentUser();
      const signedInAt = Date.parse(user.metadata.lastSignInTime ?? "");
      if (force || !(Date.now() - signedInAt < RECENT_SIGN_IN_MS)) {
        await withWindowOpen(() => authModule.reauthenticateWithPopup(user, googleProvider()));
      }
    },
    deleteUser: async () => authModule.deleteUser(currentUser())
  };
});
