import { cx } from "@/components/ui";
import { useMessages } from "@/lib/i18n/context";

interface BrandLogoProps {
  className?: string;
  title?: string;
}

/**
 * The Mila mark: a speech bubble with two eyes and a smile — the same
 * character as `Mascot`, reduced to a logo. Colours are literal (not CSS
 * variables) so the mark renders the same in the PWA icons generated from it.
 */
export function BrandLogo({ className, title = "Mila" }: BrandLogoProps) {
  const messages = useMessages();
  return (
    <svg
      className={cx("brand-logo", className)}
      viewBox="0 0 64 64"
      role="img"
      aria-label={messages.ui.logo(title)}
      focusable="false"
    >
      <path
        d="M10 12h44a6 6 0 0 1 6 6v24a6 6 0 0 1-6 6H30l-12 10v-10h-8a6 6 0 0 1-6-6V18a6 6 0 0 1 6-6z"
        fill="#FF5A36"
      />
      <circle cx="24" cy="28" r="5.5" fill="#FFFFFF" />
      <circle cx="40" cy="28" r="5.5" fill="#FFFFFF" />
      <circle cx="25" cy="29" r="2.6" fill="#1D1D1F" />
      <circle cx="41" cy="29" r="2.6" fill="#1D1D1F" />
      <path
        d="M26 38q6 5 12 0"
        fill="none"
        stroke="#FFFFFF"
        strokeLinecap="round"
        strokeWidth="3"
      />
    </svg>
  );
}
