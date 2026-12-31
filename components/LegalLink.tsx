import type { ReactNode } from "react";

/**
 * To the terms and privacy page, in a tab of its own: it is opened from a
 * dialog or beside an exercise, which must still be there afterwards.
 */
export function LegalLink({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <a href="/conditions" target="_blank" rel="noopener" className={className}>
      {children}
    </a>
  );
}
