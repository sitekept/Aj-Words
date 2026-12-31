# Comptes, coach, plan d'examen, séance du jour — conception

Date : 2026-12-31. Branche `mila-ia`. Statut : à valider par le mainteneur ; rien n'est en ligne.

But : la rétention. L'élève revient parce que Mila sait où il en est, lui prépare une petite séance et l'accompagne jusqu'à son examen.

## 1. Règles qui priment

1. **La page française actuelle ne change pas** tant que les nouveautés sont éteintes. Tout ce qui se voit est derrière `lib/features.ts`. Éteint : mêmes textes, même DOM, mêmes pixels ; les 82 contrôles de référence restent verts.
2. Tout le contenu reste accessible sans compte. Le plan et la séance du jour marchent sans compte ni réseau ; le compte ajoute la sauvegarde, le coach et la notification.
3. Firebase en panne, bloqué ou hors connexion : Mila marche comme aujourd'hui.
4. Aucun secret dans le dépôt. Aucune adresse mail non plus.
5. Pas de journal de révision : on garde l'état de chaque carte et un résumé par jour.

## 2. Interrupteurs (`lib/features.ts`)

| Variable (à la construction) | Effet | Défaut |
|---|---|---|
| `NEXT_PUBLIC_MILA_NEXT=1` | compte, plan, séance du jour, coach visibles | éteint |
| `NEXT_PUBLIC_MILA_AI` = `off`, `mock`, `live` | coach coupé, simulé, réel | `off` |

`next.config.ts` allume `NEXT` et `AI=live` seulement pour l'aperçu Vercel de la branche `mila-ia` (`VERCEL_ENV=preview` et `VERCEL_GIT_COMMIT_REF=mila-ia`). La production exige une variable posée à la main. `/tableau` répond « introuvable » si `NEXT` est éteint, et `sw.js` laisse passer `/tableau`. Les phrases « Tout reste sur ton appareil » ont une variante quand `NEXT` est allumé. Les origines Google n'entrent dans les règles de sécurité (CSP) que si `NEXT` est allumé.

## 3. Fusion des progressions (`lib/progress-merge.ts`, pur)

Une carte = un état. Entre deux états de la même carte, **le `updatedAt` le plus récent gagne**, en entier. Égalité : comparaison du contenu, avec le même résultat des deux côtés (jamais « le local »), pour qu'aucune boucle de réécriture ne soit possible.

- Toute écriture (réponse, carte mémo, annulation, remise à zéro) date la carte à `max(maintenant, ancien updatedAt + 1 ms)`. Une horloge fausse ne peut donc pas faire revenir une vieille version.
- Historique des séries réuni par identifiant, sans les entrées antérieures à la dernière remise à zéro, 30 au plus.
- Listes créées dans l'app : la plus récente en entier ; une liste supprimée laisse une marque locale pour ne pas revenir par un autre onglet.
- Limite acceptée : une même carte travaillée hors connexion sur deux appareils garde la version la plus récente, pas la somme.

**Deux onglets** : avant d'écrire, le store relit le stockage si le texte a changé, fusionne, et n'écrit que si le résultat diffère ; il écoute l'événement `storage`. **Stockage plein** : supprimer la plus vieille copie de secours et réessayer. Ces deux corrections ne sont pas derrière l'interrupteur : elles sont invisibles et évitent une perte réelle.

## 4. Compte (`lib/account/`)

- Firebase chargé par `import()` seulement si l'élève appuie sur « Se connecter » ou s'il était déjà connecté, après l'affichage.
- Google, par fenêtre (`signInWithPopup`), langue de l'app. La redirection exige une adresse de retour à déclarer pour chaque domaine dans Google Cloud : gardée comme repli si l'essai sur iPhone installé échoue.
- Profil : prénom et photo (la photo vient de la session Google, jamais enregistrée), déconnexion, « Supprimer mes données ».
- Sous le bouton de connexion : « Le créateur de Mila voit ton activité de révision, pour améliorer l'app. »

### À qui est la progression de ce téléphone

`mila.account.owner` dit à qui appartiennent les données locales (absent : personne).

- Relue avant chaque écriture et à chaque événement `storage`. Si elle a changé, l'onglet se recharge ; il ne fusionne jamais.
- Première connexion avec une progression locale sans propriétaire : « Ajouter la progression de ce téléphone à ton compte ? » Non : elle est mise de côté.
- Autre compte : les clés personnelles (listes, copies de secours, séries en cours, positions, scores, préférences de quiz, plan, séance du jour) sont copiées dans `mila.account.parked`, relues, puis effacées. Si la copie échoue, le changement de compte est refusé avec un message. La page se recharge ensuite.
- Déconnexion : la progression reste sur le téléphone, avec son propriétaire ; le jeton de notification est supprimé.

