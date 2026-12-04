"use client";

import { DEFAULT_SITE_CONFIG } from "@/lib/site-config";
import { useGetSiteConfigQuery } from "@/redux/api/system/systemApi";
import { ISiteConfig } from "@/types/global";
import { useEffect } from "react";

/**
 * Returns the live normalized site configuration from RTK Query cache
 * and keeps document title & browser tab favicon synced immediately on client updates.
 */
export function useSiteConfig(): {
  siteConfig: ISiteConfig;
  isLoading: boolean;
} {
  const { data, isLoading } = useGetSiteConfigQuery();
  const siteConfig = data?.data ?? DEFAULT_SITE_CONFIG;

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.title = siteConfig.siteName;

    const hasCustomIcon =
      Boolean(siteConfig.iconLogoUrl) &&
      siteConfig.iconLogoUrl !== DEFAULT_SITE_CONFIG.iconLogoUrl;

    const syncLink = (
      selector: string,
      href: string,
      opts?: { sizes?: string; type?: string },
    ) => {
      const links = Array.from(
        document.querySelectorAll<HTMLLinkElement>(selector),
      );
      if (links.length === 0) {
        const created = document.createElement("link");
        created.rel = selector.includes("apple-touch-icon")
          ? "apple-touch-icon"
          : "icon";
        created.href = href;
        if (opts?.sizes) created.setAttribute("sizes", opts.sizes);
        if (opts?.type) created.type = opts.type;
        document.head.appendChild(created);
        return;
      }

      for (const link of links) {
        if (link.getAttribute("href") !== href) {
          link.setAttribute("href", href);
        }
        if (opts?.sizes) {
          link.setAttribute("sizes", opts.sizes);
        } else {
          link.removeAttribute("sizes");
        }
        if (opts?.type) {
          link.type = opts.type;
        } else {
          link.removeAttribute("type");
        }
      }
    };

    if (hasCustomIcon) {
      syncLink('link[rel="icon"], link[rel="shortcut icon"]', siteConfig.iconLogoUrl);
      syncLink('link[rel="apple-touch-icon"]', siteConfig.iconLogoUrl);
    } else {
      syncLink('link[rel="icon"]:not([sizes="512x512"]), link[rel="shortcut icon"]', "/icons/icon-192x192.png", {
        sizes: "192x192",
        type: "image/png",
      });
      const icon512 = document.querySelector<HTMLLinkElement>(
        'link[rel="icon"][sizes="512x512"]',
      );
      if (icon512) {
        icon512.setAttribute("href", "/icons/icon-512x512.png");
        icon512.type = "image/png";
      }
      syncLink('link[rel="apple-touch-icon"]', "/icons/apple-touch-icon.png", {
        sizes: "180x180",
        type: "image/png",
      });
    }
  }, [siteConfig.siteName, siteConfig.iconLogoUrl]);

  return {
    siteConfig,
    isLoading,
  };
}
