"use client";

import { Pagination } from "@/components/dashboard/pagination";
import { SearchBar } from "@/components/dashboard/search-bar";
import EmptyState from "@/components/shared/EmptyState";
import InlineLoader from "@/components/shared/InlineLoader";
import {
  useGetNotificationConfigQuery,
  useGetNotificationInboxQuery,
  useSendTestPushMutation,
  useSubscribePushMutation,
  useUnsubscribePushMutation,
  useUpdateNotificationPrefsMutation,
} from "@/redux/api/notifications/notificationsApi";
import { selectUser } from "@/redux/features/user/authSlice";
import { useAppSelector } from "@/redux/hook";
import { NotificationStyle } from "@/types/backend";
import { INotificationPreferences } from "@/types/global";
import { getApiErrorMessage } from "@/utils/formatMoney";
import { isRenderableImageUrl, renderLinkifiedText } from "@/utils/urlPreview";
import {
  AlertTriangle,
  Bell,
  BellOff,
  CheckCircle2,
  Clock,
  ExternalLink,
  Mail,
  Megaphone,
  Monitor,
  PartyPopper,
  RefreshCw,
  Send,
  Smartphone,
  Trash2,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  getActiveBrowserPushSubscription,
  getBrowserNotificationPermission,
  isPushSupportedInBrowser,
  subscribeBrowserPush,
  unsubscribeBrowserPush,
} from "./pushClient";

const PREF_ITEMS: Array<{
  key: keyof INotificationPreferences;
  label: string;
  desc: string;
}> = [
  {
    key: "allowApprovals",
    label: "Pending Approvals (Admin / Cashier)",
    desc: "Instant push when someone submits a deposit or return request.",
  },
  {
    key: "allowTransactions",
    label: "Deposit & Return Decisions",
    desc: "Push updates when your deposit or return is approved or rejected.",
  },
  {
    key: "allowCharges",
    label: "Account Charges & Fee Shares",
    desc: "Alerts when a shared bank/bKash fee or charge is allocated.",
  },
  {
    key: "allowMilestones",
    label: "Group Missions & Milestones",
    desc: "Updates when a shared saving goal or tour milestone is set.",
  },
  {
    key: "allowAnnouncements",
    label: "Custom Announcements & Reminders",
    desc: "Group broadcasts, payment nudges, and urgent notices from leadership.",
  },
];

function StyleVectorIcon({ style }: { style: NotificationStyle }) {
  switch (style) {
    case "URGENT":
      return <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />;
    case "CELEBRATION":
      return <PartyPopper className="w-4 h-4 text-emerald-600 shrink-0" />;
    case "NUDGE":
      return <Clock className="w-4 h-4 text-amber-600 shrink-0" />;
    default:
      return <Megaphone className="w-4 h-4 text-primary shrink-0" />;
  }
}