### Données

```
users/{uid}                          firstName, locale, createdAt, lastSeenAt, plan (JSON), known, missed
users/{uid}/progress/{listId}        cards (JSON compact, chaîne), updatedAt (heure du serveur)
users/{uid}/days/{AAAA-MM-JJ_appareil}  date, answers, correct, wrong, seconds, sessions, coach, lists {id: n}, missed {carte: n}, scores [..]
users/{uid}/devices/{id}             token, tz, hour, updatedAt
users/{uid}/reports/{id}             carte, explication signalée, updatedAt
admins/{uid}                         créé à la main dans la console ; lisible seulement par soi-même
```

- `cards` est une chaîne : une seule entrée d'index, taille contrôlée par les règles.
- Compteurs du jour : **total absolu par jour et par appareil**, réécrit tel quel, additionné à la lecture. Un envoi répété ne compte donc jamais double.
- Envoi : file `dirty` gardée sur l'appareil, vidée après confirmation. Chaque liste passe par une transaction lire, fusionner, écrire. Déclenché en fin d'exercice, quand la page se cache, ou après 60 s de calme.
- L'envoi part de `state.lists` (cartes retirées comprises), jamais de la vue filtrée.
- Lecture : à la connexion et à l'ouverture, seulement les listes changées depuis la dernière synchronisation.
- Suppression : sous-collections, jetons, profil, puis compte Google Auth. Une session devenue invalide déconnecte ; elle ne recrée jamais les données.
- Connue = dernière réponse juste ; ratée = dernière réponse fausse. Pas de niveau ni de statistique chez l'élève.

### Règles Firestore (`firestore.rules`)

Une règle par collection : champs connus, types, tailles et identifiants bornés, fournisseur Google exigé. Chacun n'accède qu'à `users/{son uid}`. Un compte présent dans `admins` lit tout, n'écrit rien chez les autres. Tout le reste est refusé. Un élève peut fausser ses propres chiffres et sa limite de 15 : accepté, la limite globale est celle du quota Google. Tests : `firestore-tests/`, avec l'émulateur (Java 25 nécessaire, absent de ce Mac).

Coût estimé pour 100 élèves par jour : 1 500 à 4 500 écritures, 2 000 à 4 000 lectures.

## 5. Tableau de bord (`/tableau`)

Page à part, chargée à la demande, jamais liée depuis l'app. Connexion Google, puis lecture de `admins/{uid}` ; la protection vient des règles. Le tableau existant (données anonymes, page privée produite sur le Mac) lit avec une clé secrète : elle ne peut pas entrer dans une page web. Il reste donc tel quel, et `/tableau` reprend ses règles de calcul (`lib/usage-dashboard.ts`) quand elles s'appliquent.

- Élèves connectés : prénom, première et dernière visite, jours actifs, listes, connues / ratées, séances, scores, temps approximatif.
- Ensemble : actifs du jour et de 7 jours, listes les plus travaillées, cartes les plus ratées.
- Audience : Google Analytics Data API avec le jeton du responsable (`analytics.readonly`, demandé seulement là, gardé en mémoire).
- Lectures limitées : profils et 7 jours à l'ouverture, détail d'un élève au clic, résultat gardé en mémoire.
- Vide : « pas encore de données ». Un mode démonstration, marqué « Chiffres simulés », sert aux essais.

## 6. Google Analytics (`lib/track.ts`)

Derrière `NEXT`. Chargé après l'ouverture, seulement sur le domaine de production ; l'aperçu n'envoie rien. Consentement publicitaire refusé. Adresse envoyée sans paramètre ni ancre. Événements : `list_open`, `session_start`, `session_end`, `exercise_done`, `login`, `coach_open`, `plan_created`, `daily_done`, `push_accepted`. Jamais de nom, mail, identifiant de compte ni texte d'élève.

## 7. Coach d'erreurs (`lib/coach/`)

« Demander au coach » après une réponse fausse, jamais en examen. Deux étages :

1. **Sans IA, sans compte** : à une question à choix de vocabulaire, si le mot choisi est la réponse d'une autre carte de la liste, Mila affiche son sens (« previously : auparavant »). Exact, immédiat, hors connexion.
2. **Avec l'IA, élève connecté** : les autres erreurs où il y a quelque chose à comparer.

Pas de bouton après « Je ne sais pas », une simple faute de frappe, une réponse qui est un dessin ou un compte en T, ni si la note parle déjà de la réponse choisie.

