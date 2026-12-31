import { ImageResponse } from "next/og";
import { NEXT_ENABLED } from "@/lib/features";

// The share card. Without it, the beta link pasted into WhatsApp, iMessage or
// Slack previewed as a bare URL — no title, no image, no description.
// Generated at build time rather than committed as a binary, so the wording and
// the brand colours stay in one place with the rest of the app.

export const alt = "Mila — apprends ton vocabulaire";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "80px",
          background: "#fffaf3",
          color: "#1d1d1f",
          fontFamily: "sans-serif"
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "20px",
            marginBottom: "36px"
          }}
        >
          <svg width="84" height="84" viewBox="0 0 64 64">
            <path
              d="M10 12h44a6 6 0 0 1 6 6v24a6 6 0 0 1-6 6H30l-12 10v-10h-8a6 6 0 0 1-6-6V18a6 6 0 0 1 6-6z"
              fill="#ff5a36"
            />
            <circle cx="24" cy="28" r="5.5" fill="#ffffff" />
            <circle cx="40" cy="28" r="5.5" fill="#ffffff" />
            <circle cx="25" cy="29" r="2.6" fill="#1d1d1f" />
            <circle cx="41" cy="29" r="2.6" fill="#1d1d1f" />
            <path
              d="M26 38q6 5 12 0"
              fill="none"
              stroke="#ffffff"
              strokeLinecap="round"
              strokeWidth="3"
            />
          </svg>
          <div style={{ fontSize: "44px", fontWeight: 800 }}>Mila</div>
        </div>
        <div
          style={{
            fontSize: "62px",
            fontWeight: 700,
            lineHeight: 1.15,
            marginBottom: "28px"
          }}
        >
          Apprends tes mots avec rythme et concentration
        </div>
        <div style={{ fontSize: "32px", color: "#6b5f55", lineHeight: 1.35 }}>
          {/* « Tout reste sur ton appareil » is no longer true with accounts. */}
          {NEXT_ENABLED
            ? "Tes listes, tes cartes mémo, tes quiz. Avec ou sans compte."
            : "Tes listes, tes cartes mémo, tes quiz. Tout reste sur ton appareil."}
        </div>
      </div>
    ),
    size
  );
}
