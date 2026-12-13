// The welcome screen (components/ExamPicker.tsx). Only what the Hebrew
// version needed first; the rest of the screen's texts join this file when
// they leave the component.

export const examPicker = {
  /**
   * Shown instead of the choices when the language shows no list at all (the
   * Hebrew version before its lists are written, a curated build included).
   */
  empty: {
    title: "Rien à réviser pour l’instant",
    body: "Aucune liste n’est encore disponible dans cette langue. Tu peux changer de langue avec le bouton « Langue »."
  }
};

export type ExamPickerMessages = typeof examPicker;
