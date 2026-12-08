import { resolvePwaIconSet } from "@/lib/site-config";
import { getCachedSiteConfig } from "@/server/modules/system/site-config.service";
import type { MetadataRoute } from "next";

/**
 * Web App Manifest (/manifest.webmanifest)
 * Enables native-like "Add to Home Screen" installation on Android, iOS, and Desktop browsers.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const siteConfig = await getCachedSiteConfig();
  const icons = resolvePwaIconSet(siteConfig.iconLogoUrl);

  const manifestIcons: MetadataRoute.Manifest["icons"] =
    icons.hasCustomIcon && !icons.isCloudinary
      ? [
          {
            src: icons.icon192.url,
            sizes: icons.icon192.sizes,
            ...(icons.icon192.type ? { type: icons.icon192.type } : {}),
            purpose: "any",
          },
        ]
      : [
          {
            src: icons.icon192.url,
            sizes: icons.icon192.sizes,
            ...(icons.icon192.type ? { type: icons.icon192.type } : {}),
            purpose: "any",
          },
          ...(!icons.hasCustomIcon
            ? [
                {
                  src: icons.icon192.url,
                  sizes: icons.icon192.sizes,
                  ...(icons.icon192.type ? { type: icons.icon192.type } : {}),
                  purpose: "maskable" as const,
                },
              ]
            : []),
          {
            src: icons.icon512.url,
            sizes: icons.icon512.sizes,
            ...(icons.icon512.type ? { type: icons.icon512.type } : {}),
            purpose: "any",
          },
          ...(!icons.hasCustomIcon
            ? [
                {
                  src: icons.icon512.url,
                  sizes: icons.icon512.sizes,
                  ...(icons.icon512.type ? { type: icons.icon512.type } : {}),
                  purpose: "maskable" as const,
                },
              ]
            : []),
        ];

  const shortcutIcon = {
    src: icons.icon192.url,
    sizes: icons.icon192.sizes,
    ...(icons.icon192.type ? { type: icons.icon192.type } : {}),
  };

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
        icons: [shortcutIcon],
      },
      {
        name: "Monthly Sheet",
        short_name: "Sheet",
        description: "View monthly group savings progress",
        url: "/dashboard/monthly-sheet",
        icons: [shortcutIcon],
      },
    ],
    icons: manifestIcons,
  };
}
