// The official sources the bundled library is built on. Internal record only:
// the app no longer shows them (the « Sources » footer was removed in Dec
// 2026). Pure data, no imports.
//
// What « built on » means here, deliberately: no exam item is copied. NITE's
// practice material forbids copying or distributing its items without written
// permission, so the exercises are written for this app in the official
// format, and the words are chosen from the vocabulary these documents use
// and from the Ministry of Education's published lists. Each entry says which
// of the two it served. Add an entry before shipping content that relies on a
// new document; remove one only with the content that relied on it.

import type { ExamId } from "./exams";

export interface OfficialSource {
  id: string;
  /** French title of the document. */
  title: string;
  publisher: string;
  url: string;
  /** Omitted for a source that serves both exams. */
  exam?: ExamId;
  /** What it was used for, in French. */
  use: string;
}

const NITE = "NITE — Centre national d'examens et d'évaluation";
const MINISTRY = "Ministère de l'Éducation d'Israël";

export const OFFICIAL_SOURCES: OfficialSource[] = [
  {
    id: "nite-amirnet-tips",
    title: "AMIRNET — structure de l'examen et conseils",
    publisher: NITE,
    url: "https://www.nite.org.il/other-tests/amirnet/tips/?lang=en",
    exam: "amirnet",
    use: "Types de questions, nombre de questions et minutage par section."
  },
  {
    id: "nite-amirnet-practice",
    title: "AMIRNET — tests d'entraînement officiels",
    publisher: NITE,
    url: "https://www.nite.org.il/other-tests/amirnet/practice-test/?lang=en",
    exam: "amirnet",
    use: "Format des phrases à compléter et des reformulations ; vocabulaire."
  },
  {
    id: "nite-amir-guide",
    title: "Guide officiel AMIR (tests d'entraînement)",
    publisher: NITE,
    url: "https://www.nite.org.il/files/amir/amir_guide.pdf",
    exam: "amirnet",
    use: "Consignes, types de pièges et vocabulaire des questions."
  },
  {
    id: "moe-english-bands",
    title: "Listes de vocabulaire anglais « Bands I–III »",
    publisher: MINISTRY,
    url: "https://meyda.education.gov.il/files/Pop/0files/english/Chativa-Elyona/Bagrut/bandsLists.pdf",
    exam: "amirnet",
    use: "Choix des mots anglais."
  },
  {
    id: "moe-english-curriculum",
    title: "Programme d'anglais 2020",
    publisher: MINISTRY,
    url: "https://meyda.education.gov.il/files/Mazkirut_Pedagogit/English/Curriculum2020.pdf",
    exam: "amirnet",
    use: "Niveaux de vocabulaire attendus."
  },
  {
    id: "nite-yael-format",
    title: "YAEL — structure de l'examen",
    publisher: NITE,
    url: "https://www.nite.org.il/other-tests/yael/format/",
    exam: "yael",
    use: "Types de questions, nombre de questions et minutage par section."
  },
  {
    id: "nite-yael-preparation",
    title: "YAEL — exemples de questions et tests d'entraînement",
    publisher: NITE,
    url: "https://www.nite.org.il/other-tests/yael/preparation/",
    exam: "yael",
    use: "Format des phrases à compléter et des reformulations ; vocabulaire et connecteurs."
  },
  {
    id: "nite-yael-examples-fr",
    title: "YAEL — exemples de questions expliqués (français)",
    publisher: NITE,
    url: "https://www.nite.org.il/wp-content/uploads/2020/09/examples_yael-fr-3_acc.pdf",
    exam: "yael",
    use: "Consignes et logique des pièges."
  },
  {
    id: "moe-hebrew-connectors",
    title: "Exercices sur les connecteurs (מילות קישור)",
    publisher: MINISTRY,
    url: "https://meyda.education.gov.il/files/Pop/0files/ivrit_habaah_lashon/chativat_elyona/olim-hadashim/targilim-milot-kishur.pdf",
    exam: "yael",
    use: "Choix des connecteurs hébreux."
  },
  {
    id: "moe-kishuriyut",
    title: "Connecteurs et relations logiques (קישוריות וקשרים לוגיים)",
    publisher: MINISTRY,
    url: "https://meyda.education.gov.il/files/Pop/0files/ivrit_habaah_lashon/chativat_elyona/olim-hadashim/Conversion-decomposition.pdf",
    exam: "yael",
    use: "Relations logiques des connecteurs hébreux (opposition, cause, concession…)."
  }
];
