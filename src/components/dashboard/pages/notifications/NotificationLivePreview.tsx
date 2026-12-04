"use client";

import { useSiteConfig } from "@/hooks/useSiteConfig";
import { DEFAULT_SITE_CONFIG } from "@/lib/site-config";
import { NotificationChannel, NotificationStyle } from "@/types/backend";
import { INotificationActionButton } from "@/types/global";
import {
  AlertTriangle,
  Bell,
  Clock,
  Lock,
  Mail,
  Megaphone,
  Monitor,
  Moon,
  PartyPopper,
  Pin,
  Smartphone,
  Sun,
  VolumeX,
  X,
} from "lucide-react";
import Image from "next/image";
import { useState } from "react";

interface NotificationLivePreviewProps {
  title: string;
  body: string;
  style: NotificationStyle;
  badgeText: string;
  imageUrl: string;
  clickUrl: string;
  actions: INotificationActionButton[];
  channel: NotificationChannel;
  requireInteraction: boolean;
  silent: boolean;
}

const STYLE_ICON_MAP: Record<
  NotificationStyle,
  { label: string; icon: React.ReactNode; subtleDot: string }
> = {
  ANNOUNCEMENT: {
    label: "Announcement",
    icon: <Megaphone className="w-3.5 h-3.5 text-primary" />,
    subtleDot: "bg-primary",
  },
  NUDGE: {
    label: "Reminder",
    icon: <Clock className="w-3.5 h-3.5 text-amber-600" />,
    subtleDot: "bg-amber-500",
  },
  CELEBRATION: {
    label: "Celebration",
    icon: <PartyPopper className="w-3.5 h-3.5 text-emerald-600" />,
    subtleDot: "bg-emerald-500",
  },
  URGENT: {
    label: "Urgent",
    icon: <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />,
    subtleDot: "bg-rose-600",
  },
};

