// The papers of lib/course-exams/, course by course, the most recent model first. A new one is a
// new file and a line here (lib/course-exams.test.ts compares the two).

import type { CourseExamPaper } from "./course-exams.ts";
import micro2026a from "./course-exams/micro-2026-a.json" with { type: "json" };
import micro2023b from "./course-exams/micro-2023-b.json" with { type: "json" };
import micro2023a from "./course-exams/micro-2023-a.json" with { type: "json" };
import micro2021b from "./course-exams/micro-2021-b.json" with { type: "json" };
import micro2021a from "./course-exams/micro-2021-a.json" with { type: "json" };
import micro2020b from "./course-exams/micro-2020-b.json" with { type: "json" };
import micro2020a from "./course-exams/micro-2020-a.json" with { type: "json" };
import micro2019b from "./course-exams/micro-2019-b.json" with { type: "json" };
import micro2019a from "./course-exams/micro-2019-a.json" with { type: "json" };
import micro2018b from "./course-exams/micro-2018-b.json" with { type: "json" };
import micro2018a from "./course-exams/micro-2018-a.json" with { type: "json" };
import micro2017b from "./course-exams/micro-2017-b.json" with { type: "json" };
import micro2017a from "./course-exams/micro-2017-a.json" with { type: "json" };
import stats2026b from "./course-exams/stats-2026-b.json" with { type: "json" };
import stats2026a from "./course-exams/stats-2026-a.json" with { type: "json" };
import stats2025b from "./course-exams/stats-2025-b.json" with { type: "json" };
import stats2025a from "./course-exams/stats-2025-a.json" with { type: "json" };
import stats2023b from "./course-exams/stats-2023-b.json" with { type: "json" };
import stats2023a from "./course-exams/stats-2023-a.json" with { type: "json" };

export const courseExamPapers: readonly CourseExamPaper[] = [
  micro2026a,
  micro2023b,
  micro2023a,
  micro2021b,
  micro2021a,
  micro2020b,
  micro2020a,
  micro2019b,
  micro2019a,
  micro2018b,
  micro2018a,
  micro2017b,
  micro2017a,
  stats2026b,
  stats2026a,
  stats2025b,
  stats2025a,
  stats2023b,
  stats2023a
];
