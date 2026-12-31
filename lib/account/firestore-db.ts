// The account's database (AccountDb, lib/account/sync.ts) over Firestore.
// Loaded only through lib/account/client.ts, with the rest of Firebase.
//
// The « lite » build on purpose: a third of the size, and no offline cache.
// With the cache, a missing document while offline reads as « deleted », and a
// write waits in memory instead of failing; here an answer always comes from
// the server, and everything unsent is in this app's own queue.

import type { FirebaseApp } from "firebase/app";
import type { ProfileDoc } from "./model.ts";
import type { AccountDb } from "./sync.ts";

type Lite = typeof import("firebase/firestore/lite");

/** A phone on a dead Wi-Fi never answers; what is cut is simply sent again. */
const TIMEOUT_MS = 30_000;
/** Firestore's own limit is 500 writes in a batch. */
const DELETE_BATCH = 300;

const withTimeout = async <T>(work: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(Object.assign(new Error("timeout"), { code: "deadline-exceeded" })),
          TIMEOUT_MS
        );
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
};

/** Firestore throws on a key set to undefined. */
const defined = <T extends object>(value: T): T =>
  Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined)
  ) as T;

export const createFirestoreDb = (app: FirebaseApp, lite: Lite): AccountDb => {
  const db = lite.getFirestore(app);
  const profileRef = (uid: string) => lite.doc(db, "users", uid);

  return {
    readProfile: (uid) =>
      withTimeout(
        lite
          .getDoc(profileRef(uid))
          .then((found) => (found.exists() ? (found.data() as ProfileDoc) : null))
      ),

    openProfile: (uid, profile) =>
      withTimeout(
        lite.runTransaction(db, async (transaction) => {
          const found = await transaction.get(profileRef(uid));
          if (found.exists()) {
            const { firstName, locale, lastSeenAt } = profile;
            transaction.update(profileRef(uid), { firstName, locale, lastSeenAt });
          } else {
            transaction.set(profileRef(uid), profile);
          }
        })
      ),

    // `update` and never `set(…, { merge: true })`, which would create it.
    updateProfile: (uid, patch) =>
      withTimeout(lite.updateDoc(profileRef(uid), defined({ ...patch }))),

    readProgress: (uid, since) => {
      const all = lite.collection(db, "users", uid, "progress");
      const wanted =
        since === null
          ? all
          : lite.query(
              all,
              lite.where("updatedAt", ">", lite.Timestamp.fromMillis(since)),
              lite.orderBy("updatedAt")
            );
      return withTimeout(
        lite.getDocs(wanted).then(({ docs }) =>
          docs.map((found) => {
            const { cards, updatedAt } = found.data();
            return {
              listId: found.id,
              cards,
              updatedAt: updatedAt instanceof lite.Timestamp ? updatedAt.toMillis() : 0
            };
          })
        )
      );
    },

    updateProgress: (uid, listId, update) => {
      const ref = lite.doc(db, "users", uid, "progress", listId);
      return withTimeout(
        lite.runTransaction(db, async (transaction) => {
          const found = await transaction.get(ref);
          const cards = update(found.exists() ? (found.data().cards ?? "") : null);
          if (cards !== null) {
            transaction.set(ref, { cards, updatedAt: lite.serverTimestamp() });
          }
        })
      );
    },

    writeDay: (uid, dayId, day) =>
      withTimeout(lite.setDoc(lite.doc(db, "users", uid, "days", dayId), day)),

    writeDevice: (uid, deviceId, device) =>
      withTimeout(lite.setDoc(lite.doc(db, "users", uid, "devices", deviceId), device)),

    deleteDevice: (uid, deviceId) =>
      withTimeout(lite.deleteDoc(lite.doc(db, "users", uid, "devices", deviceId))),

    writeReport: (uid, reportId, report) =>
      withTimeout(lite.setDoc(lite.doc(db, "users", uid, "reports", reportId), report)),

    clear: async (uid, name) => {
      for (;;) {
        const { docs } = await withTimeout(
          lite.getDocs(
            lite.query(lite.collection(db, "users", uid, name), lite.limit(DELETE_BATCH))
          )
        );
        if (docs.length === 0) {
          return;
        }
        const batch = lite.writeBatch(db);
        docs.forEach((found) => batch.delete(found.ref));
        await withTimeout(batch.commit());
      }
    },

    deleteProfile: (uid) => withTimeout(lite.deleteDoc(profileRef(uid)))
  };
};
