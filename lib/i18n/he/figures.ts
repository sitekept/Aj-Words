// Hebrew of lib/i18n/fr/figures.ts: what the built-in drawings show, in words
// (a screen reader says them; they are also a card's plainText). The terms
// are the course's own, as in the Hebrew cards of the bundle (« עקומת
// התמורה », « מחיר מקסימום », « זנב ימני »). The drawings are not mirrored
// in the Hebrew version: « משמאל » / « מימין » are the drawing's own sides,
// and an order along the horizontal axis says « משמאל לימין ».
// `satisfies` makes a missing or extra key a compile error.

import type { FiguresMessages } from "../fr/figures.ts";

export const figures = {
  alt: {
    // Distribution curves (statistics course).
    cloche: "עקומה פעמונית, סימטרית",
    "bimodale-u": "עקומת U: שני שיאים, בערכים הנמוכים ובערכים הגבוהים",
    uniforme: "התפלגות אחידה: אותו גובה בכל הערכים",
    "asym-positive": "עקומה א-סימטרית, זנב ימני",
    "asym-negative": "עקומה א-סימטרית, זנב שמאלי",
    multimodale: "עקומה רב שיאית: כמה שיאים",
    "cloche-mesures": "עקומה פעמונית: הממוצע, החציון והשכיח באותה נקודה",
    // « puis » in French runs left to right, along the axis: said outright,
    // or a Hebrew reader would take the order from the right.
    "asym-positive-mesures": "זנב ימני: משמאל לימין, השכיח, החציון והממוצע",
    "asym-negative-mesures": "זנב שמאלי: משמאל לימין, הממוצע, החציון והשכיח",
    // Plots (micro-economics and statistics courses).
    "prix-max":
      "מחיר מקסימום: הקו Pmax מתחת לשיווי המשקל E חותך את ההיצע S משמאל (הכמות הנסחרת) ואת הביקוש D מימין; הפער הוא עודף הביקוש",
    "prix-min":
      "מחיר מינימום: הקו Pmin מעל שיווי המשקל E חותך את הביקוש D משמאל (הכמות הנסחרת) ואת ההיצע S מימין; הפער הוא עודף ההיצע",
    // The left-to-right mark keeps the star on the right of « P* ».
    "ouverture-import":
      "פתיחת שוק ליבוא: קו המחיר העולמי P*\u200e מתחת לשיווי המשקל E חותך את ההיצע המקומי S משמאל ואת הביקוש D מימין; הפער מיובא",
    ogive:
      "גרף מצטבר: מצולע עולה של השכיחויות המצטברות בגבולות העליונים של המחלקות, מ-0 עד n; החציון נקרא בנקודה שבה F מגיעה ל-n/2",
    fpp: "עקומה יורדת מ-Y אל X, בולטת כלפי חוץ",
    "production-totale":
      "תפוקה כוללת: עולה עם כמות העובדים, קמורה בהתחלה ולאחר מכן קעורה, עד לנקודת מקסימום",
    "mp-ap":
      "תפוקה שולית ותפוקה ממוצעת: שתי עקומות בצורת U הפוכה, עקומת MP חותכת את AP בנקודת המקסימום שלה",
    "tc-vc":
      "עלות כוללת ועלות משתנה: שתי עקומות עולות שהעלות הקבועה (הקו FC) מפרידה ביניהן; עקומת VC יוצאת מראשית הצירים ועקומת TC מ-FC",
    "couts-unitaires":
      "עלויות ליחידה: עקומות MC, ATC ו-AVC בצורת U; עקומת MC חותכת את AVC ואחר כך את ATC בנקודת המינימום שלהן",
    demande: "קו D יורד: כש-P עולה, X יורד",
    offre: "קו S עולה: כש-P עולה, X עולה",
    equilibre: "D ו-S נחתכים; הנקודה E בנקודת החיתוך",
    engel:
      "עקומות אנגל: עולה עבור מוצר נורמאלי, אנכית עבור מוצר ניטראלי ויורדת עבור מוצר נחות",
    "monopole-mr":
      "מונופול: עקומת ההכנסה השולית MR יוצאת מאותה נקודה כמו הביקוש D, בשיפוע תלול פי שניים",
    // The micro-economics graphs and their wrong versions (lib/figures-micro.ts):
    // what is drawn, never the notion it answers.
    "fpp-lineaire": "קו ישר יורד מ-Y אל X",
    "fpp-coudee": "קו יורד בשני קטעים: שיפוע מתון ואחריו שיפוע תלול",
    "fpp-coudee-inverse": "קו יורד בשני קטעים: שיפוע תלול ואחריו שיפוע מתון",
    "fpp-convexe": "עקומה יורדת מ-Y אל X, שקועה לכיוון ראשית הצירים",
    "fpp-croissante": "קו ישר עולה: X ו-Y עולים יחד",
    "fpp-point-dedans": "קו יורד בשני קטעים; הנקודה A בפנים, מתחת לקו",
    "fpp-point-dessus": "קו יורד בשני קטעים; הנקודה A על הקו, בנקודת השבירה",
    "fpp-point-dehors": "קו יורד בשני קטעים; הנקודה A בחוץ, מעל הקו",
    "fpp-point-segment": "קו יורד בשני קטעים; הנקודה A על הקו, מתחת לנקודת השבירה",
    "fpp-ymax-yc": "הנקודה C על הקו; מודגש על ציר Y, מהגובה של C ועד המקסימום",
    "fpp-yc": "הנקודה C על הקו; מודגש על ציר Y, מראשית הצירים ועד הגובה של C",
    "fpp-xmax-xc": "הנקודה C על הקו; מודגש על ציר X, מ-C ועד המקסימום",
    "fpp-xc": "הנקודה C על הקו; מודגש על ציר X, מראשית הצירים ועד C",
    "mp-monte-baisse": "עקומת MP לפי L: עולה מעט ואחר כך יורדת",
    "mp-croissante": "עקומת MP לפי L: עולה כל הזמן",
    "mp-constante": "עקומת MP לפי L: נשארת אופקית",
    "mp-baisse-monte": "עקומת MP לפי L: יורדת מעט ואחר כך עולה",
    "mc-croissante": "עקומת MC לפי X: עולה כל הזמן",
    "mc-decroissante": "עקומת MC לפי X: יורדת כל הזמן",
    "mc-constante": "עקומת MC לפי X: נשארת אופקית",
    "mc-monte-baisse": "עקומת MC לפי X: עולה מעט ואחר כך יורדת",
    "marches-croissantes": "מדרגות S: ארבע מדרגות שכל אחת גבוהה מהקודמת",
    "marches-decroissantes": "מדרגות S: ארבע מדרגות שכל אחת נמוכה מהקודמת",
    "marches-plates": "קו S: ארבע מדרגות באותו גובה",
    "marches-desordre": "מדרגות S: המדרגה השנייה גבוהה מהשלישית",
    "aire-rectangle": "קו S עולה וקו מחיר P; השטח הצבוע: המלבן שמתחת ל-P, עד נקודת החיתוך",
    "aire-sous-s": "קו S עולה וקו מחיר P; השטח הצבוע: מתחת ל-S, עד נקודת החיתוך",
    "aire-entre-p-s": "קו S עולה וקו מחיר P; השטח הצבוע: בין P ל-S, לפני נקודת החיתוך",
    "aire-apres-x": "קו S עולה וקו מחיר P; השטח הצבוע: בין P ל-S, אחרי נקודת החיתוך",
    "offre-decroissante": "קו S יורד: כש-P עולה, X יורד",
    "offre-verticale": "קו S אנכי: X לא משתנה עם P",
    "offre-horizontale": "קו S אופקי: מחיר P אחד בלבד",
    "demande-croissante": "קו D עולה: כש-P עולה, X עולה",
    "demande-verticale": "קו D אנכי: X לא משתנה עם P",
    "demande-horizontale": "קו D אופקי: מחיר P אחד בלבד",
    "d-le-long": "קו D אחד; הנקודה עוברת מ-A ל-B, נמוך יותר וימינה יותר על D",
    "s-le-long": "קו S אחד; הנקודה עוברת מ-A ל-B, גבוה יותר וימינה יותר על S",
    "d-deplacee": "שני קווים יורדים: D, ומימינו D′",
    "s-deplacee": "שני קווים עולים: S, ומימינו S′",
    "d-droite": "D ו-S נחתכים; קו חדש D′ מימין ל-D",
    "d-gauche": "D ו-S נחתכים; קו חדש D′ משמאל ל-D",
    "s-droite": "D ו-S נחתכים; קו חדש S′ מימין ל-S",
    "s-gauche": "D ו-S נחתכים; קו חדש S′ משמאל ל-S",
    "equilibre-offre-haut": "D ו-S נחתכים; הנקודה E על S, מעל נקודת החיתוך",
    "equilibre-demande-haut": "D ו-S נחתכים; הנקודה E על D, מעל נקודת החיתוך",
    "equilibre-demande-bas": "D ו-S נחתכים; הנקודה E על D, מתחת לנקודת החיתוך",
    "prix-bas-ecart": "המחיר P₁ מתחת לנקודת החיתוך של D ו-S; מודגש מ-S ועד D",
    "prix-bas-offert": "המחיר P₁ מתחת לנקודת החיתוך של D ו-S; מודגש מהציר ועד S",
    "prix-bas-demande": "המחיר P₁ מתחת לנקודת החיתוך של D ו-S; מודגש מהציר ועד D",
    "prix-haut-ecart": "המחיר P₁ מעל נקודת החיתוך של D ו-S; מודגש מ-D ועד S",
    "prix-haut-offert": "המחיר P₁ מעל נקודת החיתוך של D ו-S; מודגש מהציר ועד S",
    "prix-haut-demande": "המחיר P₁ מעל נקודת החיתוך של D ו-S; מודגש מהציר ועד D",
    "nuage-positif-fort": "עשר נקודות צמודות לקו ישר עולה",
    "nuage-positif-faible": "עשר נקודות מפוזרות מאוד, מעט גבוהות יותר בצד ימין",
    "nuage-negatif": "עשר נקודות שהולכות ויורדות לכיוון ימין",
    "nuage-nul": "עשר נקודות מפוזרות בלי כיוון",
    "regression-erreur":
      "חמש נקודות והקו Ŷ; מודגש המרחק האנכי בין נקודה אחת לקו",
    "histogramme-inegal":
      "ארבעה מלבנים צמודים ברוחב שונה; הגבוה ביותר צר, והרחב ביותר הוא הנמוך ביותר"
  },
  /**
   * A T-account (`[[T:…]]`) in words: « כרטיס T של מזומנים — חובה: …;
   * זכות: …; יתרה 204,000 (חובה) ». The balance arrives with its side.
   */
  tAccount: (account: {
    title: string;
    debit: readonly string[];
    credit: readonly string[];
    balance: string;
  }) => {
    const side = (entries: readonly string[]) =>
      entries.length ? entries.join(", ") : "אין רישומים";
    return `כרטיס T של ${account.title} — חובה: ${side(account.debit)}; זכות: ${side(account.credit)}; יתרה ${account.balance}`;
  }
} satisfies FiguresMessages;
