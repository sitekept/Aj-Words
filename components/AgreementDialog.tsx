import { LegalLink } from "@/components/LegalLink";
import { TaggedText } from "@/components/TaggedText";
import { Button, Modal } from "@/components/ui";
import { useMessages } from "@/lib/i18n/context";

/** The one agreement (lib/agreement.ts). Closing it answers nothing. */
export function AgreementDialog({
  open,
  onReply,
  onAcceptStart,
  onClose
}: {
  open: boolean;
  /** From the press itself: accepting may go on to Google's window. */
  onReply: (accepted: boolean) => void;
  /** The press on « Accepter » begins: time to prepare what follows it. */
  onAcceptStart?: () => void;
  onClose: () => void;
}) {
  const t = useMessages().agreement;
  return (
    <Modal
      open={open}
      title={t.title}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={() => onReply(false)}>
            {t.refuse}
          </Button>
          <Button onPointerDown={onAcceptStart} onClick={() => onReply(true)}>{t.accept}</Button>
        </>
      }
    >
      <ul className="agreement-points">
        <li>{t.account}</li>
        <li>{t.coach}</li>
        <li>{t.who}</li>
      </ul>
      <p className="agreement-note">
        {t.without}{" "}
        <TaggedText text={t.more} tags={{ 1: (label) => <LegalLink>{label}</LegalLink> }} />
      </p>
    </Modal>
  );
}
