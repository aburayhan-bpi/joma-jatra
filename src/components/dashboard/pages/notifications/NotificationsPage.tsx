"use client";

import { Pagination } from "@/components/dashboard/pagination";
import { SearchBar } from "@/components/dashboard/search-bar";
import AppSelect from "@/components/shared/AppSelect";
import EmptyState from "@/components/shared/EmptyState";
import InlineLoader from "@/components/shared/InlineLoader";
import PageHeader from "@/components/shared/PageHeader";
import ProofUploadField from "@/components/shared/ProofUploadField";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useGetMembersQuery } from "@/redux/api/members/membersApi";
import {
  useCreateNotificationCampaignMutation,
  useDeleteNotificationCampaignMutation,
  useGetNotificationCampaignsQuery,
  useGetNotificationConfigQuery,
  useRestoreNotificationCampaignMutation,
  useUpdateNotificationCampaignMutation,
} from "@/redux/api/notifications/notificationsApi";
import { selectUser } from "@/redux/features/user/authSlice";
import { useAppSelector } from "@/redux/hook";
import {
  NotificationAudience,
  NotificationChannel,
  NotificationStyle,
} from "@/types/backend";
import {
  INotificationActionButton,
  INotificationCampaign,
} from "@/types/global";
import { getApiErrorMessage } from "@/utils/formatMoney";
import {
  extractBodyUrls,
  formatUrlPreviewLabel,
  inspectDestinationUrl,
  renderLinkifiedText,
} from "@/utils/urlPreview";
import useSetParamsForPagination from "@/utils/setParamsForPagination";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Inbox,
  Link2,
  Megaphone,
  PartyPopper,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import AutoRulesTab from "./AutoRulesTab";
import DeliveryReportModal from "./DeliveryReportModal";
import DeviceAndInboxTab from "./DeviceAndInboxTab";
import NotificationLivePreview from "./NotificationLivePreview";

type TabId = "studio" | "history" | "inbox" | "rules";

const QUICK_ROUTES = [
  { label: "Dashboard", url: "/dashboard" },
  { label: "Pay Deposit", url: "/dashboard/deposits?action=new" },
  { label: "Deposits List", url: "/dashboard/deposits" },
  { label: "Returns", url: "/dashboard/returns" },
  { label: "Accounts", url: "/dashboard/accounts" },
];

const STYLE_OPTIONS: Array<{
  value: NotificationStyle;
  label: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    value: "ANNOUNCEMENT",
    label: "Announcement",
    desc: "General update",
    icon: <Megaphone className="w-3.5 h-3.5 text-primary" />,
  },
  {
    value: "NUDGE",
    label: "Reminder",
    desc: "Gentle due nudge",
    icon: <Clock className="w-3.5 h-3.5 text-amber-600" />,
  },
  {
    value: "CELEBRATION",
    label: "Celebration",
    desc: "Milestone / win",
    icon: <PartyPopper className="w-3.5 h-3.5 text-emerald-600" />,
  },
  {
    value: "URGENT",
    label: "Urgent",
    desc: "Critical alert",
    icon: <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />,
  },
];

const AUDIENCE_SELECT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "ALL_ACTIVE", label: "All Active Members & Managers" },
  { value: "UNPAID_THIS_MONTH", label: "Unpaid Members (Current Month)" },
  { value: "MEMBERS_ONLY", label: "General Members Only" },
  { value: "MANAGERS", label: "Admin & Cashiers Only" },
  { value: "CUSTOM_USERS", label: "Custom Selected Members" },
];

const CHANNEL_SELECT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "BOTH", label: "Web Push + Email (Recommended)" },
  { value: "PUSH", label: "Web Push Only" },
  { value: "EMAIL", label: "Email Only" },
];

