"use client";

import { DEFAULT_SITE_CONFIG } from "@/lib/site-config";
import { useGetSiteConfigQuery } from "@/redux/api/system/systemApi";
import { ISiteConfig } from "@/types/global";

/**
 * Returns the live normalized site configuration from RTK Query cache,
 * seamlessly falling back to DEFAULT_SITE_CONFIG while loading or offline.
 */
export function useSiteConfig(): {
  siteConfig: ISiteConfig;
  isLoading: boolean;
} {
  const { data, isLoading } = useGetSiteConfigQuery();
  return {
    siteConfig: data?.data ?? DEFAULT_SITE_CONFIG,
    isLoading,
  };
}
