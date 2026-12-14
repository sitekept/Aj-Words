import { Languages } from "lucide-react";
import { Button } from "@/components/ui";
import { useMessages } from "@/lib/i18n/context";

/**
 * The labelled « Langue » control of the two home screens — the welcome
 * screen (ExamPicker) and the library (ListLibrary): reopens the language
 * screen. The topbar keeps its icon-only twin (`.language-toggle`), which a
 * student does not always read as « change the language ».
 */
export function LanguageButton({ onClick }: { onClick: () => void }) {
  const messages = useMessages();
  return (
    <Button
      className="language-button"
      variant="secondary"
      size="sm"
      icon={<Languages size={17} aria-hidden="true" />}
      onClick={onClick}
    >
      {messages.app.languageControl}
    </Button>
  );
}
