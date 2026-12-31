import type { MetadataRoute } from "next";
import { NEXT_ENABLED } from "@/lib/features";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Mila",
    short_name: "Mila",
    // « Tout reste sur ton appareil » is no longer true once accounts exist.
    description: NEXT_ENABLED
      ? "Révise tes listes de vocabulaire en cartes mémo et teste ta mémoire. Sans compte, ta progression reste sur ton appareil."
      : "Crée tes listes de vocabulaire, révise-les en cartes mémo et teste ta mémoire. Tout reste sur ton appareil.",
    lang: "fr",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#fffaf3",
    theme_color: "#fffaf3",
    orientation: "portrait-primary",
    categories: ["education", "productivity"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any"
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any"
      },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable"
      }
    ]
  };
}
