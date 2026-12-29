// What the built-in drawings show, in words (lib/figures.ts, lib/rich-text.ts):
// the SVG's aria-label, and what plainText() puts in place of the drawing
// (speech, search, accessible labels). One entry per registered name; the
// keys are the names written in the cards (`[[fig:cloche]]`): never rename
// them. lib/i18n-accessors.test.ts checks that every registered drawing has
// one, and only those.

export const figures = {
  alt: {
    // Distribution curves.
    cloche: "Courbe en cloche, symétrique",
    "bimodale-u": "Courbe en U : deux pics, aux valeurs basses et aux valeurs hautes",
    uniforme: "Distribution uniforme : même hauteur partout",
    "asym-positive": "Courbe asymétrique, queue à droite",
    "asym-negative": "Courbe asymétrique, queue à gauche",
    multimodale: "Courbe multimodale : plusieurs pics",
    "cloche-mesures": "Courbe en cloche : moyenne, médiane et mode au même endroit",
    "asym-positive-mesures": "Queue à droite : le mode, puis la médiane, puis la moyenne",
    "asym-negative-mesures": "Queue à gauche : la moyenne, puis la médiane, puis le mode",
    // Plots.
    "prix-max":
      "Prix plafond : la droite Pmax sous l'équilibre E coupe l'offre S à gauche (quantité échangée) et la demande D à droite ; l'écart est l'excès de demande",
    "prix-min":
      "Prix plancher : la droite Pmin au-dessus de l'équilibre E coupe la demande D à gauche (quantité échangée) et l'offre S à droite ; l'écart est l'excès d'offre",
    "ouverture-import":
      "Ouverture aux importations : la droite du prix mondial P* sous l'équilibre E coupe l'offre locale S à gauche et la demande D à droite ; l'écart est importé",
    ogive:
      "Graphique cumulé : polygone croissant des fréquences cumulées aux bornes supérieures des classes, de 0 à n ; la médiane se lit là où F atteint n/2",
    fpp: "Courbe décroissante de Y vers X, bombée vers l'extérieur",
    "production-totale":
      "Production totale : croissante avec le travail, d'abord convexe puis concave, jusqu'à un maximum",
    "mp-ap":
      "Productivité marginale et moyenne : deux courbes en U inversé, MP coupe AP à son maximum",
    "tc-vc":
      "Coût total et coût variable : deux courbes croissantes séparées par le coût fixe (la droite FC) ; VC part de l'origine, TC de FC",
    "couts-unitaires":
      "Coûts unitaires : MC, ATC et AVC en U ; MC coupe AVC puis ATC à leur minimum",
    demande: "Droite D décroissante : quand P monte, X baisse",
    offre: "Droite S croissante : quand P monte, X monte",
    equilibre: "D et S se croisent ; le point E est au croisement",
    engel:
      "Courbes d'Engel : croissante pour un bien normal, verticale pour un bien neutre, décroissante pour un bien inférieur",
    "monopole-mr":
      "Monopole : la recette marginale MR part du même point que la demande D, avec une pente deux fois plus forte",
    // The micro-economics graphs and their wrong versions (lib/figures-micro.ts):
    // what is drawn, never the notion it answers.
    "fpp-lineaire": "Droite décroissante de Y vers X",
    "fpp-coudee": "Ligne décroissante en deux segments : pente douce, puis pente forte",
    "fpp-coudee-inverse": "Ligne décroissante en deux segments : pente forte, puis pente douce",
    "fpp-convexe": "Courbe décroissante de Y vers X, creusée vers l'origine",
    "fpp-croissante": "Droite croissante : X et Y montent ensemble",
    "fpp-point-dedans": "Ligne décroissante en deux segments ; le point A est à l'intérieur, sous la ligne",
    "fpp-point-dessus": "Ligne décroissante en deux segments ; le point A est sur la ligne, à la cassure",
    "fpp-point-dehors": "Ligne décroissante en deux segments ; le point A est à l'extérieur, au-dessus de la ligne",
    "fpp-point-segment": "Ligne décroissante en deux segments ; le point A est sur la ligne, plus bas que la cassure",
    "fpp-ymax-yc": "Point C sur la ligne ; en gras sur l'axe Y, de la hauteur de C jusqu'au maximum",
    "fpp-yc": "Point C sur la ligne ; en gras sur l'axe Y, de l'origine jusqu'à la hauteur de C",
    "fpp-xmax-xc": "Point C sur la ligne ; en gras sur l'axe X, de C jusqu'au maximum",
    "fpp-xc": "Point C sur la ligne ; en gras sur l'axe X, de l'origine jusqu'à C",
    "mp-monte-baisse": "Courbe MP selon L : elle monte un peu, puis baisse",
    "mp-croissante": "Courbe MP selon L : elle monte toujours",
    "mp-constante": "Courbe MP selon L : elle reste horizontale",
    "mp-baisse-monte": "Courbe MP selon L : elle baisse un peu, puis monte",
    "mc-croissante": "Courbe MC selon X : elle monte toujours",
    "mc-decroissante": "Courbe MC selon X : elle baisse toujours",
    "mc-constante": "Courbe MC selon X : elle reste horizontale",
    "mc-monte-baisse": "Courbe MC selon X : elle monte un peu, puis baisse",
    "marches-croissantes": "Escalier S : quatre marches de plus en plus hautes",
    "marches-decroissantes": "Escalier S : quatre marches de plus en plus basses",
    "marches-plates": "Ligne S : quatre marches à la même hauteur",
    "marches-desordre": "Escalier S : la deuxième marche est plus haute que la troisième",
    "aire-rectangle": "Droite S croissante et ligne de prix P ; aire colorée : le rectangle sous P, jusqu'à leur croisement",
    "aire-sous-s": "Droite S croissante et ligne de prix P ; aire colorée : sous S, jusqu'à leur croisement",
    "aire-entre-p-s": "Droite S croissante et ligne de prix P ; aire colorée : entre P et S, avant leur croisement",
    "aire-apres-x": "Droite S croissante et ligne de prix P ; aire colorée : entre P et S, après leur croisement",
    "offre-decroissante": "Droite S décroissante : quand P monte, X baisse",
    "offre-verticale": "Droite S verticale : X ne change pas avec P",
    "offre-horizontale": "Droite S horizontale : un seul prix P",
    "demande-croissante": "Droite D croissante : quand P monte, X monte",
    "demande-verticale": "Droite D verticale : X ne change pas avec P",
    "demande-horizontale": "Droite D horizontale : un seul prix P",
    "d-le-long": "Une seule droite D ; le point passe de A à B, plus bas et plus à droite sur D",
    "s-le-long": "Une seule droite S ; le point passe de A à B, plus haut et plus à droite sur S",
    "d-deplacee": "Deux droites décroissantes : D, et D′ à sa droite",
    "s-deplacee": "Deux droites croissantes : S, et S′ à sa droite",
    "d-droite": "D et S se croisent ; une nouvelle droite D′ est à droite de D",
    "d-gauche": "D et S se croisent ; une nouvelle droite D′ est à gauche de D",
    "s-droite": "D et S se croisent ; une nouvelle droite S′ est à droite de S",
    "s-gauche": "D et S se croisent ; une nouvelle droite S′ est à gauche de S",
    "equilibre-offre-haut": "D et S se croisent ; le point E est sur S, au-dessus du croisement",
    "equilibre-demande-haut": "D et S se croisent ; le point E est sur D, au-dessus du croisement",
    "equilibre-demande-bas": "D et S se croisent ; le point E est sur D, sous le croisement",
    "prix-bas-ecart": "Prix P₁ sous le croisement de D et S ; en gras, de S jusqu'à D",
    "prix-bas-offert": "Prix P₁ sous le croisement de D et S ; en gras, de l'axe jusqu'à S",
    "prix-bas-demande": "Prix P₁ sous le croisement de D et S ; en gras, de l'axe jusqu'à D",
    "prix-haut-ecart": "Prix P₁ au-dessus du croisement de D et S ; en gras, de D jusqu'à S",
    "prix-haut-offert": "Prix P₁ au-dessus du croisement de D et S ; en gras, de l'axe jusqu'à S",
    "prix-haut-demande": "Prix P₁ au-dessus du croisement de D et S ; en gras, de l'axe jusqu'à D",
    "nuage-positif-fort": "Dix points serrés autour d'une droite qui monte",
    "nuage-positif-faible": "Dix points très écartés, un peu plus hauts vers la droite",
    "nuage-negatif": "Dix points de plus en plus bas vers la droite",
    "nuage-nul": "Dix points éparpillés, sans direction",
    "regression-erreur":
      "Cinq points et la droite Ŷ ; en gras, la distance verticale entre un point et la droite",
    "histogramme-inegal":
      "Quatre rectangles accolés de largeurs différentes ; le plus haut est étroit, le plus large est le plus bas"
  },
  /**
   * A T-account (`[[T:…]]`) in words. The side names חובה / זכות are the
   * course's own notation, in both languages.
   */
  tAccount: (account: {
    title: string;
    debit: readonly string[];
    credit: readonly string[];
    balance: string;
  }) => {
    const side = (entries: readonly string[]) => (entries.length ? entries.join(", ") : "rien");
    return `Compte en T ${account.title} — חובה : ${side(account.debit)} ; זכות : ${side(account.credit)} ; solde ${account.balance}`;
  }
};

export type FiguresMessages = typeof figures;
