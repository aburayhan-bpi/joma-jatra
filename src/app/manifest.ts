import { getCachedSiteConfig } from "@/server/modules/system/site-config.service";
import type { MetadataRoute } from "next";

/**
 * Web App Manifest (/manifest.webmanifest)
 * Enables native-like "Add to Home Screen" installation on Android, iOS, and Desktop browsers.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const siteConfig = await getCachedSiteConfig();
  return {
    name: `${siteConfig.siteName} — ${siteConfig.tagline}`,
    short_name: siteConfig.shortName,
    description: siteConfig.tagline,
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6faf7",
    theme_color: "#046c4e",
    categories: ["finance", "productivity"],
    shortcuts: [
      {
        name: "Quick Deposit",
        short_name: "Deposit",
        description: "Submit a new group savings deposit",
        url: "/dashboard/deposits?action=new",
        icons: [
          {
            src: "/icons/icon-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
      {
        name: "Monthly Sheet",
        short_name: "Sheet",
        description: "View monthly group savings progress",
        url: "/dashboard/monthly-sheet",
        icons: [
          {
            src: "/icons/icon-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
        ],
      },
    ],
    icons: [
      {
        src: "/icons/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
