// Hebrew of lib/i18n/fr/sync.ts (pairing another device with a QR code; « QR »
// stays Latin). « code d'association » is « קוד צימוד » throughout.
// `satisfies` makes a missing or extra key a compile error.

import type { SyncMessages } from "../fr/sync.ts";

export const sync = {
  title: "סנכרון מכשיר נוסף",
  copyLink: "העתקת הקישור",
  linkCopied: "הקישור הועתק",
  done: "סיום",
  intro:
    "סרקו את הקוד במצלמה של הטלפון כדי למצוא שם את הרשימות שלכם — בלי חשבון ובלי קוד להקלדה. הקוד עובד פעם אחת בלבד ותוקפו פג אחרי כמה דקות.",
  failed: "לא ניתן ליצור קוד צימוד. בדקו את החיבור לאינטרנט ונסו שוב.",
  qrAlt: "קוד QR לצימוד",
  loading: "יוצרים קוד צימוד…"
} satisfies SyncMessages;
