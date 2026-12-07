// The last result of each mock exam (lib/mock-exams.ts), shown on its card.
// One entry per mock id, overwritten by the next run. Never throws: storage
// may be full, disabled or hold anything.

const MOCK_RESULTS_STORAGE_KEY = "ajwords.v1.mockResults";

export interface MockExamResult {
  correct: number;
  /** Questions in the run, unanswered ones included. */
  total: number;
  /** ISO date of the end of the run. */
  finishedAt: string;
}

const isResult = (value: unknown): value is MockExamResult => {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.correct === "number" &&
    typeof record.total === "number" &&
    record.total > 0 &&
    typeof record.finishedAt === "string"
  );
};

export const readMockResults = (): Record<string, MockExamResult> => {
  try {
    const parsed: unknown = JSON.parse(
      window.localStorage.getItem(MOCK_RESULTS_STORAGE_KEY) ?? "{}"
    );
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {};
    }
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, MockExamResult] =>
        isResult(entry[1])
      )
    );
  } catch {
    return {};
  }
};

export const writeMockResult = (mockId: string, result: MockExamResult) => {
  try {
    window.localStorage.setItem(
      MOCK_RESULTS_STORAGE_KEY,
      JSON.stringify({ ...readMockResults(), [mockId]: result })
    );
  } catch {
    // A result that cannot be saved is still on the score screen.
  }
};