const PRESETS = [
  {
    label: "Deposit Reminder",
    style: "NUDGE" as NotificationStyle,
    icon: <Clock className="w-3.5 h-3.5 text-amber-600" />,
    badgeText: "Due Soon",
    title: "Monthly Deposit Reminder",
    body: "Assalamu Alaikum! Please submit your deposit for this month before the deadline so your streak stays up to date.",
    clickUrl: "/dashboard/deposits?action=new",
    audience: "UNPAID_THIS_MONTH" as NotificationAudience,
    channel: "BOTH" as NotificationChannel,
    actions: [
      { title: "Add Deposit", url: "/dashboard/deposits?action=new" },
      { title: "Monthly Sheet", url: "/dashboard/monthly-sheet" },
    ],
  },
  {
    label: "Tour / Goal Milestone",
    style: "CELEBRATION" as NotificationStyle,
    icon: <PartyPopper className="w-3.5 h-3.5 text-emerald-600" />,
    badgeText: "Milestone",
    title: "Group Saving Goal Update",
    body: "Great teamwork everyone! Check our updated Group Mission progress and account totals.",
    clickUrl: "/dashboard",
    audience: "ALL_ACTIVE" as NotificationAudience,
    channel: "BOTH" as NotificationChannel,
    actions: [{ title: "View Overview", url: "/dashboard" }],
  },
  {
    label: "Urgent Group Notice",
    style: "URGENT" as NotificationStyle,
    icon: <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />,
    badgeText: "Urgent",
    title: "Important Group Notice",
    body: "Please review this urgent announcement from group management as soon as possible.",
    clickUrl: "/dashboard/notifications",
    audience: "ALL_ACTIVE" as NotificationAudience,
    channel: "BOTH" as NotificationChannel,
    actions: [{ title: "Open Notice", url: "/dashboard/notifications" }],
  },
];

