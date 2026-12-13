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
    fpp: "Frontière des possibilités de production : courbe décroissante et concave entre X et Y",
    "production-totale":
      "Production totale : croissante avec le travail, d'abord convexe puis concave, jusqu'à un maximum",
    "mp-ap":
      "Productivité marginale et moyenne : deux courbes en U inversé, MP coupe AP à son maximum",
    "tc-vc":
      "Coût total et coût variable : deux courbes croissantes séparées par le coût fixe (la droite FC) ; VC part de l'origine, TC de FC",
    "couts-unitaires":
      "Coûts unitaires : MC, ATC et AVC en U ; MC coupe AVC puis ATC à leur minimum",
    demande: "Courbe de demande : décroissante, le prix monte, la quantité demandée baisse",
    offre: "Courbe d'offre : croissante, la branche montante de MC",
    equilibre: "Équilibre : la demande D et l'offre S se coupent au point E",
    engel:
      "Courbes d'Engel : croissante pour un bien normal, verticale pour un bien neutre, décroissante pour un bien inférieur",
    "monopole-mr":
      "Monopole : la recette marginale MR part du même point que la demande D, avec une pente deux fois plus forte"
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
