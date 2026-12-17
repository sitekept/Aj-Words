# Cours « Oulpan » et explications après la réponse

## Pourquoi

Cinq semaines de cours d'oulpan (hébreu débutant) ont été comparées à la bibliothèque : 2 mots sur 289 y sont avec le même sens. L'hébreu actuel (YAEL, géométrie) commence à un niveau avancé. Par ailleurs, 1 044 des 1 059 cartes ont une note que le quiz ne montre jamais.

## Approches

1. Les mots seulement (11 listes) : simple, mais sans la grammaire.
2. **Choisie (2026-12-16) : les mots, la grammaire et les explications** (18 listes, ~525 cartes), avec les questions à pièges et les phrases à compléter qui existent déjà.
3. Un parcours complet (voyelles, écoute, lecture, cursive) : à revoir si le cours est utilisé.

## Décisions

- **Première livraison** : les explications, puis trois listes à tester avant d'écrire les 15 autres.
- **Explications** : la `note` puis l'`example` de la carte, après la réponse, juste ou fausse, et au dos de chaque carte mémo. Pas dans les examens blancs (réponses à l'aveugle) ni dans le Chrono examen (le chrono tourne pendant la lecture). Aucun nouveau texte d'interface.
- **Listes** : `exam: null`, `course: "Oulpan"`, langue « Hébreu / Français », aucun bloc `he` (masquées en hébreu, comme YAEL). Identifiants `perso-oulpan-*`.
- **Notes** : prononciation en lettres latines d'abord (comme « Mots ilan Berenstein »), puis féminin, pluriel et remarque. Pas de voyelles : la règle du bundle reste en place.
- **Verbes** : phrases à compléter, l'infinitif hébreu entre parenthèses, les autres formes du même verbe en pièges. Jamais « je » ni « nous » comme sujet : deux formes seraient justes.
- **Contenu** : mots et règles du cours, phrases écrites pour Mila. Rien de copié du manuel, aucun détail personnel.
- **Avant diffusion** : relecture par un locuteur natif.

## Plan

1. `components/QuizRunner.tsx` : bloc `.answer-explanation` sous la correction ; `components/FlashcardMode.tsx` : note et exemple au dos de toutes les cartes ; styles dans `app/globals.css`. Test : `e2e/explanations.spec.ts` (bonne réponse, erreur, « Je ne sais pas », carte sans note, Chrono examen, carte mémo, longue note sur mobile).
2. `lib/builtin-vocabulary-data.json` : `perso-oulpan-saluer`, `perso-oulpan-petits-mots`, `perso-oulpan-present`, puis (2026-12-17) les 15 autres : 18 listes, 626 cartes. Tests : ceux du bundle, plus les comptes de `lib/builtin-catalogue.test.ts`.
3. Relecture indépendante de l'hébreu, puis `npm test`, lint, build, `npm run e2e`, captures françaises (jamais mises à jour sans accord).
4. Documentation : `CLAUDE.md`, `docs/ARCHITECTURE.md`, `docs/SOURCES.md`.
