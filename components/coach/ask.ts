// One question to the coach, from the tap to what the student may read.
// Loaded by import() at the first tap on « Demander au coach », so a student who never
// asks downloads none of it. Firebase itself only comes with a live call
// (lib/coach/client.ts).

import {
  askCoach,
  createLiveTransport,
  createMockTransport,
  readMockScenario,
  type CoachOutcome,
  type CoachTransport
} from "@/lib/coach/client";
import type { CoachRequest } from "@/lib/coach/prompt";
import { giveCoachConsent, type CoachStore } from "@/lib/coach/store";
import { localDay } from "@/lib/account/day-counter";
import { COACH_MODE } from "@/lib/features";

const deviceStore = (): CoachStore | null => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};

// Kept from one question to the next: the live one starts App Check once.
let transport: CoachTransport | null = null;
const coachTransport = (): CoachTransport =>
  (transport ??=
    COACH_MODE === "live"
      ? createLiveTransport()
      : createMockTransport({ scenario: () => readMockScenario(deviceStore()) }));

/** `onSend`: called when a call really leaves, not for a kept explanation. */
export const ask = (
  request: CoachRequest,
  typed: boolean,
  owner: string,
  onSend: () => void
): Promise<CoachOutcome> => {
  const { simulated, send } = coachTransport();
  return askCoach(request, typed, {
    transport: {
      simulated,
      send: (...call) => {
        onSend();
        return send(...call);
      }
    },
    store: deviceStore(),
    owner,
    today: localDay(new Date())
  });
};

/** The student has accepted (lib/agreement.ts). False: not kept, so nothing is sent. */
export const agree = (owner: string): boolean =>
  giveCoachConsent(
    deviceStore(),
    owner,
    { google: true, adult: true },
    new Date().toISOString()
  );
