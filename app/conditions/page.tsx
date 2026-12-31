import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NEXT_ENABLED } from "@/lib/features";
import { MESSAGES } from "@/lib/i18n";
import { Conditions } from "./Conditions";

export const metadata: Metadata = NEXT_ENABLED
  ? { title: `Mila — ${MESSAGES.fr.legal.title}` }
  : {};

export default function ConditionsPage() {
  if (!NEXT_ENABLED) {
    notFound();
  }
  return <Conditions />;
}
