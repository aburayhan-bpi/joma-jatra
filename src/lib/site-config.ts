import { AnnouncementTone } from "@/types/backend";
import { ISiteConfig } from "@/types/global";

/**
 * Default JomaJatra site configuration used across server/client fallbacks
 * and the "Reset to Defaults" action.
 */
export const DEFAULT_SITE_CONFIG: ISiteConfig = {
  siteName: "JomaJatra",
  shortName: "JomaJatra",
  tagline: "Group Savings & Money Management Ledger",
  headerSubtitle: "JomaJatra Savings Ledger",
  logoUrl: "/joma-jatra.png",
  iconLogoUrl: "/joma-jatra-icononly.png",
  supportEmail: "",
  earlyBirdCutoffDay: 5,
  quickDepositAmounts: [50, 100, 200, 500, 1000],
  announcementEnabled: false,
  announcementTone: "INFO",
  announcementText: "",
  auditFreezeEnabled: false,
  auditFreezeReason:
    "Monthly ledger audit is in progress. New deposit & return submissions are temporarily paused.",
};

/**
 * Validates that a brand image URL is either a safe root-relative asset path
 * (e.g. "/joma-jatra.png") or an https/http URL (e.g. Cloudinary).
 */
export function isSafeBrandImageUrl(raw: string | null | undefined): boolean {
  const trimmed = (raw || "").trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed.length > 1;
  }
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

/**
 * Merges partial persisted config with safe defaults so no UI or rule
 * ever crashes or renders broken assets when fields are empty or missing.
 */
export function normalizeSiteConfig(
  raw?: Partial<ISiteConfig> | null,
): ISiteConfig {
  const cleanText = (val: unknown, fallback: string) =>
    typeof val === "string" && val.trim().length > 0 ? val.trim() : fallback;

  const cleanOptionalText = (val: unknown, fallback = "") =>
    typeof val === "string" ? val.trim() : fallback;

  const parsedAmounts = Array.isArray(raw?.quickDepositAmounts)
    ? raw.quickDepositAmounts
        .map((n) => Math.round(Number(n)))
        .filter((n) => Number.isFinite(n) && n > 0 && n <= 10000000)
        .filter((n, idx, arr) => arr.indexOf(n) === idx)
        .sort((a, b) => a - b)
        .slice(0, 8)
    : [];

  const cutoffRaw = Number(raw?.earlyBirdCutoffDay);
  const earlyBirdCutoffDay =
    Number.isInteger(cutoffRaw) && cutoffRaw >= 1 && cutoffRaw <= 15
      ? cutoffRaw
      : DEFAULT_SITE_CONFIG.earlyBirdCutoffDay;

  const tone: AnnouncementTone =
    raw?.announcementTone === "WARNING" || raw?.announcementTone === "URGENT"
      ? raw.announcementTone
      : "INFO";

  return {
    siteName: cleanText(raw?.siteName, DEFAULT_SITE_CONFIG.siteName),
    shortName: cleanText(raw?.shortName, DEFAULT_SITE_CONFIG.shortName),
    tagline: cleanText(raw?.tagline, DEFAULT_SITE_CONFIG.tagline),
    headerSubtitle: cleanText(
      raw?.headerSubtitle,
      DEFAULT_SITE_CONFIG.headerSubtitle,
    ),
    logoUrl: isSafeBrandImageUrl(raw?.logoUrl)
      ? raw!.logoUrl!.trim()
      : DEFAULT_SITE_CONFIG.logoUrl,
    iconLogoUrl: isSafeBrandImageUrl(raw?.iconLogoUrl)
      ? raw!.iconLogoUrl!.trim()
      : DEFAULT_SITE_CONFIG.iconLogoUrl,
    supportEmail: cleanOptionalText(
      raw?.supportEmail,
      DEFAULT_SITE_CONFIG.supportEmail,
    ).toLowerCase(),
    earlyBirdCutoffDay,
    quickDepositAmounts:
      parsedAmounts.length > 0
        ? parsedAmounts
        : [...DEFAULT_SITE_CONFIG.quickDepositAmounts],
    announcementEnabled: Boolean(raw?.announcementEnabled),
    announcementTone: tone,
    announcementText: cleanOptionalText(raw?.announcementText, ""),
    auditFreezeEnabled: Boolean(raw?.auditFreezeEnabled),
    auditFreezeReason: cleanText(
      raw?.auditFreezeReason,
      DEFAULT_SITE_CONFIG.auditFreezeReason,
    ),
  };
}

function inferImageMimeType(url: string): string | undefined {
  const clean = url.split("?")[0]?.toLowerCase() || "";
  if (clean.endsWith(".png")) return "image/png";
  if (clean.endsWith(".jpg") || clean.endsWith(".jpeg")) return "image/jpeg";
  if (clean.endsWith(".webp")) return "image/webp";
  return undefined;
}

function toCloudinarySizedPngUrl(
  rawUrl: string,
  size: number,
  bgHex?: string,
): string | null {
  const match = rawUrl.match(
    /^(https?:\/\/res\.cloudinary\.com\/[^/]+\/image\/upload\/)(.+)$/i,
  );
  if (!match) return null;
  const [, prefix, rest] = match;
  const bgPart = bgHex ? `,b_rgb:${bgHex}` : "";
  return `${prefix}c_pad,w_${size},h_${size}${bgPart},f_png/${rest}`;
}

export interface PwaResolvedIconEntry {
  url: string;
  sizes: string;
  type?: string;
}

/**
 * Resolves exact 192x192 PNG, 512x512 PNG, and 180x180 Apple Touch icons so Android
 * WebAPK updates and browser favicons stay reliable whenever the site icon changes.
 */
export function resolvePwaIconSet(iconLogoUrl?: string | null): {
  hasCustomIcon: boolean;
  isCloudinary: boolean;
  icon192: PwaResolvedIconEntry;
  icon512: PwaResolvedIconEntry;
  appleTouch: PwaResolvedIconEntry;
} {
  const trimmed = (iconLogoUrl || "").trim();
  const hasCustomIcon =
    Boolean(trimmed) &&
    trimmed !== DEFAULT_SITE_CONFIG.iconLogoUrl &&
    isSafeBrandImageUrl(trimmed);

  if (!hasCustomIcon) {
    return {
      hasCustomIcon: false,
      isCloudinary: false,
      icon192: {
        url: "/icons/icon-192x192.png",
        sizes: "192x192",
        type: "image/png",
      },
      icon512: {
        url: "/icons/icon-512x512.png",
        sizes: "512x512",
        type: "image/png",
      },
      appleTouch: {
        url: "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    };
  }

  const cld192 = toCloudinarySizedPngUrl(trimmed, 192);
  const cld512 = toCloudinarySizedPngUrl(trimmed, 512);
  const cldApple = toCloudinarySizedPngUrl(trimmed, 180, "f6faf7");

  if (cld192 && cld512 && cldApple) {
    return {
      hasCustomIcon: true,
      isCloudinary: true,
      icon192: { url: cld192, sizes: "192x192", type: "image/png" },
      icon512: { url: cld512, sizes: "512x512", type: "image/png" },
      appleTouch: { url: cldApple, sizes: "180x180", type: "image/png" },
    };
  }

  const mime = inferImageMimeType(trimmed);
  return {
    hasCustomIcon: true,
    isCloudinary: false,
    icon192: { url: trimmed, sizes: "any", ...(mime ? { type: mime } : {}) },
    icon512: { url: trimmed, sizes: "any", ...(mime ? { type: mime } : {}) },
    appleTouch: { url: trimmed, sizes: "any", ...(mime ? { type: mime } : {}) },
  };
}