- Envoi : question, bonne réponse, réponse donnée, note, langue. Rien d'autre.
- Réponse : `verdict` (`erreur`, `acceptable`, `rien`), `why` (40 mots), `tip` (15 mots). Le modèle ne se note pas lui-même : c'est l'app qui contrôle la longueur, la langue et l'absence de nombre ou de formule qui ne figure pas dans la carte. Refus ou `rien` : « Pas d'explication fiable pour cette carte. »
- `acceptable` renvoie vers « J'avais raison » sans changer la note.
- La carte et sa note font autorité, même si une autre convention existe.
- « Signaler » sous chaque explication : enregistre la carte et l'explication dans le compte de l'élève, pour le responsable.
- 15 appels réels par jour et par élève. Une explication reçue est gardée sur l'appareil.
- Un seul accord, à la première visite (`lib/agreement.ts`, `components/AgreementDialog.tsx`) : « Accepter » ou « Refuser », pour le compte, le coach (envoi à Google, 18 ans ou plus, hors d'Europe) et Google Analytics. Plus rien n'est demandé ensuite, ni à la connexion ni au premier appel. Refuser laisse toutes les listes ouvertes ; un appui sur « Se connecter » repose la question. Le détail est sur la page `/conditions` (`lib/i18n/*/legal.ts`), à garder vraie.
- App Check est imposé par Google pour l'IA depuis le 2 novembre 2026 : sans clé reCAPTCHA, `live` ne peut pas répondre. `mock` affiche « Réponse simulée ».
- Pas de question écrite par l'IA. Des explications rédigées et relues d'avance pour les 730 cartes à pièges seraient meilleures que l'IA en direct : proposé, pas construit.

## 8. Mode examen (`lib/exam-plan.ts`, pur)

- Entrées : matière, date, minutes par jour (5, 10, 20), listes visibles et non décochées, progression, aujourd'hui. Sortie : pour chaque jour, le nombre de nouvelles, leurs listes, et les jours d'examen blanc.
- Réserve finale sans nouvelles : 1 jour si l'examen est à 6 jours ou moins, 2 jusqu'à 20 jours, 3 au-delà.
- Nouvelles par jour = cartes jamais vues ÷ (jours restants − réserve), arrondi au-dessus, 3 au moins, une par minute au plus.
- Si le plafond ne suffit pas, le programme se réduit, jamais la journée ne gonfle : « On se concentre sur l'essentiel », dans l'ordre des listes de l'app (l'ordre essentiel reste à fixer par le responsable).
- Examen demain : 20 cartes au plus, les fragiles d'abord, ni nouvelle ni examen blanc, sauf si tout est nouveau.
- Examen blanc à J-3, et à J-10 si le délai le permet, seulement pour les matières qui en ont.
- Compte à rebours affiché sous 30 jours seulement.
- Recalculé chaque jour depuis l'état réel : un jour manqué se répartit tout seul. Aucun mot de retard, aucune dette.
- Date passée : « Ton examen est passé » et deux choix, un autre examen ou continuer sans date.
- Matière d'un cours : clé française du cours, stable entre les langues.

## 9. Séance du jour (`lib/daily-session.ts`, pur)

- 10 cartes. Sans examen : 3 où l'élève bloque, 4 à revoir d'ici ce soir, 3 nouvelles. Avec un plan : 2, 3 et 5. Premier jour : 10 nouvelles. Une place vide passe à la catégorie suivante.
- « Bloquée » = ratée au moins 2 fois et dernière réponse fausse.
- Commence et finit par une carte à revoir quand il y en a. Une carte ratée revient dans la séance, comme en entraînement.
- « À revoir aujourd'hui » se compte jusqu'à la fin de la journée ; `dueAt` ne change pas.
- Les 10 couples liste + carte sont figés au départ et gardés : la reprise et le changement de langue retrouvent la même séance (`commitLocale` reconnaît `daily:`).
- Se joue comme une liste virtuelle avec `sourceListIds` ; les mauvaises réponses viennent de la liste d'origine de chaque carte.
- Carte en haut de la bibliothèque. Une seule série valide la journée ; « Encore 10 » reste libre. Jamais « 1 sur 3 », jamais le total en attente.
- Phrase de fin vraie et précise : une carte ratée avant et réussie aujourd'hui si elle existe, puis « Demain : 3 cartes à reprendre et 5 nouvelles, environ 4 min. »
- Notification : proposée après une séance finie, jamais à l'ouverture ; une par jour au plus, entre 9 h et 21 h, heure choisie. L'envoi (`scripts/send-daily.mjs`) simule par défaut et demande une clé de serveur que seul le responsable crée.

## 10. Ordre et preuves

A (fusion, compte, règles, tableau de bord, Analytics), B, C, D. Après chaque bloc : tests, lint, construction, contrôles de la page française, essai par un vérificateur neuf, puis commit.