export default function DeviceAndInboxTab() {
  const user = useAppSelector(selectUser);
  const isAdmin = user?.role === "ADMIN";
  const searchParams = useSearchParams();
  const page = Number(searchParams.get("page") || "1");
  const search = searchParams.get("search") || "";

  const {
    data: configRes,
    isLoading: loadingConfig,
    isError: configError,
    refetch: refetchConfig,
  } = useGetNotificationConfigQuery();
  const { data: inboxRes, isLoading: loadingInbox } =
    useGetNotificationInboxQuery({ page, limit: 8, search });

  const [subscribePush, { isLoading: isSubscribing }] =
    useSubscribePushMutation();
  const [unsubscribePush, { isLoading: isUnsubscribing }] =
    useUnsubscribePushMutation();
  const [updatePrefs, { isLoading: isSavingPrefs }] =
    useUpdateNotificationPrefsMutation();
  const [sendTestPush, { isLoading: isTesting }] = useSendTestPushMutation();

  const [browserEndpoint, setBrowserEndpoint] = useState<string | null>(null);
  const [supported, setSupported] = useState(true);
  const [permission, setPermission] =
    useState<NotificationPermission | "unsupported">("default");

  const config = configRes?.data;
  const isCurrentDeviceSubscribed = Boolean(
    browserEndpoint &&
      config?.myDevices.some((dev) => dev.endpoint === browserEndpoint),
  );

  useEffect(() => {
    let active = true;
    // Detect browser capabilities immediately without stalling if SW registration takes time
    Promise.resolve().then(() => {
      if (!active) return;
      setSupported(isPushSupportedInBrowser());
      setPermission(getBrowserNotificationPermission());
    });

    const timeout = new Promise<null>((resolve) =>
      setTimeout(() => resolve(null), 2500),
    );
    Promise.race([getActiveBrowserPushSubscription(), timeout])
      .then((sub) => {
        if (!active) return;
        setBrowserEndpoint(sub?.endpoint || null);
      })
      .catch(() => {
        if (!active) return;
        setBrowserEndpoint(null);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleEnableOnDevice = async () => {
    if (!config?.vapidPublicKey) {
      toast.error("Push VAPID keys are not configured on this server yet.");
      return;
    }
    let subscribedLocally = false;
    try {
      const sub = await subscribeBrowserPush(config.vapidPublicKey);
      subscribedLocally = true;
      await subscribePush(sub).unwrap();
      setBrowserEndpoint(sub.endpoint);
      setPermission("granted");
      toast.success(`Push enabled on ${sub.deviceLabel}`);
    } catch (err) {
      if (subscribedLocally) {
        await unsubscribeBrowserPush().catch(() => undefined);
      }
      setPermission(getBrowserNotificationPermission());
      toast.error(
        err instanceof Error
          ? err.message
          : getApiErrorMessage(err, "Failed to enable push notifications"),
      );
    }
  };

  const handleDisableCurrentDevice = async () => {
    try {
      const endpoint = await unsubscribeBrowserPush();
      await unsubscribePush(endpoint ? { endpoint } : {}).unwrap();
      setBrowserEndpoint(null);
      toast.success("Push disabled on this browser");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to disable push"));
    }
  };

  const handleRemoveDevice = async (
    subscriptionId: string,
    endpoint?: string,
  ) => {
    try {
      if (endpoint && endpoint === browserEndpoint) {
        await unsubscribeBrowserPush().catch(() => undefined);
        setBrowserEndpoint(null);
      }
      await unsubscribePush({ subscriptionId }).unwrap();
      toast.success("Device removed from push alerts");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to remove device"));
    }
  };

  const handleTogglePref = async (
    key: keyof INotificationPreferences,
    nextVal: boolean,
  ) => {
    try {
      await updatePrefs({ [key]: nextVal }).unwrap();
      toast.success("Preference saved");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to save preference"));
    }
  };

  const handleSendTest = async () => {
    try {
      const res = await sendTestPush().unwrap();
      const accepted = res.data?.acceptedCount || 0;
      if (accepted > 0) {
        toast.success(
          `Test notification sent to ${accepted} active device(s)`,
        );
      } else {
        toast.error("No active push devices found — enable Push above first.");
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not send test push"));
    }
  };

  const inboxItems = inboxRes?.data || [];
  const inboxMeta = inboxRes?.meta;

  return (
    <div className="space-y-5 min-w-0">
      {/* Top 2-column Device Setup & Category Preferences */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
        {/* Left: This Device & Registered Devices */}
        <div className="min-w-0 rounded-md border border-border bg-card p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(7,42,31,0.04)]">
          <div className="flex flex-wrap items-start justify-between gap-2.5">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <Bell className="w-4 h-4 text-primary shrink-0" />
                <span>Background Push on This Device</span>
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Receive alerts even when this browser tab or app is closed. Zero
                background memory overhead.
              </p>
            </div>

            {isCurrentDeviceSubscribed ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-medium shrink-0">
                <CheckCircle2 className="w-3 h-3" /> Active Here
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium shrink-0">
                <BellOff className="w-3 h-3" /> Not Active
              </span>
            )}
          </div>

          {loadingConfig ? (
            <div className="py-4 flex justify-center">
              <InlineLoader />
            </div>
          ) : configError ? (
            <div className="p-3 rounded border border-rose-200 bg-rose-50 text-xs text-rose-800 flex flex-wrap items-center justify-between gap-2">
              <span>Could not load push configuration from the server.</span>
              <button
                type="button"
                onClick={() => refetchConfig()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-rose-300 bg-white text-rose-800 font-medium hover:bg-rose-100 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" /> Retry
              </button>
            </div>
          ) : (
            <>
              {!config?.vapidConfigured && (
                <div className="p-3 rounded border border-amber-200 bg-amber-50 text-xs text-amber-900 space-y-1">
                  <div className="font-semibold">
                    Push Keys Missing on This Server
                  </div>
                  <p className="leading-relaxed">
                    {isAdmin
                      ? "Add NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, and VAPID_SUBJECT in Vercel Project Settings -> Environment Variables and redeploy to activate Web Push on your hosted domain."
                      : "Background Web Push has not been configured on this deployment by the group Admin yet."}
                  </p>
                </div>
              )}

              {!supported && (
                <div className="p-3 rounded border border-amber-200 bg-amber-50 text-xs text-amber-900">
                  This browser does not support Web Push. On iPhone/iPad, tap{" "}
                  <strong>Share &rarr; Add to Home Screen</strong> first, then
                  open from your Home Screen to enable push.
                </div>
              )}

              {supported && permission === "denied" && (
                <div className="p-3 rounded border border-rose-200 bg-rose-50 text-xs text-rose-800">
                  Notifications are blocked in browser site settings. Allow
                  Notifications in your address bar settings and try again.
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
                {!isCurrentDeviceSubscribed ? (
                  <button
                    type="button"
                    disabled={
                      !supported || isSubscribing || !config?.vapidConfigured
                    }
                    onClick={handleEnableOnDevice}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded bg-primary text-primary-foreground text-xs font-medium hover:bg-brand-dark disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    {isSubscribing
                      ? "Connecting..."
                      : "Enable Push on This Device"}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={isTesting}
                      onClick={handleSendTest}
                      className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded border border-primary bg-primary/10 text-primary text-xs font-medium hover:bg-primary/15 disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {isTesting ? "Sending..." : "Send Test Push"}
                    </button>
                    <button
                      type="button"
                      disabled={isUnsubscribing}
                      onClick={handleDisableCurrentDevice}
                      className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded border border-border bg-card text-muted-foreground text-xs font-medium hover:text-foreground hover:bg-muted disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      <BellOff className="w-3.5 h-3.5" />
                      Disable Here
                    </button>
                  </>
                )}
              </div>

              {/* Saved Devices List */}
              <div className="pt-3 border-t border-border space-y-2">
                <div className="text-xs font-medium text-foreground">
                  Your Connected Devices ({config?.myDevices.length || 0})
                </div>
                {config?.myDevices.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No devices subscribed yet. Enable push above on your phone
                    and desktop so you never miss updates.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {config?.myDevices.map((dev) => {
                      const isCurrent = browserEndpoint === dev.endpoint;
                      return (
                        <div
                          key={dev.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded border border-border bg-background text-xs min-w-0"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-1">
                            {dev.platform === "mobile" ? (
                              <Smartphone className="w-3.5 h-3.5 text-primary shrink-0" />
                            ) : (
                              <Monitor className="w-3.5 h-3.5 text-primary shrink-0" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="font-medium text-foreground truncate">
                                {dev.deviceLabel}{" "}
                                {isCurrent && (
                                  <span className="text-[10px] text-emerald-700 font-semibold">
                                    (This Browser)
                                  </span>
                                )}
                              </div>
                              {dev.lastError && (
                                <div className="text-[10px] text-rose-600 break-words">
                                  {dev.lastError}
                                </div>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleRemoveDevice(dev.id, dev.endpoint)
                            }
                            title="Remove device"
                            className="p-1.5 rounded text-muted-foreground hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Right: Category Preferences with Custom Switch Controls */}
        <div className="min-w-0 rounded-md border border-border bg-card p-4 sm:p-5 space-y-3 shadow-[0_1px_2px_rgba(7,42,31,0.04)]">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              Alert Category Preferences
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Choose which automatic group alerts can wake your devices.
            </p>
          </div>

          <div className="divide-y divide-border">
            {PREF_ITEMS.map((item) => {
              const checked = config?.myPreferences?.[item.key] ?? true;
              return (
                <div
                  key={item.key}
                  className="flex items-start sm:items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-medium text-foreground">
                      {item.label}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {item.desc}
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    disabled={isSavingPrefs || loadingConfig}
                    onClick={() => handleTogglePref(item.key, !checked)}
                    className={`relative mt-0.5 sm:mt-0 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 ${
                      checked
                        ? "border-primary bg-primary"
                        : "border-border bg-muted"
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-xs transition-transform ${
                        checked ? "translate-x-4" : "translate-x-0.5"
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Personal Notification Inbox */}
      <div className="min-w-0 rounded-md border border-border bg-card p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(7,42,31,0.04)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground">
              My Notification Inbox
            </h3>
            <p className="text-xs text-muted-foreground">
              Announcements and custom messages delivered to your account
            </p>
          </div>
          <SearchBar
            placeholder="Search inbox notifications..."
            className="w-full sm:w-64"
          />
        </div>

        {loadingInbox ? (
          <div className="py-10 flex justify-center">
            <InlineLoader />
          </div>
        ) : inboxItems.length === 0 ? (
          <EmptyState
            icon={<Bell className="w-5 h-5" />}
            title="No notifications yet"
            description="Custom alerts and announcements sent to you will appear here."
          />
        ) : (
          <div className="space-y-2.5">
            {inboxItems.map((item) => (
              <div
                key={item.id}
                className="rounded border border-border bg-background p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StyleVectorIcon style={item.style} />
                    <span className="text-sm font-semibold text-foreground break-words">
                      {item.title}
                    </span>
                    {item.badgeText && (
                      <span className="px-2 py-0.5 rounded-[3px] bg-muted text-[11px] font-medium text-muted-foreground">
                        {item.badgeText}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground whitespace-pre-line break-words">
                    {renderLinkifiedText(item.body)}
                  </p>
                  {item.imageUrl && isRenderableImageUrl(item.imageUrl) && (
                    <a
                      href={item.imageUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block mt-1 rounded border border-border overflow-hidden bg-card max-w-xs cursor-pointer"
                    >
                      <Image
                        src={item.imageUrl}
                        alt={item.title}
                        width={360}
                        height={200}
                        unoptimized
                        className="max-h-28 w-auto object-contain"
                      />
                    </a>
                  )}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground pt-1">
                    <span>
                      From {item.sentBy?.name || "Management"} &middot;{" "}
                      {new Date(item.sentAt).toLocaleString("en-GB", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Bell className="w-3 h-3" /> Push: {item.pushStatus}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3 h-3" /> Email: {item.emailStatus}
                    </span>
                  </div>
                </div>

                {item.clickUrl && (
                  <Link
                    href={item.clickUrl}
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded border border-border bg-card text-xs font-medium text-foreground hover:bg-muted transition-colors shrink-0 w-full sm:w-auto cursor-pointer"
                  >
                    Open <ExternalLink className="w-3 h-3" />
                  </Link>
                )}
              </div>
            ))}
          </div>
        )}

        {inboxMeta && inboxMeta.totalPage > 1 && (
          <Pagination
            currentPage={inboxMeta.page}
            totalPages={inboxMeta.totalPage}
            totalItems={inboxMeta.total}
            itemsPerPage={inboxMeta.limit}
          />
        )}
      </div>
    </div>
  );
}
