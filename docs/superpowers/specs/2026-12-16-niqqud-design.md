# Voyelles hébraïques (niqqud) et bouton pour les masquer

**Pourquoi.** Aider un francophone à lire et prononcer l'hébreu des cartes, sans l'imposer à qui sait déjà lire. Accord donné le 2026-12-16 : toutes les listes de la version française.

## Approches

1. **Choisie : un fichier à part, lu seulement à l'affichage** (`lib/niqqud-data.json`). La carte, la correction, la recherche, la progression, les séries en cours et la voix ne changent pas.
2. Les voyelles dans les cartes : elles toucheraient à tout cela.
3. Une vocalisation automatique à la volée : trop d'erreurs pour un outil d'apprentissage.

## Décisions

- **Version française seulement.** En hébreu, rien ne change.
- **Affichées par défaut**, bouton « Voyelles » (`aria-pressed`) sur la page d'une liste, et « אָ » dans l'en-tête du quiz (examens compris) et des cartes mémo. Absent si aucune carte n'a d'hébreu vocalisé. Choix gardé sous `ajwords.v1.niqqud` = `off` ; clé absente = affichées.
- **Où** : tout ce que `RichText` affiche en texte simple (mots, phrases, options, notes, exemples, score). Pas les formules, le code, les dessins, les comptes en T, les titres de listes, les champs de saisie, l'analyse mot à mot d'une faute de frappe ni les libellés d'accessibilité.
- **Seulement les textes du bundle.** Une carte écrite dans l'app s'affiche telle que tapée.
- **Mêmes lettres** : on ajoute des points à l'orthographe de la carte (ktiv malé), on n'enlève ni n'ajoute aucune lettre.
- **Captures françaises** : refaites seulement là où l'écart est le bouton ou les voyelles, vérifié par script.
- **Avant diffusion** : relecture par un hébréophone.

## Données

`{ "words": { "גרה": "גָּרָה" }, "texts": { "<texte de la carte>": { "3": "<mot pointé>" } } }` : `words` est la forme habituelle d'un mot, `texts` les exceptions dues au contexte (rang du mot hébreu dans le texte, à partir de 0). Une abréviation est écrite sans points dans `words`.

## Plan

1. `lib/niqqud.ts` (pur) : `hebrewWordsOf`, `createNiqqud(data, texts)` → `pointed(text)`, `hasNiqqud(text)` ; `stripNiqqud` ; lecture et écriture du choix. Tests : lettres inchangées, exception de contexte, formule intacte, texte inconnu intact, blanc `____`, stockage en panne.
2. `lib/niqqud-context.ts` (fournisseur, inactif en hébreu), `components/NiqqudToggle.tsx`, `RichText`, `ListDetail`, `QuizRunner`, `FlashcardMode`, dictionnaires fr et he, styles.
3. Voyelles : rédaction par lots, chaque lot contrôlé par un relecteur indépendant, puis compilation.
4. Tests du bundle : chaque mot hébreu des textes français a une entrée, mêmes lettres, aucune entrée inutile. `e2e/niqqud.spec.ts` : affichage, bouton, rechargement, réponse tapée sans voyelles, hébreu inchangé.
5. `npm test`, lint, build, `npm run e2e`, captures, navigateur (bureau et mobile), documentation.
