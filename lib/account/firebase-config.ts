// The web app « Mila » of the Firebase project. These values are public by
// nature (every visitor's browser receives them): what protects the data is
// firestore.rules and the authorized domains, not this file. Never put a
// service-account key or any server key here: this repository is public.

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyC7KlXSBTqKN9-1--DGIGCayn77N5unexc",
  authDomain: "ajwordsmila.firebaseapp.com",
  projectId: "ajwordsmila",
  storageBucket: "ajwordsmila.firebasestorage.app",
  messagingSenderId: "809243181507",
  appId: "1:809243181507:web:5c88f25910d65372fabd76",
  measurementId: "G-9HHHCRSY2Q"
} as const;

/** Public half of the Web Push key pair (Cloud Messaging). */
export const WEB_PUSH_PUBLIC_KEY =
  "BGBNlmgvjGcXpS6NqUshyqhSEwpPCWk9NWQys29QYvsgc31IyvdsOEyTsjBbWC9XWk5rCcRvEU1CKBTaFSoZSfI";

/**
 * reCAPTCHA Enterprise site key of App Check (« Mila web App Check »): public,
 * like the rest, and accepted by Google only on the domains listed in the key.
 * next.config.ts hands it to the deployments; a local build gets none, since
 * localhost is not one of those domains.
 */
export const REGISTERED_APP_CHECK_KEY = "6LffS1UuAAAAAE04kwYUZXst6fYeJlgstAt2u2AW";

/** The key of this build. Empty: App Check is not started, no live coach. */
export const APP_CHECK_SITE_KEY = process.env.NEXT_PUBLIC_APP_CHECK_KEY ?? "";
