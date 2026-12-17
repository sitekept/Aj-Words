import { expect, test, type Page } from "@playwright/test";
import {
  createListWithTerms,
  EXAM_CHOICE_KEY,
  gotoHome,
  openAllCourses,
  seedExamChoice
} from "./helpers";

// The welcome screen: « Bienvenue », the choice of what to revise (AMIRNET,
// YAEL or « Listes personnalisées »), remembered under ajwords.v1.exam; then
// the library of that choice — an exam's lists grouped by kind of exercise
// (lib/list-sections.ts), or the personal lists grouped by course — and no
// « Sources » footer any more.
// Every other spec skips the welcome screen through gotoHome's seeded choice.

const examCard = (page: Page, name: "AMIRNET" | "YAEL" | "Listes personnalisées") =>
  page.getByRole("button", { name: new RegExp(`^${name}\\b`) });

/** A library card, by the start of its accessible name (the list title). */
const listCard = (page: Page, title: string) =>
  page.getByRole("button", {
    // Titles can hold regex characters, e.g. « Connecteurs (מילות קישור) ».
    name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`)
  });

const sectionHeading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 3, name, exact: true });

const libraryHeading = (page: Page) =>
  page.getByRole("heading", { name: "Listes de mots" });

/** The brand button: « Accueil » is hidden below 520px, the brand is not. */
const goHome = (page: Page) => page.locator(".brand-button").click();

const storedExam = (page: Page) =>
  page.evaluate((key) => window.localStorage.getItem(key), EXAM_CHOICE_KEY);

test("a first visit welcomes and asks for the exam", async ({ page }) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { level: 1, name: "Bienvenue" })
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Que veux-tu réviser ?" })
  ).toBeVisible();
  await expect(examCard(page, "AMIRNET")).toBeVisible();
  await expect(examCard(page, "YAEL")).toBeVisible();
  // The personal lists are a third choice of the same menu, with their courses.
  await expect(examCard(page, "Listes personnalisées")).toContainText("Tes cours");
  await expect(examCard(page, "Listes personnalisées")).toContainText("Statistiques");
  // Each card says what it is: the language and what the library holds.
  await expect(examCard(page, "AMIRNET")).toContainText("Anglais");
  await expect(examCard(page, "YAEL")).toContainText("Hébreu");
  await expect(examCard(page, "AMIRNET")).toContainText(/\d+ listes/);

  // Nothing is chosen behind the student's back, and the library waits.
  await expect(libraryHeading(page)).toHaveCount(0);
  expect(await storedExam(page)).toBeNull();

  // Keyboard: the cards are real buttons.
  await examCard(page, "AMIRNET").focus();
  await page.keyboard.press("Enter");
  await expect(libraryHeading(page)).toBeVisible();
  // Focus is not dropped on <body> when the card unmounts.
  await expect(libraryHeading(page)).toBeFocused();
  expect(await storedExam(page)).toBe("amirnet");
});

test("choosing an exam shows its lists by section, and survives a reload", async ({
  page
}) => {
  await page.goto("/");
  await examCard(page, "AMIRNET").click();

  await expect(libraryHeading(page)).toBeVisible();
  await expect(page.locator(".exam-current")).toContainText("Amirnet — anglais");

  // Sections in LIST_SECTIONS order, each with its description. (An empty
  // section is not rendered: lib/list-sections.test.ts covers that.)
  const headings = page.locator(".library-section-title");
  await expect(headings).toHaveText([
    "Mots",
    "Connecteurs",
    "Phrases à compléter",
    "Reformulation"
  ]);
  await expect(
    page.getByText("Les mots de liaison : opposition, cause, condition…")
  ).toBeVisible();

  await expect(listCard(page, "Amirnet — Mots 1")).toBeVisible();
  await expect(listCard(page, "Amirnet — Connecteurs logiques")).toBeVisible();
  await expect(listCard(page, "Amirnet — Phrases à compléter 1")).toBeVisible();
  await expect(listCard(page, "Amirnet — Reformulation 1")).toBeVisible();
  // The other exam's lists and the personal lists are out of sight.
  await expect(listCard(page, "YAEL — Connecteurs (מילות קישור)")).toHaveCount(0);
  await expect(listCard(page, "Mots ilan Berenstein")).toHaveCount(0);

  await page.reload();
  await expect(libraryHeading(page)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bienvenue" })).toHaveCount(0);
  await expect(listCard(page, "Amirnet — Mots 1")).toBeVisible();
  expect(await storedExam(page)).toBe("amirnet");
});

test("« Changer d'examen » switches to the other exam", async ({ page }) => {
  await gotoHome(page);

  await page.getByRole("button", { name: "Changer d’examen" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Changer d’examen" })
  ).toBeVisible();
  // The current choice is marked, and cancelling changes nothing.
  await expect(examCard(page, "AMIRNET")).toHaveAttribute("aria-current", "true");
  await expect(examCard(page, "AMIRNET")).toContainText("Choix actuel");
  await expect(
    page.getByRole("heading", { level: 1, name: "Changer d’examen" })
  ).toBeFocused();
  // The card's accessible name carries what it holds and the current mark.
  await expect(examCard(page, "AMIRNET")).toHaveAccessibleName(
    /^AMIRNET Anglais \d+ listes · Mots · Connecteurs · Phrases à compléter.*Choix actuel$/
  );
  await expect(examCard(page, "AMIRNET")).toHaveAccessibleDescription(
    /Le test d’anglais du NITE/
  );
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect(listCard(page, "Amirnet — Mots 1")).toBeVisible();
  await expect(libraryHeading(page)).toBeFocused();
  expect(await storedExam(page)).toBe("amirnet");

  await page.getByRole("button", { name: "Changer d’examen" }).click();
  await examCard(page, "YAEL").click();
  await expect(libraryHeading(page)).toBeFocused();

  await expect(page.locator(".exam-current")).toContainText("YAEL — hébreu");
  await expect(page.locator(".library-section-title")).toHaveText([
    "Mots",
    "Connecteurs",
    "Phrases à compléter",
    "Reformulation"
  ]);
  await expect(listCard(page, "YAEL — Connecteurs (מילות קישור)")).toBeVisible();
  await expect(listCard(page, "YAEL — Verbes et prépositions")).toBeVisible();
  await expect(listCard(page, "Amirnet — Mots 1")).toHaveCount(0);
  expect(await storedExam(page)).toBe("yael");

  await page.reload();
  await expect(listCard(page, "YAEL — Connecteurs (מילות קישור)")).toBeVisible();
});

// The « Sources » footer is gone from the UI (the provenance lives in
// docs/SOURCES.md, for the maintainer): neither the welcome screen nor
// the library shows it.
test("no sources footer, on the welcome screen or in the library", async ({
  page
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: "Bienvenue" })
  ).toBeVisible();
  await expect(page.locator(".sources-footer")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Sources", exact: true })).toHaveCount(0);
  await expect(page.getByText(/Tests d’entraînement officiels/)).toHaveCount(0);

  await examCard(page, "AMIRNET").click();
  await expect(libraryHeading(page)).toBeVisible();
  await expect(page.locator(".sources-footer")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Sources", exact: true })).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Documents officiels utilisés" })
  ).toHaveCount(0);
  await expect(page.getByText(/aucune question d’examen officielle/)).toHaveCount(0);
});

test("a link to a list of the other exam switches to that exam", async ({
  page
}) => {
  await seedExamChoice(page, "amirnet");
  await page.goto("/?list=yael-milot-kishur-v2");

  await expect(
    page.getByRole("heading", { level: 1, name: "YAEL — Connecteurs (מילות קישור)" })
  ).toBeVisible();
  expect(await storedExam(page)).toBe("yael");

  await goHome(page);
  await expect(listCard(page, "YAEL — Connecteurs (מילות קישור)")).toBeVisible();
  await expect(listCard(page, "Amirnet — Mots 1")).toHaveCount(0);
});

test("a link to a list skips the welcome screen on a first visit", async ({
  page
}) => {
  await page.goto("/?list=amirnet-completion-01-v2");
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "Amirnet — Phrases à compléter 1"
    })
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bienvenue" })).toHaveCount(0);
  expect(await storedExam(page)).toBe("amirnet");
});

test("a local list lives in « Listes personnalisées », not under an exam", async ({
  page
}) => {
  await gotoHome(page);
  await createListWithTerms(page, "Ma liste perso", [
    { word: "dog", translation: "chien" }
  ]);
  // Opening it brings its choice along.
  expect(await storedExam(page)).toBe("perso");
  await goHome(page);

  await expect(page.locator(".exam-current")).toContainText("Listes personnalisées");
  await expect(sectionHeading(page, "Listes personnalisées")).toBeVisible();
  await expect(listCard(page, "Ma liste perso")).toBeVisible();
  await expect(listCard(page, "Amirnet — Mots 1")).toHaveCount(0);
  // No mock exams without an exam.
  await expect(page.locator(".mock-exams")).toHaveCount(0);

  await page.getByRole("button", { name: "Changer d’examen" }).click();
  await expect(examCard(page, "Listes personnalisées")).toHaveAttribute(
    "aria-current",
    "true"
  );
  await examCard(page, "YAEL").click();
  await expect(listCard(page, "YAEL — Verbes et prépositions")).toBeVisible();
  await expect(sectionHeading(page, "Listes personnalisées")).toHaveCount(0);
  await expect(listCard(page, "Ma liste perso")).toHaveCount(0);

  await page.getByRole("button", { name: "Changer d’examen" }).click();
  await examCard(page, "Listes personnalisées").click();
  await openAllCourses(page);
  await expect(listCard(page, "Ma liste perso")).toBeVisible();
  expect(await storedExam(page)).toBe("perso");
});

test("« Listes personnalisées » is split by course", async ({ page }) => {
  await gotoHome(page);

  // A list created with a course…
  await page.getByRole("button", { name: "Nouvelle liste" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nom de la liste").fill("Formules de physique");
  await dialog.getByLabel("Cours").fill("  Physique ");
  await dialog.getByRole("button", { name: "Enregistrer" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Formules de physique" })
  ).toBeVisible();

  // …and one without.
  await createListWithTerms(page, "Sans cours", [
    { word: "dog", translation: "chien" }
  ]);
  await goHome(page);

  const personal = page.locator(".library-section", {
    has: sectionHeading(page, "Listes personnalisées")
  });
  const courseTitles = personal.locator(".library-course-title");
  // Courses alphabetically, French collation (the bundled personal lists
  // carry « Comptabilité », « Excel », « Maths — mechina Bar-Ilan », « Micro-économie »,
  // « Oulpan » and « Statistiques »),
  // then the rest.
  await expect(courseTitles).toHaveText([
    "Comptabilité",
    "Excel",
    "Maths — mechina Bar-Ilan",
    "Micro-économie",
    "Oulpan",
    "Physique",
    "Statistiques",
    "Autres listes"
  ]);
  const course = (title: string) =>
    personal.getByRole("region", { name: title, exact: true });
  await expect(
    course("Physique").getByRole("button", { name: /^Formules de physique/ })
  ).toBeVisible();
  await expect(
    course("Autres listes").getByRole("button", { name: /^Sans cours/ })
  ).toBeVisible();
  // The courses of the lists just opened are open; the others are closed.
  await expect(
    course("Maths — mechina Bar-Ilan").locator(".list-card")
  ).toHaveCount(0);
  await openAllCourses(page);
  await expect(
    course("Maths — mechina Bar-Ilan").getByRole("button", {
      name: /^Mots ilan Berenstein/
    })
  ).toBeVisible();

  // Editing the course moves the list; the form shows the stored course.
  await personal
    .getByRole("button", { name: "Modifier Sans cours", exact: true })
    .click();
  await expect(dialog.getByLabel("Cours")).toHaveValue("");
  await dialog.getByLabel("Cours").fill("physique");
  await dialog.getByRole("button", { name: "Enregistrer" }).click();
  // Same course whatever the case: one « Physique » group, nothing left over.
  await expect(courseTitles).toHaveText([
    "Comptabilité",
    "Excel",
    "Maths — mechina Bar-Ilan",
    "Micro-économie",
    "Oulpan",
    "Physique",
    "Statistiques"
  ]);
  await expect(
    course("Physique").getByRole("button", { name: /^Sans cours/ })
  ).toBeVisible();

  // It survives a reload.
  await page.reload();
  await expect(courseTitles).toHaveText([
    "Comptabilité",
    "Excel",
    "Maths — mechina Bar-Ilan",
    "Micro-économie",
    "Oulpan",
    "Physique",
    "Statistiques"
  ]);
});

test("a course opens and closes, and stays open on the way back from a list", async ({
  page
}) => {
  await seedExamChoice(page, "perso");
  await page.goto("/");
  const toggle = (title: string) =>
    page.locator(".library-course-toggle", { hasText: title });
  const cards = page.locator(".library .list-card");

  // Six subjects, every one closed, each with its number of lists.
  await expect(page.locator(".library-course-toggle")).toHaveCount(6);
  await expect(cards).toHaveCount(0);
  await expect(toggle("Oulpan")).toHaveAttribute("aria-expanded", "false");
  await expect(toggle("Oulpan")).toContainText("18 listes");

  await toggle("Oulpan").click();
  await expect(toggle("Oulpan")).toHaveAttribute("aria-expanded", "true");
  await expect(cards).toHaveCount(18);
  await toggle("Oulpan").click();
  await expect(cards).toHaveCount(0);

  // Back from a list, its course is still open.
  await toggle("Excel").click();
  await cards.first().locator(".list-card-main").click();
  await expect(page.locator("#detail-title")).toBeVisible();
  await goHome(page);
  await expect(toggle("Excel")).toHaveAttribute("aria-expanded", "true");
  await expect(cards).toHaveCount(2);

  // A list opened by its link opens its course.
  await page.goto("/?list=perso-oulpan-verbes");
  await expect(page.locator("#detail-title")).toBeVisible();
  await goHome(page);
  await expect(toggle("Oulpan")).toHaveAttribute("aria-expanded", "true");
  await expect(toggle("Excel")).toHaveAttribute("aria-expanded", "false");
});

test("the welcome screen explains how to install the app on a phone", async ({
  page
}) => {
  await page.goto("/");

  const guide = page.locator(".exam-picker .install-guide");
  await expect(guide).toBeVisible();
  // Closed by default: one line until opened.
  await expect(guide.getByRole("button", { name: /Safari/ })).toBeHidden();

  await guide.getByText("Ajouter l’app sur ton téléphone").click();

  await guide.getByRole("button", { name: /Safari/ }).click();
  await expect(
    guide.getByRole("list", { name: "Étapes sur Safari" })
  ).toContainText("Sur l’écran d’accueil");

  await guide.getByRole("button", { name: /Chrome/ }).click();
  await expect(guide.getByRole("button", { name: /Chrome/ })).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(
    guide.getByRole("list", { name: "Étapes sur Chrome" })
  ).toContainText("Ajouter à l’écran d’accueil");
});

test("« Mots ilan Berenstein » is a personal list, under neither exam", async ({
  page
}) => {
  await page.goto("/");

  for (const exam of ["AMIRNET", "YAEL"] as const) {
    if (exam === "YAEL") {
      await page.getByRole("button", { name: "Changer d’examen" }).click();
    }
    await examCard(page, exam).click();
    await expect(libraryHeading(page)).toBeVisible();
    await expect(listCard(page, "Mots ilan Berenstein")).toHaveCount(0);
  }

  await page.getByRole("button", { name: "Changer d’examen" }).click();
  await examCard(page, "Listes personnalisées").click();
  await openAllCourses(page);
  const personal = page.locator(".library-section", {
    has: sectionHeading(page, "Listes personnalisées")
  });
  await expect(
    personal.getByRole("button", { name: /^Mots ilan Berenstein/ })
  ).toBeVisible();

  await listCard(page, "Mots ilan Berenstein").click();
  await expect(
    page.getByRole("heading", { name: "Mots ilan Berenstein" })
  ).toBeVisible();
  await expect(page.getByText("hypoténuse", { exact: true })).toBeVisible();
  // No exam, so no « Chrono examen » on it.
  await expect(
    page.getByRole("button", { name: "Chrono examen", exact: true })
  ).toHaveCount(0);
});

test("a link to a personal list switches to « Listes personnalisées »", async ({
  page
}) => {
  await seedExamChoice(page, "amirnet");
  await page.goto("/?list=perso-stats-formes");
  await expect(
    page.getByRole("heading", { level: 1, name: "Stats — Formes de distribution" })
  ).toBeVisible();
  expect(await storedExam(page)).toBe("perso");
});
