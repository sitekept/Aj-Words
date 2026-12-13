import test from "node:test";
import assert from "node:assert/strict";
import { readQuizSession, writeQuizSession } from "./quiz-session-storage.ts";
import type { QuizSessionState } from "../types/vocabulary.ts";

// quiz-session-storage guards every access on `typeof window`, so give the
// node test runner an in-memory localStorage before exercising it.
const entries = new Map<string, string>();

(globalThis as { window?: unknown }).window = {
  localStorage: {
    getItem: (key: string) => (entries.has(key) ? (entries.get(key) as string) : null),
    setItem: (key: string, value: string) => {
      entries.set(key, value);
    },
    removeItem: (key: string) => {
      entries.delete(key);
    }
  }
};

const STORAGE_KEY = "ajwords.v1.quizSessions";

const baseSession: QuizSessionState = {
  attempts: [],
  feedback: null,
  index: 0,
  listId: "list-1",
  mode: "written",
  questions: [{ itemId: "item-1", type: "written" }],
  selectedAnswer: "",
  typedAnswer: "",
  updatedAt: "2026-07-20T00:00:00.000Z"
};

const seed = (session: Record<string, unknown>) => {
  entries.clear();
  entries.set(STORAGE_KEY, JSON.stringify({ "list-1:written": session }));
};

test("sessions saved before the direction field resume as forward", () => {
  seed({ ...baseSession });
  const session = readQuizSession("list-1", "written");
  assert.ok(session);
  assert.equal(session.direction, "forward");
});

test("a stored reverse direction is preserved", () => {
  seed({ ...baseSession, direction: "reverse" });
  assert.equal(readQuizSession("list-1", "written")?.direction, "reverse");
});

test("invalid direction values normalize to forward", () => {
  seed({ ...baseSession, direction: "backwards" });
  assert.equal(readQuizSession("list-1", "written")?.direction, "forward");

  seed({ ...baseSession, direction: 7 });
  assert.equal(readQuizSession("list-1", "written")?.direction, "forward");
});

test("writeQuizSession round-trips the direction", () => {
  entries.clear();
  writeQuizSession({ ...baseSession, direction: "reverse" });
  assert.equal(readQuizSession("list-1", "written")?.direction, "reverse");
});

test("sessions without a deadline (every pre-exam session) still load", () => {
  seed({ ...baseSession });
  const session = readQuizSession("list-1", "written");
  assert.ok(session);
  assert.equal("deadline" in session, false);
});

test("writeQuizSession round-trips an exam deadline", () => {
  entries.clear();
  const deadline = Date.UTC(2026, 11, 2, 10, 8, 0);
  writeQuizSession({ ...baseSession, mode: "exam", deadline });
  assert.equal(readQuizSession("list-1", "exam")?.deadline, deadline);
});

test("an invalid deadline is dropped rather than treated as expired", () => {
  for (const deadline of ["soon", -5, 0, Number.NaN, null]) {
    entries.clear();
    entries.set(
      STORAGE_KEY,
      JSON.stringify({ "list-1:exam": { ...baseSession, mode: "exam", deadline } })
    );
    const session = readQuizSession("list-1", "exam");
    assert.ok(session);
    assert.equal(session.deadline, undefined);
  }
});

test("a retry question keeps its flag across a reload; others stay unflagged", () => {
  seed({
    ...baseSession,
    questions: [
      { itemId: "item-1", type: "written" },
      { itemId: "item-1", type: "written", retry: true },
      { itemId: "item-2", type: "written", retry: "yes" }
    ]
  });
  const questions = readQuizSession("list-1", "written")?.questions ?? [];
  assert.equal(questions.length, 3);
  assert.equal(questions[1].retry, true);
  // Absent, not false, so sessions without retries keep their exact shape.
  assert.equal("retry" in questions[0], false);
  assert.equal("retry" in questions[2], false);
});

test("dontKnow survives on attempts and feedback; false/garbage is dropped", () => {
  const attempt = {
    itemId: "item-1",
    questionType: "written",
    prompt: "p",
    correctAnswer: "a",
    userAnswer: "",
    isCorrect: false
  };
  seed({
    ...baseSession,
    attempts: [
      { ...attempt, dontKnow: true },
      { ...attempt, dontKnow: false },
      { ...attempt, dontKnow: "true" },
      { ...attempt }
    ],
    feedback: { ...attempt, dontKnow: true }
  });
  const session = readQuizSession("list-1", "written");
  assert.ok(session);
  assert.equal(session.feedback?.dontKnow, true);
  assert.equal(session.attempts[0].dontKnow, true);
  for (const index of [1, 2, 3]) {
    assert.equal("dontKnow" in session.attempts[index], false);
  }
  entries.clear();
  writeQuizSession(session);
  assert.equal(readQuizSession("list-1", "written")?.feedback?.dontKnow, true);
});

test("a paused mock exam keeps the time left on its part", () => {
  writeQuizSession({ ...baseSession, deadline: Date.now() + 60_000, pausedRemaining: 42_500 });
  assert.equal(readQuizSession("list-1", "written")?.pausedRemaining, 42_500);
  writeQuizSession({ ...baseSession, pausedRemaining: -3 } as never);
  assert.equal(readQuizSession("list-1", "written")?.pausedRemaining, undefined);
});

