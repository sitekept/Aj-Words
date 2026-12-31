import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NEXT_ENABLED } from "@/lib/features";
import { Tableau } from "./Tableau";

// The maintainer's private page. Nothing links to it; what protects the data
// is firestore.rules (a document admins/{uid}), not the address.
// Off, not even the title says that the page exists.
export const metadata: Metadata = NEXT_ENABLED
  ? { title: "Mila — tableau de bord", robots: { index: false, follow: false } }
  : {};

export default function TableauPage() {
  if (!NEXT_ENABLED) {
    notFound();
  }
  return <Tableau />;
}
