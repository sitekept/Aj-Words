// The shared primitives (components/ui.tsx, components/BrandLogo.tsx).

export const ui = {
  /** The ✕ of every dialog (accessible name and tooltip). */
  close: "Fermer",
  /** The logo's accessible name. */
  logo: (title: string) => `Logo ${title}`,
  /** The switch that shows or hides the Hebrew vowels (niqqud). */
  niqqud: "Voyelles"
};

export type UiMessages = typeof ui;
