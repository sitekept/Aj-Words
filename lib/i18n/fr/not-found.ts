// The 404 page (app/not-found.tsx). Prerendered before any language is known,
// so it carries every language and CSS shows the one of <html lang>.

export const notFound = {
  eyebrow: "Page introuvable",
  title: "Cette page n’existe pas",
  body: "Mila tient sur une seule page. Le lien que tu as suivi est sans doute incomplet.",
  home: "Retour à l’accueil"
};

export type NotFoundMessages = typeof notFound;
