// The real side of /tableau: Google sign-in, the reads of Firestore and of the
// Analytics Data API. Loaded by import() only once the page is open.
//
// The sign-in lives in its own Firebase app (« tableau »), so it never mixes
// with the student account of the same browser: entering or leaving here does
// not touch whose progress this device holds.

import { getApps, initializeApp } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type User
} from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  where
} from "firebase/firestore/lite";
import { FIREBASE_CONFIG } from "@/lib/account/firebase-config";
import type { DayDoc } from "@/lib/account/model";
import { withWindowOpen } from "@/lib/account/open-window";
import {
  ANALYTICS_SCOPE,
  audienceRequest,
  batchUrl,
  readAudience,
  readRealtime,
  realtimeRequest,
  realtimeUrl
} from "@/lib/dashboard/audience";
import { localDay, shiftDay } from "@/lib/dashboard/days";
import { mapLimited, OVERVIEW_DAYS } from "@/lib/dashboard/overview";
import { analyticsProblem, problemOf } from "@/lib/dashboard/problems";
import { readDay, readProfile, readReport } from "@/lib/dashboard/read";
import { ProblemError, type DashboardSource } from "./source";

const APP_NAME = "tableau";
// Ceilings of one opening. Every document read is billed.
const MAX_STUDENTS = 300;
const MAX_STUDENT_DAYS = 200;
/** The week of one student: one document a day and per device, ten devices. */
const MAX_WEEK_DAYS = 10 * OVERVIEW_DAYS;
const MAX_REPORTS = 20;
const PARALLEL = 10;

const app =
  getApps().find(({ name }) => name === APP_NAME) ?? initializeApp(FIREBASE_CONFIG, APP_NAME);
const auth = getAuth(app);
auth.languageCode = "fr";
const db = getFirestore(app);

// The right to read Analytics. In memory only: gone with the page.
let analyticsToken: string | null = null;

const guarded = async <T>(task: () => Promise<T>): Promise<T> => {
  try {
    return await task();
  } catch (error) {
    throw error instanceof ProblemError ? error : new ProblemError(problemOf(error));
  }
};

export type Account = Pick<User, "uid" | "email">;

export const watchAccount = (onChange: (account: Account | null) => void): (() => void) =>
  onAuthStateChanged(auth, onChange);

export const signIn = (): Promise<void> =>
  guarded(async () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    await withWindowOpen(() => signInWithPopup(auth, provider));
  });

export const leave = (): Promise<void> => {
  analyticsToken = null;
  return guarded(() => signOut(auth));
};

/** Has this account its document in `admins`? Only itself may read it. */
export const isAdmin = async (uid: string): Promise<boolean> => {
  try {
    return (await getDoc(doc(db, "admins", uid))).exists();
  } catch (error) {
    const problem = problemOf(error);
    if (problem === "refused") {
      return false;
    }
    throw new ProblemError(problem);
  }
};

const daysOf = async (request: ReturnType<typeof query>): Promise<DayDoc[]> =>
  (await getDocs(request)).docs.map((day) => readDay(day.data())).filter((day) => day !== null);

const askAnalytics = async (url: string, body: unknown): Promise<unknown> => {
  if (analyticsToken === null) {
    throw new ProblemError("expired");
  }
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${analyticsToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    if (response.status === 401) {
      analyticsToken = null;
    }
    throw new ProblemError(analyticsProblem(response.status));
  }
  return response.json();
};

export const liveSource: DashboardSource = {
  loadStudents: (today) =>
    guarded(async () => {
      const found = await getDocs(
        query(collection(db, "users"), orderBy("lastSeenAt", "desc"), limit(MAX_STUDENTS))
      );
      const profiles = found.docs.map((student) => readProfile(student.id, student.data()));
      const from = shiftDay(today, 1 - OVERVIEW_DAYS);
      // A student not seen since then has no day to read. One day of margin:
      // the device's clock and time zone are its own.
      const recent = profiles.filter(
        ({ lastSeenAt }) =>
          lastSeenAt === "" || localDay(new Date(lastSeenAt)) >= shiftDay(from, -1)
      );
      const days = await mapLimited(recent, PARALLEL, async ({ uid }) => {
        // Up to tomorrow, for a device ahead of this one. The rules cannot count
        // a student's documents nor date them: without both bounds, days made
        // up in the future would all be read, at every opening.
        const week = query(
          collection(db, "users", uid, "days"),
          where("date", ">=", from),
          where("date", "<=", shiftDay(today, 1)),
          orderBy("date", "desc"),
          limit(MAX_WEEK_DAYS)
        );
        return [uid, await daysOf(week)] as const;
      });
      return { profiles, days: new Map(days), partial: found.size === MAX_STUDENTS };
    }),

  loadStudent: (uid) =>
    guarded(async () => {
      const [days, reports] = await Promise.all([
        daysOf(
          query(
            collection(db, "users", uid, "days"),
            where("date", "<=", shiftDay(localDay(new Date()), 1)),
            orderBy("date", "desc"),
            limit(MAX_STUDENT_DAYS)
          )
        ),
        getDocs(
          query(
            collection(db, "users", uid, "reports"),
            orderBy("updatedAt", "desc"),
            limit(MAX_REPORTS)
          )
        )
      ]);
      return { days, reports: reports.docs.map((report) => readReport(report.id, report.data())) };
    }),

  allowAnalytics: () =>
    guarded(async () => {
      const user = auth.currentUser;
      if (user === null) {
        throw new ProblemError("refused");
      }
      const provider = new GoogleAuthProvider();
      provider.addScope(ANALYTICS_SCOPE);
      if (user.email !== null) {
        provider.setCustomParameters({ login_hint: user.email });
      }
      // The same account again, never a change of account.
      const result = await withWindowOpen(() => reauthenticateWithPopup(user, provider));
      analyticsToken = GoogleAuthProvider.credentialFromResult(result)?.accessToken ?? null;
      if (analyticsToken === null) {
        throw new ProblemError("expired");
      }
    }),

  loadAudience: (propertyId, today) =>
    guarded(async () => {
      const [reports, realtime] = await Promise.all([
        askAnalytics(batchUrl(propertyId), audienceRequest()),
        askAnalytics(realtimeUrl(propertyId), realtimeRequest())
      ]);
      return { audience: readAudience(reports, today), now: readRealtime(realtime) };
    })
};