// A change of language asks first when an exercise is in progress, then drops
// every session (lib/locale.ts, VocabularyApp).
test("hasQuizSessionInProgress sees a resumable session, a paused mock exam included", async () => {
  const { hasQuizSessionInProgress } = await import("./quiz-session-storage.ts");

  entries.clear();
  assert.equal(hasQuizSessionInProgress(), false);

  seed(baseSession as unknown as Record<string, unknown>);
  assert.equal(hasQuizSessionInProgress(), true);

  entries.clear();
  entries.set(
    STORAGE_KEY,
    JSON.stringify({
      "mock:amirnet:1:exam": {
        ...baseSession,
        listId: "mock:amirnet:1",
        mode: "exam",
        deadline: 1_900_000_000_000,
        pausedRemaining: 120_000
      }
    })
  );
  assert.equal(hasQuizSessionInProgress(), true);
});

test("hasQuizSessionInProgress ignores what would not resume", async () => {
  const { hasQuizSessionInProgress } = await import("./quiz-session-storage.ts");

  // No question left.
  seed({ ...baseSession, questions: [] });
  assert.equal(hasQuizSessionInProgress(), false);

  // Stored under another list's key.
  entries.clear();
  entries.set(STORAGE_KEY, JSON.stringify({ "other:written": baseSession }));
  assert.equal(hasQuizSessionInProgress(), false);

  // Not JSON.
  entries.clear();
  entries.set(STORAGE_KEY, "{");
  assert.equal(hasQuizSessionInProgress(), false);
});

test("clearAllQuizSessions drops every session and nothing else", async () => {
  const { clearAllQuizSessions, hasQuizSessionInProgress } = await import(
    "./quiz-session-storage.ts"
  );

  seed(baseSession as unknown as Record<string, unknown>);
  entries.set("worddeck.v1.lists", "[]");
  clearAllQuizSessions();
  assert.equal(entries.has(STORAGE_KEY), false);
  assert.equal(entries.get("worddeck.v1.lists"), "[]");
  assert.equal(hasQuizSessionInProgress(), false);
  assert.equal(readQuizSession("list-1", "written"), null);
});

// A change of language drops the sessions without running them. An answer
// already checked — the feedback on screen — had not reached its card yet:
// « Suivant » does that. It is read here so it can be recorded first.
test("readPendingAttempts gives the checked answer of each exercise in progress", async () => {
  const { readPendingAttempts } = await import("./quiz-session-storage.ts");
  const attempt = {
    itemId: "item-1",
    questionType: "written",
    prompt: "approach",
    correctAnswer: "approche",
    userAnswer: "aproche",
    isCorrect: false
  };

  // Nothing checked: nothing pending.
  seed(baseSession as unknown as Record<string, unknown>);
  assert.deepEqual(readPendingAttempts(), []);

  // Checked, not yet « Suivant »-ed: the attempt, with its list.
  seed({ ...baseSession, attempts: [attempt], feedback: attempt });
  const pending = readPendingAttempts();
  assert.equal(pending.length, 1);
  assert.equal(pending[0].listId, "list-1");
  assert.equal(pending[0].attempt.itemId, "item-1");
  assert.equal(pending[0].attempt.isCorrect, false);
  assert.equal(pending[0].attempt.userAnswer, "aproche");

  // « Je ne sais pas » keeps its flag, which sends the card back to box 0.
  seed({ ...baseSession, feedback: { ...attempt, userAnswer: "", dontKnow: true } });
  assert.equal(readPendingAttempts()[0].attempt.dontKnow, true);

  // One per exercise in progress, a mock exam's virtual list included.
  entries.clear();
  entries.set(
    STORAGE_KEY,
    JSON.stringify({
      "list-1:written": { ...baseSession, feedback: attempt },
      "mock:amirnet:1:exam": {
        ...baseSession,
        listId: "mock:amirnet:1",
        mode: "exam",
        questions: [{ itemId: "amirnet-mots-01-v2-term-003", type: "choice" }],
        feedback: { ...attempt, itemId: "amirnet-mots-01-v2-term-003" }
      }
    })
  );
  assert.deepEqual(
    readPendingAttempts()
      .map((entry) => `${entry.listId} ${entry.attempt.itemId}`)
      .sort(),
    ["list-1 item-1", "mock:amirnet:1 amirnet-mots-01-v2-term-003"]
  );
});

test("readPendingAttempts leaves out what « Suivant » would not have recorded", async () => {
  const { readPendingAttempts } = await import("./quiz-session-storage.ts");
  const attempt = {
    itemId: "item-1",
    questionType: "written",
    prompt: "approach",
    correctAnswer: "approche",
    userAnswer: "approche",
    isCorrect: true
  };

  // A retry's answer is practice only: the first answer already counted.
  seed({
    ...baseSession,
    questions: [{ itemId: "item-1", type: "written", retry: true }],
    feedback: attempt
  });
  assert.deepEqual(readPendingAttempts(), []);

  // A feedback that is not the answer to the question on screen.
  seed({
    ...baseSession,
    questions: [{ itemId: "item-2", type: "written" }],
    feedback: attempt
  });
  assert.deepEqual(readPendingAttempts(), []);

  // A session that would not resume: stored under another list's key.
  entries.clear();
  entries.set(
    STORAGE_KEY,
    JSON.stringify({ "other:written": { ...baseSession, feedback: attempt } })
  );
  assert.deepEqual(readPendingAttempts(), []);

  // No storage at all, or not JSON.
  entries.clear();
  assert.deepEqual(readPendingAttempts(), []);
  entries.set(STORAGE_KEY, "{");
  assert.deepEqual(readPendingAttempts(), []);
});
