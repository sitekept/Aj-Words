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
    fpp: "עקומת התמורה: עקומה יורדת וקעורה בין X ל-Y",
    "production-totale":
      "תפוקה כוללת: עולה עם כמות העובדים, קמורה בהתחלה ולאחר מכן קעורה, עד לנקודת מקסימום",
    "mp-ap":
      "תפוקה שולית ותפוקה ממוצעת: שתי עקומות בצורת U הפוכה, עקומת MP חותכת את AP בנקודת המקסימום שלה",
    "tc-vc":
      "עלות כוללת ועלות משתנה: שתי עקומות עולות שהעלות הקבועה (הקו FC) מפרידה ביניהן; עקומת VC יוצאת מראשית הצירים ועקומת TC מ-FC",
    "couts-unitaires":
      "עלויות ליחידה: עקומות MC, ATC ו-AVC בצורת U; עקומת MC חותכת את AVC ואחר כך את ATC בנקודת המינימום שלהן",
    demande: "עקומת הביקוש: יורדת; כשהמחיר עולה, הכמות המבוקשת יורדת",
    offre: "עקומת ההיצע: עולה, החלק העולה של עקומת MC",
    equilibre: "שיווי משקל: הביקוש D וההיצע S נחתכים בנקודה E",
    engel:
      "עקומות אנגל: עולה עבור מוצר נורמאלי, אנכית עבור מוצר ניטראלי ויורדת עבור מוצר נחות",
    "monopole-mr":
      "מונופול: עקומת ההכנסה השולית MR יוצאת מאותה נקודה כמו הביקוש D, בשיפוע תלול פי שניים"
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
