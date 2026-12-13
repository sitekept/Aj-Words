"use client";

import { useEffect, useState, type ReactNode } from "react";
import { EllipsisVertical, Share, Smartphone } from "lucide-react";
import { TaggedText } from "@/components/TaggedText";
import { cx } from "@/components/ui";
import { useMessages } from "@/lib/i18n/context";

type Browser = "safari" | "chrome";

const BROWSERS: ReadonlyArray<{ id: Browser; label: string; device: string }> =
  [
    { id: "safari", label: "Safari", device: "iPhone" },
    { id: "chrome", label: "Chrome", device: "Android" },
  ];

// The tab that matches the phone in hand. Chrome on iPhone (CriOS) gets the
// Chrome tab, whose last step covers it. Server render and desktops: Safari.
const detectBrowser = (): Browser => {
  if (typeof navigator === "undefined") {
    return "safari";
  }
  const ua = navigator.userAgent;
  return /Android|CriOS/i.test(ua) ? "chrome" : "safari";
};

/**
 * « Ajouter l'app sur ton téléphone »: how to install the PWA from Safari
 * and from Chrome. A closed <details> in the hero, so it costs one line until
 * opened; hidden by CSS once the app already runs installed (display-mode:
 * standalone), where the advice would be pointless.
 */
export function InstallAppGuide() {
  const messages = useMessages();
  const [browser, setBrowser] = useState<Browser>("safari");

  useEffect(() => {
    setBrowser(detectBrowser());
  }, []);

  const guide = messages.installGuide;
  const bold = (text: ReactNode) => <strong>{text}</strong>;
  const shareIcon = () => (
    <Share size={16} aria-hidden="true" className="install-guide-icon" />
  );

  return (
    <details className="install-guide">
      <summary>
        <Smartphone size={18} aria-hidden="true" />
        <span>{guide.summary}</span>
      </summary>

      <div className="install-guide-body">
        <p>{guide.intro}</p>

        <div
          className="install-guide-switch"
          role="group"
          aria-label={guide.browserGroup}
        >
          {BROWSERS.map((option) => (
            <button
              key={option.id}
              type="button"
              className={cx(
                "install-guide-tab",
                browser === option.id && "install-guide-tab-active",
              )}
              aria-pressed={browser === option.id}
              onClick={() => setBrowser(option.id)}
            >
              <strong>{option.label}</strong>
              <span>{option.device}</span>
            </button>
          ))}
        </div>

        {browser === "safari" ? (
          <ol className="install-guide-steps" aria-label={guide.safari.stepsLabel}>
            <li>
              <TaggedText text={guide.safari.open} tags={{ 1: bold }} />
            </li>
            <li>
              <TaggedText
                text={guide.safari.share}
                tags={{ 1: bold, 2: shareIcon, 3: bold }}
              />
            </li>
            <li>
              <TaggedText text={guide.safari.home} tags={{ 1: bold }} />
            </li>
            <li>
              <TaggedText text={guide.safari.add} tags={{ 1: bold }} />
            </li>
          </ol>
        ) : (
          <ol className="install-guide-steps" aria-label={guide.chrome.stepsLabel}>
            <li>
              <TaggedText text={guide.chrome.open} tags={{ 1: bold }} />
            </li>
            <li>
              <TaggedText
                text={guide.chrome.menu}
                tags={{
                  1: () => (
                    <EllipsisVertical
                      size={16}
                      aria-hidden="true"
                      className="install-guide-icon"
                    />
                  ),
                }}
              />
            </li>
            <li>
              <TaggedText text={guide.chrome.home} tags={{ 1: bold, 2: bold }} />
            </li>
            <li>
              <TaggedText
                text={guide.chrome.confirm}
                tags={{ 1: bold, 2: bold, 3: shareIcon }}
              />
            </li>
          </ol>
        )}
      </div>
    </details>
  );
}