function CampaignStyleIcon({ style }: { style: NotificationStyle }) {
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

export default function NotificationsPage() {
  const user = useAppSelector(selectUser);
  const searchParams = useSearchParams();
  const setParams = useSetParamsForPagination();
  const isManager = user?.role === "ADMIN" || user?.role === "CASHIER";
  const isAdmin = user?.role === "ADMIN";

  const [activeTab, setActiveTab] = useState<TabId>(
    isManager ? "studio" : "inbox",
  );

  const switchTab = (nextTab: TabId) => {
    setActiveTab(nextTab);
    if (searchParams.get("page") || searchParams.get("search")) {
      setParams({ page: null, search: null });
    }
  };

  // Composer state (no default Unicode emojis)
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [style, setStyle] = useState<NotificationStyle>("ANNOUNCEMENT");
  const [badgeText, setBadgeText] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [clickUrl, setClickUrl] = useState("/dashboard");
  const [actions, setActions] = useState<INotificationActionButton[]>([]);
  const [audience, setAudience] = useState<NotificationAudience>("ALL_ACTIVE");
  const [targetUserIds, setTargetUserIds] = useState<string[]>([]);
  const [memberPickerSearch, setMemberPickerSearch] = useState("");
  const [channel, setChannel] = useState<NotificationChannel>("BOTH");
  const [requireInteraction, setRequireInteraction] = useState(false);
  const [silent, setSilent] = useState(false);

  // History filters & modal
  const page = Number(searchParams.get("page") || "1");
  const search = searchParams.get("search") || "";
  const [styleFilter, setStyleFilter] = useState<NotificationStyle | "">("");
  const [audienceFilter, setAudienceFilter] = useState<
    NotificationAudience | ""
  >("");
  const [showTrash, setShowTrash] = useState(false);
  const [reportCampaignId, setReportCampaignId] = useState<string | null>(null);

  const { data: configRes } = useGetNotificationConfigQuery();
  const { data: membersRes } = useGetMembersQuery(
    { status: "ACTIVE", limit: 100 },
    { skip: !isManager },
  );
  const { data: campaignsRes, isLoading: loadingCampaigns } =
    useGetNotificationCampaignsQuery(
      {
        page,
        limit: 10,
        search,
        style: styleFilter || undefined,
        audience: audienceFilter || undefined,
        onlyDeleted: showTrash,
      },
      { skip: !isManager || activeTab !== "history" },
    );

  const [createCampaign, { isLoading: isCreating }] =
    useCreateNotificationCampaignMutation();
  const [updateCampaign, { isLoading: isUpdating }] =
    useUpdateNotificationCampaignMutation();
  const [deleteCampaign] = useDeleteNotificationCampaignMutation();
  const [restoreCampaign] = useRestoreNotificationCampaignMutation();

  const activeMembers = useMemo(
    () => membersRes?.data || [],
    [membersRes?.data],
  );

  const filteredPickerMembers = useMemo(() => {
    const q = memberPickerSearch.trim().toLowerCase();
    if (!q) return activeMembers;
    return activeMembers.filter(
      (m) =>
        m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q),
    );
  }, [activeMembers, memberPickerSearch]);

  const resetComposer = () => {
    setEditingId(null);
    setTitle("");
    setBody("");
    setStyle("ANNOUNCEMENT");
    setBadgeText("");
    setImageUrl("");
    setClickUrl("/dashboard");
    setActions([]);
    setAudience("ALL_ACTIVE");
    setTargetUserIds([]);
    setMemberPickerSearch("");
    setChannel("BOTH");
    setRequireInteraction(false);
    setSilent(false);
  };

  const loadCampaignIntoComposer = (campaign: INotificationCampaign) => {
    setEditingId(campaign.id);
    setTitle(campaign.title);
    setBody(campaign.body);
    setStyle(campaign.style);
    setBadgeText(campaign.badgeText || "");
    setImageUrl(campaign.imageUrl || "");
    setClickUrl(campaign.clickUrl || "/dashboard");
    setActions(campaign.actions || []);
    setAudience(campaign.audience);
    setTargetUserIds(campaign.targetUserIds || []);
    setMemberPickerSearch("");
    setChannel(campaign.channel);
    setRequireInteraction(campaign.requireInteraction);
    setSilent(campaign.silent);
    switchTab("studio");
  };

  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    setEditingId(null);
    setStyle(preset.style);
    setBadgeText(preset.badgeText);
    setTitle(preset.title);
    setBody(preset.body);
    setClickUrl(preset.clickUrl);
    setAudience(preset.audience);
    setTargetUserIds([]);
    setMemberPickerSearch("");
    setChannel(preset.channel);
    setActions(preset.actions);
    setRequireInteraction(preset.style === "URGENT");
    setSilent(false);
  };

  const toggleTargetMember = (memberId: string) => {
    setTargetUserIds((prev) =>
      prev.includes(memberId)
        ? prev.filter((id) => id !== memberId)
        : [...prev, memberId],
    );
  };

  const handleSubmitStudio = async (
    resendMode: "NONE" | "ALL" | "FAILED_ONLY" = "ALL",
  ) => {
    if (title.trim().length < 2 || body.trim().length < 2) {
      toast.error("Please enter both a title and message body.");
      return;
    }
    if (audience === "CUSTOM_USERS" && targetUserIds.length === 0) {
      toast.error("Please select at least one recipient member.");
      return;
    }

    const resolveValidClickUrl = (raw: string): string | null => {
      const inspected = inspectDestinationUrl(raw);
      if (inspected.kind === "localhost_convertible" && inspected.relativeSuggestion) {
        return inspected.relativeSuggestion;
      }
      if (inspected.kind === "invalid") {
        return null;
      }
      return raw.trim() || "/dashboard";
    };

    const resolvedClickUrl = resolveValidClickUrl(clickUrl);
    if (!resolvedClickUrl) {
      toast.error(
        "Destination URL must be an internal path (e.g. /dashboard) or https:// URL.",
      );
      return;
    }

    const cleanActions: INotificationActionButton[] = [];
    for (const act of actions) {
      if (act.title.trim().length === 0) continue;
      const resolvedActUrl = resolveValidClickUrl(act.url);
      if (!resolvedActUrl) {
        toast.error(
          `Action button "${act.title.trim()}" needs a valid /path or https:// URL.`,
        );
        return;
      }
      cleanActions.push({
        title: act.title.trim(),
        url: resolvedActUrl,
      });
      if (cleanActions.length >= 2) break;
    }

    try {
      if (editingId) {
        const res = await updateCampaign({
          id: editingId,
          title: title.trim(),
          body: body.trim(),
          style,
          badgeText: badgeText.trim(),
          iconEmoji: "",
          imageUrl: imageUrl.trim(),
          clickUrl: resolvedClickUrl,
          actions: cleanActions,
          audience,
          targetUserIds: audience === "CUSTOM_USERS" ? targetUserIds : [],
          channel,
          requireInteraction,
          silent,
          resendMode,
        }).unwrap();
        toast.success(
          resendMode === "NONE"
            ? "Notification details updated"
            : "Notification updated and resent",
        );
        resetComposer();
        if (res.data?.id) {
          setReportCampaignId(res.data.id);
        }
        switchTab("history");
      } else {
        const res = await createCampaign({
          title: title.trim(),
          body: body.trim(),
          style,
          badgeText: badgeText.trim(),
          iconEmoji: "",
          imageUrl: imageUrl.trim(),
          clickUrl: resolvedClickUrl,
          actions: cleanActions,
          audience,
          targetUserIds: audience === "CUSTOM_USERS" ? targetUserIds : [],
          channel,
          requireInteraction,
          silent,
        }).unwrap();

        toast.success(
          `Dispatched to ${res.data?.stats.totalTargets || 0} recipient(s)`,
        );
        resetComposer();
        if (res.data?.id) {
          setReportCampaignId(res.data.id);
        }
        switchTab("history");
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to send notification"));
    }
  };

  const handleSoftDelete = async (id: string) => {
    try {
      await deleteCampaign(id).unwrap();
      toast.success("Notification moved to trash");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to delete notification"));
    }
  };

  const handleRestore = async (id: string) => {
    try {
      await restoreCampaign(id).unwrap();
      toast.success("Notification restored");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to restore notification"));
    }
  };

  const campaigns = campaignsRes?.data || [];
  const campaignsMeta = campaignsRes?.meta;
  const currentDeviceCount = configRes?.data?.myDevices.length || 0;
  const bodyUrls = useMemo(() => extractBodyUrls(body), [body]);
  const clickUrlPreview = useMemo(
    () => inspectDestinationUrl(clickUrl),
    [clickUrl],
  );

  return (
    <div className="space-y-5 min-w-0 w-full overflow-x-clip">
      <PageHeader
        title="Push & Notification Center"
        subtitle={
          isManager
            ? "Send customizable Web Push & email alerts, preview on Desktop & Mobile, and track per-member delivery"
            : "Enable background push alerts on your devices and view group notifications"
        }
        actions={
          <button
            type="button"
            onClick={() => switchTab("inbox")}
            className={`inline-flex items-center gap-1.5 h-8 px-3 rounded border text-xs font-medium transition-colors cursor-pointer shrink-0 ${
              currentDeviceCount > 0
                ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100/70"
                : "border-border bg-card text-foreground hover:bg-muted"
            }`}
          >
            <Bell className="w-3.5 h-3.5" />
            {currentDeviceCount > 0
              ? `${currentDeviceCount} Device(s) Active`
              : "Enable Push Alerts"}
          </button>
        }
      />

      {/* Responsive Tabs: 2x2 crisp grid on phones so no tab hides off-screen, underline bar on >= sm */}
      <div className="grid grid-cols-2 gap-1.5 pb-3 border-b border-border sm:pb-0 sm:flex sm:items-center sm:gap-1">
        {isManager && (
          <>
            <button
              type="button"
              onClick={() => switchTab("studio")}
              className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-2.5 text-xs font-medium rounded sm:rounded-none border sm:border-0 sm:border-b-2 sm:-mb-px transition-colors cursor-pointer ${
                activeTab === "studio"
                  ? "border-primary bg-primary/5 sm:bg-transparent text-foreground"
                  : "border-border sm:border-transparent bg-card sm:bg-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <Megaphone className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Compose Studio</span>
            </button>
            <button
              type="button"
              onClick={() => switchTab("history")}
              className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-2.5 text-xs font-medium rounded sm:rounded-none border sm:border-0 sm:border-b-2 sm:-mb-px transition-colors cursor-pointer ${
                activeTab === "history"
                  ? "border-primary bg-primary/5 sm:bg-transparent text-foreground"
                  : "border-border sm:border-transparent bg-card sm:bg-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Delivery History</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => switchTab("inbox")}
          className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-2.5 text-xs font-medium rounded sm:rounded-none border sm:border-0 sm:border-b-2 sm:-mb-px transition-colors cursor-pointer ${
            activeTab === "inbox"
              ? "border-primary bg-primary/5 sm:bg-transparent text-foreground"
              : "border-border sm:border-transparent bg-card sm:bg-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Inbox className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">My Devices &amp; Inbox</span>
        </button>

        {isAdmin && (
          <button
            type="button"
            onClick={() => switchTab("rules")}
            className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-2.5 sm:px-3.5 py-2 sm:py-2.5 text-xs font-medium rounded sm:rounded-none border sm:border-0 sm:border-b-2 sm:-mb-px transition-colors cursor-pointer ${
              activeTab === "rules"
                ? "border-primary bg-primary/5 sm:bg-transparent text-foreground"
                : "border-border sm:border-transparent bg-card sm:bg-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            <Settings2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">Auto-Event Rules</span>
          </button>
        )}
      </div>

      {/* TAB 1: STUDIO COMPOSER + DUAL LIVE PREVIEW */}
      {isManager && activeTab === "studio" && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 items-start">
          {/* Left Composer Form (6 cols on xl, full width on mobile & tablet) */}
          <div className="min-w-0 xl:col-span-6 rounded-md border border-border bg-card p-3.5 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(7,42,31,0.04)]">
            {editingId && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded border border-amber-300 bg-amber-50 text-xs text-amber-900">
                <span>
                  <strong>Editing sent notification</strong> — adjust fields and
                  save or resend.
                </span>
                <button
                  type="button"
                  onClick={resetComposer}
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded bg-white border border-amber-300 font-medium hover:bg-amber-100 cursor-pointer shrink-0 w-full sm:w-auto"
                >
                  <X className="w-3 h-3" /> Cancel
                </button>
              </div>
            )}

            {/* Quick Presets */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-muted-foreground">
                Quick Templates
              </div>
              <div className="grid grid-cols-1 min-[420px]:grid-cols-3 sm:flex sm:flex-wrap gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className="inline-flex items-center justify-start sm:justify-center gap-1.5 h-8 px-2.5 rounded border border-border bg-background text-xs font-medium text-foreground hover:bg-muted transition-colors cursor-pointer min-w-0"
                  >
                    {p.icon}
                    <span className="truncate">{p.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Style / Tone Selector */}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-foreground">
                Notification Style
              </label>
              <div className="grid grid-cols-1 min-[390px]:grid-cols-2 sm:grid-cols-4 gap-2">
                {STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setStyle(opt.value)}
                    className={`p-2.5 rounded border text-left transition-colors cursor-pointer ${
                      style === opt.value
                        ? "border-primary bg-primary/5 text-foreground"
                        : "border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/40"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      {opt.icon}
                      <span>{opt.label}</span>
                    </div>
                    <div className="text-[10px] opacity-80 mt-0.5">
                      {opt.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Title & Optional Badge Tag */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 space-y-1.5">
                <div className="flex justify-between text-xs">
                  <label className="font-medium text-foreground">Title</label>
                  <span className="text-[11px] text-muted-foreground">
                    {title.length}/140
                  </span>
                </div>
                <Input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={140}
                  placeholder="Write a clear headline..."
                  className="bg-background text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-foreground">
                  Category Label (Optional)
                </label>
                <Input
                  type="text"
                  value={badgeText}
                  onChange={(e) => setBadgeText(e.target.value)}
                  maxLength={40}
                  placeholder="e.g. Due Soon, Tour Update"
                  className="bg-background text-xs"
                />
                <p className="text-[11px] text-muted-foreground">
                  Shown as a pill badge in emails and your in-app inbox.
                </p>
              </div>
            </div>

            {/* Message Body */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs">
                <label className="font-medium text-foreground">
                  Message Body
                </label>
                <span className="text-[11px] text-muted-foreground">
                  {body.length}/1000
                </span>
              </div>
              <Textarea
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={1000}
                placeholder="Write a concise, clear message..."
                className="bg-background text-xs min-h-[88px]"
              />
              {bodyUrls.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {bodyUrls.slice(0, 3).map((url) => {
                    const info = formatUrlPreviewLabel(url);
                    return (
                      <a
                        key={url}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={url}
                        className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-border bg-muted/40 hover:bg-muted text-[11px] text-foreground transition-colors cursor-pointer max-w-full"
                      >
                        <Link2 className="w-3 h-3 text-primary shrink-0" />
                        <span className="truncate font-medium">
                          {info.host}
                          {info.path !== "/" ? info.path : ""}
                        </span>
                        <ExternalLink className="w-2.5 h-2.5 text-muted-foreground shrink-0" />
                      </a>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Rich Banner Image */}
            <div className="space-y-2">
              <ProofUploadField
                value={imageUrl}
                onChange={setImageUrl}
                label="Banner Image (Optional)"
                attachedText="Banner attached"
                folder="joma-jatra/notifications"
              />
              <Input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="Or paste https:// image URL..."
                className="h-8 bg-background text-xs"
              />
            </div>

            {/* Destination URL */}
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-foreground">
                Open Page on Tap
              </label>
              <Input
                type="text"
                value={clickUrl}
                onChange={(e) => setClickUrl(e.target.value)}
                placeholder="/dashboard"
                className="bg-background text-xs font-mono"
              />
              <div
                className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded border text-[11px] ${
                  clickUrlPreview.kind === "invalid"
                    ? "border-amber-300 bg-amber-50/70 text-amber-900"
                    : "border-border bg-muted/30 text-muted-foreground"
                }`}
              >
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <Link2 className="w-3 h-3 text-primary shrink-0" />
                  <span className="truncate">{clickUrlPreview.label}</span>
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {clickUrlPreview.kind === "localhost_convertible" &&
                    clickUrlPreview.relativeSuggestion && (
                      <button
                        type="button"
                        onClick={() =>
                          setClickUrl(clickUrlPreview.relativeSuggestion!)
                        }
                        className="px-2 py-0.5 rounded bg-primary text-primary-foreground text-[10px] font-medium hover:bg-brand-dark cursor-pointer"
                      >
                        Use {clickUrlPreview.relativeSuggestion}
                      </button>
                    )}
                  {clickUrlPreview.href && (
                    <a
                      href={clickUrlPreview.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline cursor-pointer"
                    >
                      Test Link <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_ROUTES.map((r) => (
                  <button
                    key={r.url}
                    type="button"
                    onClick={() => setClickUrl(r.url)}
                    className={`px-2 py-0.5 rounded border text-[11px] transition-colors cursor-pointer ${
                      clickUrl === r.url
                        ? "border-primary bg-primary/10 text-primary font-medium"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Action Buttons (Up to 2) */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-foreground">
                  Action Buttons (Up to 2)
                </label>
                {actions.length < 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      setActions((prev) => [
                        ...prev,
                        { title: "Open App", url: "/dashboard" },
                      ])
                    }
                    className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-border bg-background text-[11px] font-medium hover:bg-muted cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Add Button
                  </button>
                )}
              </div>

              {actions.map((act, idx) => (
                <div
                  key={idx}
                  className="flex flex-col sm:grid sm:grid-cols-12 gap-2 items-stretch sm:items-center p-2.5 sm:p-0 rounded sm:rounded-none border sm:border-0 border-border bg-background/50 sm:bg-transparent"
                >
                  <Input
                    type="text"
                    value={act.title}
                    maxLength={32}
                    placeholder="Button text"
                    onChange={(e) =>
                      setActions((prev) =>
                        prev.map((a, i) =>
                          i === idx ? { ...a, title: e.target.value } : a,
                        ),
                      )
                    }
                    className="sm:col-span-5 h-8 bg-background text-xs"
                  />
                  <Input
                    type="text"
                    value={act.url}
                    placeholder="/dashboard/deposits"
                    onChange={(e) =>
                      setActions((prev) =>
                        prev.map((a, i) =>
                          i === idx ? { ...a, url: e.target.value } : a,
                        ),
                      )
                    }
                    className="sm:col-span-6 h-8 bg-background text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setActions((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="sm:col-span-1 h-8 px-2.5 sm:px-0 inline-flex items-center justify-center gap-1 rounded border border-border text-xs text-muted-foreground hover:text-rose-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span className="sm:hidden">Remove Button</span>
                  </button>
                </div>
              ))}
            </div>

            {/* Audience + Channel using AppSelect (zero native select) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-foreground">
                  Target Audience
                </label>
                <AppSelect
                  value={audience}
                  onChange={(v) => setAudience(v as NotificationAudience)}
                  options={AUDIENCE_SELECT_OPTIONS}
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-foreground">
                  Delivery Channel
                </label>
                <AppSelect
                  value={channel}
                  onChange={(v) => setChannel(v as NotificationChannel)}
                  options={CHANNEL_SELECT_OPTIONS}
                />
              </div>
            </div>

            {/* Custom Member Multi-Select */}
            {audience === "CUSTOM_USERS" && (
              <div className="rounded border border-border bg-background p-3 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <span className="text-xs font-medium text-foreground">
                    Select Members ({targetUserIds.length} selected)
                  </span>
                  <Input
                    type="text"
                    value={memberPickerSearch}
                    onChange={(e) => setMemberPickerSearch(e.target.value)}
                    placeholder="Filter member name..."
                    className="h-8 sm:h-7 w-full sm:w-44 bg-card text-xs sm:text-[11px]"
                  />
                </div>
                <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {filteredPickerMembers.map((m) => {
                    const selected = targetUserIds.includes(m.id);
                    return (
                      <div
                        key={m.id}
                        onClick={() => toggleTargetMember(m.id)}
                        className={`flex items-center gap-2 px-2.5 py-1.5 rounded border text-xs cursor-pointer transition-colors ${
                          selected
                            ? "border-primary bg-primary/5 text-foreground"
                            : "border-border bg-card text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <Checkbox
                          checked={selected}
                          onCheckedChange={() => toggleTargetMember(m.id)}
                          onClick={(e) => e.stopPropagation()}
                        />
                        <span className="truncate">{m.name}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Custom Switch Toggles (zero native checkbox) */}
            <div className="flex flex-wrap gap-5 pt-1 text-xs">
              <div
                onClick={() => setRequireInteraction((v) => !v)}
                className="inline-flex items-center gap-2 cursor-pointer"
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={requireInteraction}
                  onClick={(e) => {
                    e.stopPropagation();
                    setRequireInteraction((v) => !v);
                  }}
                  className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                    requireInteraction
                      ? "border-primary bg-primary"
                      : "border-border bg-muted"
                  }`}
                >
                  <span
                    className={`inline-block h-3 w-3 rounded-full bg-white transition-transform ${
                      requireInteraction ? "translate-x-3.5" : "translate-x-0.5"
                    }`}
                  />
                </button>
                <span className="text-foreground">
                  Sticky on desktop until clicked
                </span>
              </div>

              <div
                onClick={() => setSilent((v) => !v)}
                className="inline-flex items-center gap-2 cursor-pointer"
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={silent}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSilent((v) => !v);
                  }}
                  className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                    silent
                      ? "border-primary bg-primary"
                      : "border-border bg-muted"
                  }`}
                >
                  <span
                    className={`inline-block h-3 w-3 rounded-full bg-white transition-transform ${
                      silent ? "translate-x-3.5" : "translate-x-0.5"
                    }`}
                  />
                </button>
                <span className="text-foreground">Silent notification</span>
              </div>
            </div>

            {/* Submit Buttons */}
            <div className="pt-3 border-t border-border flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2">
              {editingId ? (
                <>
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => handleSubmitStudio("ALL")}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded bg-primary text-primary-foreground text-xs font-medium hover:bg-brand-dark disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {isUpdating ? "Sending..." : "Save & Resend to All"}
                  </button>
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => handleSubmitStudio("FAILED_ONLY")}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded border border-border bg-card text-foreground text-xs font-medium hover:bg-muted disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-amber-600" />
                    Save &amp; Resend Failed
                  </button>
                  <button
                    type="button"
                    disabled={isUpdating}
                    onClick={() => handleSubmitStudio("NONE")}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded border border-border bg-card text-xs font-medium hover:bg-muted disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    Save Only
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={isCreating}
                  onClick={() => handleSubmitStudio("ALL")}
                  className="inline-flex items-center justify-center gap-1.5 h-9 px-4 rounded bg-primary text-primary-foreground text-xs font-medium hover:bg-brand-dark disabled:opacity-50 transition-colors cursor-pointer w-full sm:w-auto"
                >
                  <Send className="w-3.5 h-3.5" />
                  {isCreating
                    ? "Dispatching..."
                    : "Send Notification & Track Delivery"}
                </button>
              )}
            </div>
          </div>

          {/* Right Dual Live Preview (6 cols on xl) */}
          <div className="min-w-0 xl:col-span-6 xl:sticky xl:top-20">
            <NotificationLivePreview
              title={title}
              body={body}
              style={style}
              badgeText={badgeText}
              imageUrl={imageUrl}
              clickUrl={clickUrl}
              actions={actions}
              channel={channel}
              requireInteraction={requireInteraction}
              silent={silent}
            />
          </div>
        </div>
      )}

      {/* TAB 2: SENT HISTORY & DELIVERY REPORTS */}
      {isManager && activeTab === "history" && (
        <div className="min-w-0 rounded-md border border-border bg-card p-3.5 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(7,42,31,0.04)]">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <SearchBar
              placeholder="Search title, message, or tag..."
              className="w-full lg:w-72"
            />
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2">
              <div className="w-full sm:w-40">
                <AppSelect
                  value={styleFilter}
                  onChange={(v) => {
                    setStyleFilter(v as NotificationStyle | "");
                    setParams({ page: 1 });
                  }}
                  options={[
                    { value: "", label: "All Styles" },
                    ...STYLE_OPTIONS.map((s) => ({
                      value: s.value,
                      label: s.label,
                    })),
                  ]}
                />
              </div>

              <div className="w-full sm:w-56">
                <AppSelect
                  value={audienceFilter}
                  onChange={(v) => {
                    setAudienceFilter(v as NotificationAudience | "");
                    setParams({ page: 1 });
                  }}
                  options={[
                    { value: "", label: "All Audiences" },
                    ...AUDIENCE_SELECT_OPTIONS,
                  ]}
                />
              </div>

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setShowTrash((v) => !v);
                    setParams({ page: 1 });
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded border text-xs font-medium cursor-pointer w-full sm:w-auto ${
                    showTrash
                      ? "border-rose-300 bg-rose-50 text-rose-700"
                      : "border-border bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {showTrash ? "Viewing Trash" : "Trash"}
                </button>
              )}
            </div>
          </div>

          {loadingCampaigns ? (
            <div className="py-12 flex justify-center">
              <InlineLoader />
            </div>
          ) : campaigns.length === 0 ? (
            <EmptyState
              icon={<Bell className="w-5 h-5" />}
              title={
                showTrash ? "Trash is empty" : "No notifications dispatched yet"
              }
              description={
                showTrash
                  ? "Soft-deleted campaigns can be restored from here."
                  : "Compose your first custom notification from the Compose Studio tab."
              }
            />
          ) : (
            <div className="space-y-2.5">
              {campaigns.map((camp) => (
                <div
                  key={camp.id}
                  className="rounded border border-border bg-background p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 sm:gap-4 min-w-0"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CampaignStyleIcon style={camp.style} />
                      <span className="text-sm font-semibold text-foreground break-words">
                        {camp.title}
                      </span>
                      {camp.badgeText && (
                        <span className="px-2 py-0.5 rounded-[3px] bg-muted text-[11px] font-medium">
                          {camp.badgeText}
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-[3px] border border-border bg-card text-[10px] font-medium text-muted-foreground">
                        {camp.channel} &middot; {camp.audience}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground line-clamp-2 break-words">
                      {renderLinkifiedText(camp.body)}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground pt-1">
                      <span>
                        Sent by <strong>{camp.sentBy?.name || "System"}</strong>{" "}
                        ({camp.sentByRole}) &middot; Runs: {camp.dispatchCount}
                      </span>
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                        <CheckCircle2 className="w-3 h-3" />
                        Shown: {camp.stats.pushShown}/{camp.stats.totalTargets}
                      </span>
                      <span className="text-primary font-medium">
                        Opened: {camp.stats.pushClicked}
                      </span>
                      <span className="text-foreground font-medium">
                        Email: {camp.stats.emailSent}/{camp.stats.totalTargets}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 shrink-0 w-full lg:w-auto">
                    <button
                      type="button"
                      onClick={() => setReportCampaignId(camp.id)}
                      className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded border border-primary bg-primary/10 text-primary text-xs font-medium hover:bg-primary/15 transition-colors cursor-pointer"
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      Delivery Report
                    </button>

                    {!camp.isDeleted ? (
                      <>
                        <button
                          type="button"
                          onClick={() => loadCampaignIntoComposer(camp)}
                          className="inline-flex items-center justify-center gap-1 h-8 px-2.5 rounded border border-border bg-card text-xs font-medium hover:bg-muted transition-colors cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Edit / Resend
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSoftDelete(camp.id)}
                          title="Move to trash"
                          className="h-8 px-2.5 sm:w-8 sm:px-0 inline-flex items-center justify-center gap-1 rounded border border-border bg-card text-xs text-muted-foreground hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="sm:hidden">Trash</span>
                        </button>
                      </>
                    ) : (
                      isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleRestore(camp.id)}
                          className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1 h-8 px-3 rounded border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-medium hover:bg-emerald-100 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          Restore
                        </button>
                      )
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {campaignsMeta && campaignsMeta.totalPage > 1 && (
            <Pagination
              currentPage={campaignsMeta.page}
              totalPages={campaignsMeta.totalPage}
              totalItems={campaignsMeta.total}
              itemsPerPage={campaignsMeta.limit}
            />
          )}
        </div>
      )}

      {/* TAB 3: MY DEVICES & PERSONAL INBOX */}
      {activeTab === "inbox" && <DeviceAndInboxTab />}

      {/* TAB 4: AUTO-EVENT RULES */}
      {isAdmin && activeTab === "rules" && <AutoRulesTab />}

      {/* Delivery Report Modal */}
      <DeliveryReportModal
        campaignId={reportCampaignId}
        onClose={() => setReportCampaignId(null)}
        onEditCampaign={loadCampaignIntoComposer}
      />
    </div>
  );
}
