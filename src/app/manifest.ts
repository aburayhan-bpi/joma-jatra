import { DEFAULT_SITE_CONFIG } from "@/lib/site-config";
import { getCachedSiteConfig } from "@/server/modules/system/site-config.service";
import type { MetadataRoute } from "next";

function inferIconMimeType(url: string): string | undefined {
  const clean = url.split("?")[0]?.toLowerCase() || "";
  if (clean.endsWith(".png")) return "image/png";
  if (clean.endsWith(".jpg") || clean.endsWith(".jpeg")) return "image/jpeg";
  if (clean.endsWith(".webp")) return "image/webp";
  return undefined;
}

/**
 * Web App Manifest (/manifest.webmanifest)
 * Enables native-like "Add to Home Screen" installation on Android, iOS, and Desktop browsers.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const siteConfig = await getCachedSiteConfig();
  const hasCustomIcon =
    siteConfig.iconLogoUrl &&
    siteConfig.iconLogoUrl !== DEFAULT_SITE_CONFIG.iconLogoUrl;
  const customMime = hasCustomIcon
    ? inferIconMimeType(siteConfig.iconLogoUrl)
    : undefined;
  const manifestIcons: MetadataRoute.Manifest["icons"] = hasCustomIcon
    ? [
        {
          src: siteConfig.iconLogoUrl,
          sizes: "any",
          ...(customMime ? { type: customMime } : {}),
          purpose: "any",
        },
      ]
    : [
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
      ];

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
          hasCustomIcon
            ? {
                src: siteConfig.iconLogoUrl,
                sizes: "any",
                ...(customMime ? { type: customMime } : {}),
              }
            : {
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
          hasCustomIcon
            ? {
                src: siteConfig.iconLogoUrl,
                sizes: "any",
                ...(customMime ? { type: customMime } : {}),
              }
            : {
                src: "/icons/icon-192x192.png",
                sizes: "192x192",
                type: "image/png",
              },
        ],
      },
    ],
    icons: manifestIcons,
  };
}
