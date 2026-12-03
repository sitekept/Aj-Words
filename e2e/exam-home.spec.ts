import { expect, test, type Page } from "@playwright/test";
import {
  EXAM_CHOICE_KEY,
  createListWithTerms,
  gotoHome,
  seedExamChoice
} from "./helpers";

// The welcome screen: « Bienvenue », the choice of the exam (AMIRNET or YAEL),
// remembered under ajwords.v1.exam; then the library of that exam, grouped by
// kind of exercise (lib/list-sections.ts), and the « Sources » footer.
// Every other spec skips the welcome screen through gotoHome's seeded choice.

const examCard = (page: Page, name: "AMIRNET" | "YAEL") =>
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
    page.getByRole("heading", { name: "Quel examen préparez-vous ?" })
  ).toBeVisible();
  await expect(examCard(page, "AMIRNET")).toBeVisible();
  await expect(examCard(page, "YAEL")).toBeVisible();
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
  // The other exam's lists are out of sight.
  await expect(listCard(page, "YAEL — Connecteurs (מילות קישור)")).toHaveCount(0);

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

test("the sources footer cites the chosen exam's official documents", async ({
  page
}) => {
  await gotoHome(page);

  const sources = page.locator(".library-panel .sources-footer");
  await expect(
    sources.getByRole("heading", { name: "Sources", exact: true })
  ).toBeVisible();
  await expect(sources).toContainText(
    "aucune question d’examen officielle n’est reproduite"
  );

  const practice = sources.getByRole("link", {
    name: /Tests d’entraînement officiels AMIRNET/
  });
  await expect(practice).toBeVisible();
  await expect(practice).toHaveAttribute(
    "href",
    "https://www.nite.org.il/other-tests/amirnet/practice-test/?lang=en"
  );
  await expect(practice).toHaveAttribute("target", "_blank");
  await expect(practice).toHaveAttribute("rel", "noopener noreferrer");

  // Listed in full, not behind a toggle: citing them is the footer's point.
  await expect(
    sources.getByRole("heading", { name: "Documents officiels utilisés" })
  ).toBeVisible();
  const documents = sources.locator(".sources-list").getByRole("link");
  await expect(documents.first()).toBeVisible();
  // AMIRNET's five documents (lib/sources.ts), none of YAEL's.
  await expect(documents).toHaveCount(5);
  await expect(
    sources.getByRole("link", { name: /Guide officiel AMIR/ })
  ).toBeVisible();
  await expect(sources.getByRole("link", { name: /YAEL/ })).toHaveCount(0);
  for (const link of await documents.all()) {
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect(link).toHaveAttribute("href", /^https:\/\//);
  }

  // Switching exam switches the sources.
  await page.getByRole("button", { name: "Changer d’examen" }).click();
  await examCard(page, "YAEL").click();
  await expect(
    sources.getByRole("link", { name: /Tests d’entraînement officiels YAEL/ })
  ).toHaveAttribute("href", "https://www.nite.org.il/other-tests/yael/preparation/");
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

test("local lists stay in « Mes listes » whatever the exam", async ({
  page
}) => {
  await gotoHome(page);
  await createListWithTerms(page, "Ma liste perso", [
    { word: "dog", translation: "chien" }
  ]);
  await goHome(page);

  await expect(sectionHeading(page, "Mes listes")).toBeVisible();
  await expect(listCard(page, "Ma liste perso")).toBeVisible();

  await page.getByRole("button", { name: "Changer d’examen" }).click();
  await examCard(page, "YAEL").click();
  await expect(sectionHeading(page, "Mes listes")).toBeVisible();
  await expect(listCard(page, "Ma liste perso")).toBeVisible();
  // « Mes listes » comes after the exam's sections.
  await expect(page.locator(".library-section-title").last()).toHaveText(
    "Mes listes"
  );
});

test("the welcome screen explains how to install the app on a phone", async ({
  page
}) => {
  await page.goto("/");

  const guide = page.locator(".exam-picker .install-guide");
  await expect(guide).toBeVisible();
  // Closed by default: one line until opened.
  await expect(guide.getByRole("button", { name: /Safari/ })).toBeHidden();

  await guide.getByText("Ajouter l’app sur votre téléphone").click();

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

test("the YAEL library holds « Mots ilan Berenstein »", async ({ page }) => {
  await page.goto("/");
  await examCard(page, "YAEL").click();

  await listCard(page, "Mots ilan Berenstein").click();
  await expect(
    page.getByRole("heading", { name: "Mots ilan Berenstein" })
  ).toBeVisible();
  await expect(page.getByText("hypoténuse", { exact: true })).toBeVisible();
});
