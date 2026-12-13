// The pre-filled bug report of « Donner mon avis » (lib/app-version.ts
// `buildFeedbackUrl`): the subject and body of the e-mail, with the build and
// the browser filled in.

export const feedback = {
  subject: (build: string) => `Mila — retour beta (${build})`,
  body: (build: string, browser: string) =>
    [
      "Décris ce qui s'est passé, et ce que tu faisais juste avant :",
      "",
      "",
      "---",
      "Merci de laisser les lignes ci-dessous, elles m'aident à reproduire :",
      `Version : ${build}`,
      `Navigateur : ${browser}`
    ].join("\n"),
  /** The browser, when it cannot be read. */
  unknownBrowser: "inconnu"
};

export type FeedbackMessages = typeof feedback;