function isRenderableImageUrl(raw: string): boolean {
  const trimmed = raw.trim();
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
 * Clean, realistic side-by-side live OS notification preview
 * (Desktop Browser/OS Toast + Mobile Lock Screen + Email Subject Strip).
 */
export default function NotificationLivePreview({
  title,
  body,
  style,
  badgeText,
  imageUrl,
  clickUrl,
  actions,
  channel,
  requireInteraction,
  silent,
}: NotificationLivePreviewProps) {
  const { siteConfig } = useSiteConfig();
  const previewIconUrl =
    siteConfig.iconLogoUrl &&
    siteConfig.iconLogoUrl !== DEFAULT_SITE_CONFIG.iconLogoUrl
      ? siteConfig.iconLogoUrl
      : "/icons/icon-192x192.png";
  const isRemoteIcon = previewIconUrl.startsWith("http");
  const [darkOS, setDarkOS] = useState(false);

  const meta = STYLE_ICON_MAP[style] || STYLE_ICON_MAP.ANNOUNCEMENT;
  const displayTitle = title.trim() || "Monthly Deposit Reminder";
  const displayBody =
    body.trim() ||
    "Please submit your deposit before the deadline so your savings record stays up to date.";
  const validActions = actions.filter((a) => a.title.trim().length > 0).slice(0, 2);
  const hasPush = channel === "PUSH" || channel === "BOTH";
  const hasEmail = channel === "EMAIL" || channel === "BOTH";
  const safeBannerUrl = isRenderableImageUrl(imageUrl) ? imageUrl.trim() : "";

  const toastSurface = darkOS
    ? "bg-[#1f2428] text-[#f3f4f6] border-[#30363d]"
    : "bg-white text-[#111827] border-[#e5e7eb]";
  const toastSubtle = darkOS ? "text-[#9ca3af]" : "text-[#6b7280]";
  const toastAction = darkOS
    ? "bg-[#2b3137] text-[#e5e7eb] border-[#3c434a]"
    : "bg-[#f3f4f6] text-[#1f2937] border-[#e5e7eb]";

  const mobileCardSurface = darkOS
    ? "bg-[#1c1f24]/92 text-white border-white/10"
    : "bg-white/94 text-[#111827] border-black/5";

  return (
    <div className="min-w-0 w-full rounded-md border border-border bg-card shadow-[0_1px_2px_rgba(7,42,31,0.04)] overflow-hidden">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3 border-b border-border bg-muted/25">
        <div className="flex items-center gap-2 min-w-0">
          {meta.icon}
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-foreground leading-tight">
              Live Device Preview
            </h3>
            <p className="text-[11px] text-muted-foreground leading-tight mt-0.5">
              Desktop toast &amp; mobile lock screen update live
            </p>
          </div>
        </div>

        {/* Light / Dark OS Switcher (custom segmented control, no emojis) */}
        <div className="inline-flex items-center rounded border border-border bg-background p-0.5 shrink-0">
          <button
            type="button"
            onClick={() => setDarkOS(false)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-[3px] text-[11px] font-medium transition-colors cursor-pointer ${
              !darkOS
                ? "bg-muted text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Sun className="w-3 h-3" />
            Light
          </button>
          <button
            type="button"
            onClick={() => setDarkOS(true)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-[3px] text-[11px] font-medium transition-colors cursor-pointer ${
              darkOS
                ? "bg-muted text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Moon className="w-3 h-3" />
            Dark
          </button>
        </div>
      </div>

      <div className="p-3.5 sm:p-4 space-y-4">
        {/* Quiet Technical Indicators */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5">
              <span className={`w-1.5 h-1.5 rounded-full ${meta.subtleDot}`} />
              {meta.label}
            </span>
            {hasPush && (
              <span className="inline-flex items-center gap-1 text-foreground font-medium">
                <Bell className="w-3 h-3 text-primary" /> Web Push
              </span>
            )}
            {hasEmail && (
              <span className="inline-flex items-center gap-1 text-foreground font-medium">
                <Mail className="w-3 h-3 text-primary" /> Email Copy
              </span>
            )}
            {requireInteraction && (
              <span className="inline-flex items-center gap-1">
                <Pin className="w-3 h-3" /> Sticky
              </span>
            )}
            {silent && (
              <span className="inline-flex items-center gap-1">
                <VolumeX className="w-3 h-3" /> Silent
              </span>
            )}
          </div>
          {badgeText.trim() && (
            <span className="px-1.5 py-0.5 rounded bg-muted text-foreground font-medium">
              {badgeText.trim()}
            </span>
          )}
        </div>

        {!hasPush && (
          <div className="rounded border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            Delivery channel is <strong>Email Only</strong> — browser push toast
            will not appear on devices.
          </div>
        )}

        {/* Dual Realistic Device Previews */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2 gap-4 items-start">
          {/* 1. Desktop Chrome / Windows Notification */}
          <div className="space-y-2 min-w-0">
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 shrink-0">
                <Monitor className="w-3.5 h-3.5" />
                Desktop Notification
              </span>
              <span className="font-mono text-[10px] truncate min-w-0">
                {clickUrl || "/dashboard"}
              </span>
            </div>

            <div
              className={`rounded-md border p-2.5 sm:p-4 ${
                darkOS
                  ? "bg-[#111417] border-[#262b30]"
                  : "bg-[#f4f6f5] border-border"
              }`}
            >
              <div
                className={`rounded-lg border shadow-md p-3.5 space-y-2.5 ${toastSurface}`}
              >
                {/* Authentic OS Header Row */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Image
                      src={previewIconUrl}
                      alt={siteConfig.siteName}
                      width={14}
                      height={14}
                      unoptimized={isRemoteIcon}
                      className="rounded-[2px] shrink-0 object-contain"
                    />
                    <span className={`text-[11px] truncate ${toastSubtle}`}>
                      {siteConfig.shortName} &middot; Ledger Alert
                    </span>
                  </div>
                  <X className={`w-3.5 h-3.5 shrink-0 ${toastSubtle}`} />
                </div>

                {/* App Icon + Content */}
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-md overflow-hidden border border-black/10 bg-[#f6faf7] shrink-0 flex items-center justify-center">
                    <Image
                      src={previewIconUrl}
                      alt={`${siteConfig.shortName} Icon`}
                      width={40}
                      height={40}
                      unoptimized={isRemoteIcon}
                      className="object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold leading-snug break-words">
                      {displayTitle}
                    </p>
                    <p
                      className={`text-xs leading-relaxed mt-0.5 line-clamp-3 whitespace-pre-line break-words ${toastSubtle}`}
                    >
                      {displayBody}
                    </p>
                  </div>
                </div>

                {safeBannerUrl && (
                  <div className="w-full rounded overflow-hidden border border-black/10 bg-muted/40 flex items-center justify-center">
                    <Image
                      src={safeBannerUrl}
                      alt="Notification attachment"
                      width={600}
                      height={360}
                      unoptimized
                      className="w-full h-auto max-h-56 object-contain"
                    />
                  </div>
                )}

                {validActions.length > 0 && (
                  <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2 pt-0.5">
                    {validActions.map((act, idx) => (
                      <div
                        key={idx}
                        title={act.url || "/dashboard"}
                        className={`px-2.5 py-1.5 rounded border text-[11px] font-medium text-center truncate ${toastAction}`}
                      >
                        {act.title}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 2. Mobile Lock Screen Notification */}
          <div className="space-y-2 min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
              <Smartphone className="w-3.5 h-3.5" />
              <span>Mobile Lock Screen</span>
            </div>

            <div className="mx-auto w-full max-w-[290px] rounded-[20px] border-[3px] border-[#2c333a] bg-[#1b2228] p-3 shadow-sm">
              {/* Minimal Lock Screen Clock */}
              <div className="text-center pt-1 pb-3.5 text-white/95 space-y-0.5">
                <Lock className="w-3 h-3 mx-auto text-white/60 mb-1" />
                <div className="text-2xl font-medium tracking-tight leading-none">
                  09:41
                </div>
                <div className="text-[10px] text-white/60">
                  Tuesday, December 2
                </div>
              </div>

              {/* Authentic Translucent Notification Banner */}
              <div
                className={`rounded-xl border backdrop-blur-md shadow-sm p-3 space-y-2 ${mobileCardSurface}`}
              >
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-lg overflow-hidden border border-black/10 bg-[#f6faf7] shrink-0 mt-0.5 flex items-center justify-center">
                    <Image
                      src={previewIconUrl}
                      alt={siteConfig.siteName}
                      width={32}
                      height={32}
                      unoptimized={isRemoteIcon}
                      className="object-contain"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold truncate">
                        {displayTitle}
                      </span>
                      <span className={`text-[10px] shrink-0 ${toastSubtle}`}>
                        now
                      </span>
                    </div>
                    <p
                      className={`text-[11px] leading-snug mt-0.5 line-clamp-3 whitespace-pre-line break-words ${toastSubtle}`}
                    >
                      {displayBody}
                    </p>
                  </div>
                </div>

                {safeBannerUrl && (
                  <div className="w-full rounded-lg overflow-hidden border border-black/10 bg-muted/40 flex items-center justify-center">
                    <Image
                      src={safeBannerUrl}
                      alt="Mobile attachment"
                      width={500}
                      height={320}
                      unoptimized
                      className="w-full h-auto max-h-48 object-contain"
                    />
                  </div>
                )}

                {validActions.length > 0 && (
                  <div className="flex items-center gap-3 pt-1.5 border-t border-black/5">
                    {validActions.map((act, idx) => (
                      <span
                        key={idx}
                        className="text-[11px] font-semibold text-primary truncate"
                      >
                        {act.title}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="mt-4 mx-auto w-20 h-1 rounded-full bg-white/25" />
            </div>
          </div>
        </div>

        {/* Clean Email Digest Strip */}
        {hasEmail && (
          <div className="rounded border border-border bg-background px-3.5 py-2.5 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <Mail className="w-3.5 h-3.5 text-primary" />
                Email Subject: {displayTitle}
              </span>
              {badgeText.trim() && (
                <span className="text-muted-foreground">
                  Badge: {badgeText.trim()}
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground line-clamp-1">
              {displayBody}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
