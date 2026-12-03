"use client";

import { useEffect, useState } from "react";
import { EllipsisVertical, Share, Smartphone } from "lucide-react";
import { cx } from "@/components/ui";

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
 * « Ajouter l'app sur votre téléphone »: how to install the PWA from Safari
 * and from Chrome. A closed <details> in the hero, so it costs one line until
 * opened; hidden by CSS once the app already runs installed (display-mode:
 * standalone), where the advice would be pointless.
 */
export function InstallAppGuide() {
  const [browser, setBrowser] = useState<Browser>("safari");

  useEffect(() => {
    setBrowser(detectBrowser());
  }, []);

  return (
    <details className="install-guide">
      <summary>
        <Smartphone size={18} aria-hidden="true" />
        <span>Ajouter l’app sur votre téléphone</span>
      </summary>

      <div className="install-guide-body">
        <p>
          Une icône sur l’écran d’accueil, en plein écran, et vos révisions
          marchent même hors connexion. Aucun store, aucun compte.
        </p>

        <div
          className="install-guide-switch"
          role="group"
          aria-label="Navigateur"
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
          <ol className="install-guide-steps" aria-label="Étapes sur Safari">
            <li>
              Ouvrez AJ Words dans <strong>Safari</strong>.
            </li>
            <li>
              Touchez le bouton <strong>Partager</strong>{" "}
              <Share
                size={16}
                aria-hidden="true"
                className="install-guide-icon"
              />{" "}
              (le carré avec une flèche vers le haut). Si vous ne le voyez pas,
              touchez d’abord <strong>•••</strong> à côté de la barre d’adresse.
            </li>
            <li>
              Faites défiler et touchez{" "}
              <strong>« Sur l’écran d’accueil »</strong>.
            </li>
            <li>
              Laissez « Ouvrir comme app web » activé, puis touchez{" "}
              <strong>« Ajouter »</strong>.
            </li>
          </ol>
        ) : (
          <ol className="install-guide-steps" aria-label="Étapes sur Chrome">
            <li>
              Ouvrez AJ Words dans <strong>Chrome</strong>.
            </li>
            <li>
              Touchez le menu{" "}
              <EllipsisVertical
                size={16}
                aria-hidden="true"
                className="install-guide-icon"
              />{" "}
              en haut à droite.
            </li>
            <li>
              Touchez <strong>« Ajouter à l’écran d’accueil »</strong> (ou{" "}
              <strong>« Installer l’application »</strong>).
            </li>
            <li>
              Confirmez avec <strong>« Installer »</strong>. Sur iPhone, Chrome
              passe par le bouton <strong>Partager</strong>{" "}
              <Share
                size={16}
                aria-hidden="true"
                className="install-guide-icon"
              />{" "}
              de la barre d’adresse, puis « Ajouter à l’écran d’accueil ».
            </li>
          </ol>
        )}
      </div>
    </details>
  );
}
