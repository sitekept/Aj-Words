import assert from "node:assert/strict";
import { test } from "node:test";
import { nextTrip, parseTrip, type Trip, type TripExercise } from "./sign-in-trip.ts";

const quiz: TripExercise = { kind: "list", listId: "amirnet-mots-1-v2", mode: "written" };
const here = { here: true, exercise: quiz };
/** The page just loaded: nothing on screen yet. */
const reloaded = { here: false, exercise: null };

test("a sign-in without a reload counts once and leaves the exercise alone", () => {
  const start = nextTrip(null, "signing-in", here);
  assert.deepEqual(start.trip, { exercise: quiz, counted: false });
  assert.equal(start.login, false);

  const done = nextTrip(start.trip, "signed-in", here);
  assert.deepEqual(done, { trip: null, login: true, resume: null });
  assert.equal(nextTrip(done.trip, "signed-in", here).login, false);
});

test("a sign-in that reloads at once is counted after the reload, and the series goes on", () => {
  const { trip } = nextTrip(null, "signing-in", here);
  assert.deepEqual(nextTrip(trip, "starting", reloaded), {
    trip: null,
    login: true,
    resume: quiz
  });
});

test("the question is counted before the reload, not twice", () => {
  const { trip } = nextTrip(null, "signing-in", here);
  const asked = nextTrip(trip, "asking", here);
  assert.equal(asked.login, true);
  assert.equal(nextTrip(asked.trip, "asking", here).login, false);
  assert.deepEqual(nextTrip(asked.trip, "starting", reloaded), {
    trip: null,
    login: false,
    resume: quiz
  });
});

test("an ordinary opening, already signed in, counts and resumes nothing", () => {
  assert.deepEqual(nextTrip(null, "starting", reloaded), {
    trip: null,
    login: false,
    resume: null
  });
});

test("a sign-in given up is forgotten", () => {
  const { trip } = nextTrip(null, "signing-in", here);
  assert.equal(nextTrip(trip, "signed-out", here).trip, null);
});

test("what the tab keeps is read back, anything else is nothing", () => {
  const trip: Trip = { exercise: quiz, counted: true };
  assert.deepEqual(parseTrip(JSON.stringify(trip)), trip);
  assert.deepEqual(parseTrip(JSON.stringify({ exercise: { kind: "daily" }, counted: false })), {
    exercise: { kind: "daily" },
    counted: false
  });
  assert.deepEqual(parseTrip('{"exercise":{"kind":"list","listId":4}}'), {
    exercise: null,
    counted: false
  });
  assert.equal(parseTrip(null), null);
  assert.equal(parseTrip("{"), null);
  assert.equal(parseTrip("3"), null);
});
