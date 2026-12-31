// Texts of the exam plan: its card in the library (components/plan/PlanCard.tsx)
// and its form (components/plan/PlanSetup.tsx). No word about lateness: the
// plan is worked out again every day. Conventions: docs/hebrew-version/i18n-api.md.

const newCards = (count: number) =>
  count <= 1 ? `${count} nouvelle carte` : `${count} nouvelles cartes`;

export const plan = {
  /** No plan yet. */
  invite: {
    title: "Tu prépares un examen\u00a0?",
    text: "Donne sa date\u00a0: Mila répartit les cartes d’ici là.",
    create: "Créer mon plan"
  },
  /** Title of the card, by phase. The countdown shows under 30 days only. */
  countdown: (days: number) => `Examen dans ${days} jours`,
  /** `date`: « 14 mars ». */
  on: (date: string) => `Examen le ${date}`,
  eve: "Ton examen est demain",
  examDay: "Ton examen est aujourd’hui",
  undated: "Ton plan, sans date d’examen",
  today: {
    newCards: (count: number) => `Aujourd’hui\u00a0: ${newCards(count)}.`,
    review: "Aujourd’hui\u00a0: on revoit, rien de nouveau.",
    /** The day before: only cards already seen. */
    eve: "Aujourd’hui\u00a0: tes cartes les plus fragiles, rien de nouveau.",
    examDay: "Une petite série pour t’échauffer, si tu veux.",
    mock: "C’est aussi le bon jour pour un examen blanc.",
    mockDone: "Examen blanc fait.",
    startMock: "Faire l’examen blanc"
  },
  /** The days left cannot hold every card. `count`: new cards they do hold. */
  reduced: (count: number) =>
    count
      ? `On se concentre sur l’essentiel\u00a0: ${newCards(count)} d’ici l’examen.`
      : "On se concentre sur l’essentiel\u00a0: les cartes déjà vues.",
  ahead: {
    title: "Les prochains jours",
    newCards: (count: number) => `${count} ${count <= 1 ? "nouvelle" : "nouvelles"} + révision`,
    review: "Révision",
    mock: "Examen blanc",
    exam: "Examen"
  },
  edit: "Modifier",
  addDate: "Ajouter une date",
  /** The plan's lists are not shown in this language (YAEL in Hebrew). */
  hidden: "Ton plan est gardé, mais ses listes ne sont pas affichées ici.",
  past: {
    title: "Ton examen est passé",
    text: "Et maintenant\u00a0?",
    another: "Préparer un autre examen",
    goOn: "Continuer sans date"
  },
  /** The date field of the form (components/plan/DayPicker.tsx). */
  calendar: {
    choose: "Choisis une date",
    previous: "Mois précédent",
    next: "Mois suivant"
  },
  setup: {
    title: "Mon plan d’examen",
    subject: "Matière",
    subjectPlaceholder: "Choisis une matière",
    date: "Date de l’examen",
    minutes: "Temps par jour",
    minutesOption: (count: number) => `${count} min`,
    lists: "Listes à réviser",
    /** Closed line of the lists: how many are ticked. */
    listsTicked: (ticked: number, total: number) =>
      ticked === total ? `Toutes (${total})` : `${ticked} sur ${total}`,
    /** What the choices above give. */
    pace: (count: number) => `Environ ${newCards(count)} par jour.`,
    paceReview: "Tout est déjà vu, ou presque\u00a0: on revoit jusqu’à l’examen.",
    create: "Créer mon plan",
    save: "Enregistrer",
    cancel: "Annuler",
    remove: "Supprimer le plan",
    removeConfirm: "Supprimer ton plan\u00a0? Ta progression ne change pas.",
    removeYes: "Supprimer",
    removeNo: "Garder",
    /** By PlanError (lib/exam-plan.ts). */
    errors: {
      subject: "Choisis une matière.",
      date: "Choisis la date de ton examen.",
      "date-past": "Cette date est déjà passée.",
      "date-far": "Choisis une date dans l’année qui vient.",
      minutes: "Choisis un temps par jour.",
      lists: "Coche au moins une liste."
    } satisfies Record<import("../../exam-plan.ts").PlanError, string>,
    /** The storage refused the plan. */
    notSaved: "Le plan n’a pas pu être enregistré sur cet appareil. Il reste actif jusqu’à la fermeture de Mila."
  }
};

export type PlanMessages = typeof plan;
