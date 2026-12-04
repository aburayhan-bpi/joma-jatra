"use client";

import AppSelect from "@/components/shared/AppSelect";
import ConfirmModal from "@/components/shared/ConfirmModal";
import CustomButton from "@/components/shared/CustomButton";
import InlineLoader from "@/components/shared/InlineLoader";
import ProofUploadField from "@/components/shared/ProofUploadField";
import StatusPill from "@/components/shared/StatusPill";
import { Checkbox } from "@/components/ui/checkbox";
import { DEFAULT_SITE_CONFIG } from "@/lib/site-config";
import {
  useGetSiteConfigQuery,
  useResetSiteConfigMutation,
  useUpdateSiteConfigMutation,
} from "@/redux/api/system/systemApi";
import { AnnouncementTone } from "@/types/backend";
import { ISiteConfig } from "@/types/global";
import { getApiErrorMessage } from "@/utils/formatMoney";
import {
  CheckCircle2,
  Eye,
  Lock,
  Megaphone,
  Palette,
  Plus,
  RotateCcw,
  Save,
  SlidersHorizontal,
  X,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";

function formatOrdinal(day: number): string {
  if (day >= 11 && day <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

const CUTOFF_DAY_OPTIONS = Array.from({ length: 15 }, (_, idx) => {
  const day = idx + 1;
  return {
    value: String(day),
    label: `Day ${day} of each month${day === 5 ? " (Default)" : ""}`,
  };
});

const ANNOUNCEMENT_TONE_OPTIONS: Array<{
  value: AnnouncementTone;
  label: string;
}> = [
  { value: "INFO", label: "Info (Emerald)" },
  { value: "WARNING", label: "Warning (Amber)" },
  { value: "URGENT", label: "Urgent (Rose)" },
];

/**
 * Admin Site Configuration Tab (/dashboard/system?tab=site-config)
 * Clean, non-overwhelming workspace for branding, habit rules, notices, and audit freeze.
 */
export default function SiteConfigTab() {
  const router = useRouter();
  const { data: configRes, isLoading } = useGetSiteConfigQuery();
  const [updateSiteConfig, { isLoading: isSaving }] =
    useUpdateSiteConfigMutation();
  const [resetSiteConfig, { isLoading: isResetting }] =
    useResetSiteConfigMutation();

  const savedConfig: ISiteConfig = configRes?.data ?? DEFAULT_SITE_CONFIG;

  // Derived draft overrides: clean edits without syncing state inside useEffect
  const [draft, setDraft] = useState<Partial<ISiteConfig>>({});
  const [quickAmountInput, setQuickAmountInput] = useState("");
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [removingAsset, setRemovingAsset] = useState<"logo" | "icon" | null>(
    null,
  );

  const effectiveConfig: ISiteConfig = useMemo(
    () => ({ ...savedConfig, ...draft }),
    [savedConfig, draft],
  );

  const hasChanges = useMemo(
    () => JSON.stringify(effectiveConfig) !== JSON.stringify(savedConfig),
    [effectiveConfig, savedConfig],
  );

  const setField = <K extends keyof ISiteConfig>(
    key: K,
    value: ISiteConfig[K],
  ) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const handleAddQuickAmount = () => {
    const num = Math.round(Number(quickAmountInput));
    if (!Number.isFinite(num) || num <= 0 || num > 10000000) {
      toast.error("Enter a valid positive amount");
      return;
    }
    const current = effectiveConfig.quickDepositAmounts;
    if (current.includes(num)) {
      toast.info("That preset amount is already added");
      return;
    }
    if (current.length >= 8) {
      toast.error("Maximum 8 quick amount presets allowed");
      return;
    }
    const next = [...current, num].sort((a, b) => a - b);
    setField("quickDepositAmounts", next);
    setQuickAmountInput("");
  };

  const handleRemoveQuickAmount = (amountToRemove: number) => {
    if (effectiveConfig.quickDepositAmounts.length <= 1) {
      toast.error("Keep at least 1 quick deposit preset");
      return;
    }
    setField(
      "quickDepositAmounts",
      effectiveConfig.quickDepositAmounts.filter((n) => n !== amountToRemove),
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (effectiveConfig.siteName.trim().length < 2) {
      toast.error("Site name must be at least 2 characters");
      return;
    }
    if (effectiveConfig.shortName.trim().length < 2) {
      toast.error("Short name must be at least 2 characters");
      return;
    }
    if (effectiveConfig.headerSubtitle.trim().length < 2) {
      toast.error("Header subtitle must be at least 2 characters");
      return;
    }
    if (effectiveConfig.tagline.trim().length < 2) {
      toast.error("Tagline must be at least 2 characters");
      return;
    }
    const cleanSupportEmail = effectiveConfig.supportEmail.trim();
    if (
      cleanSupportEmail &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanSupportEmail)
    ) {
      toast.error("Please enter a valid support email address");
      return;
    }
    if (
      effectiveConfig.announcementEnabled &&
      !effectiveConfig.announcementText.trim()
    ) {
      toast.error("Please write an announcement message or turn the banner off");
      return;
    }
    if (
      effectiveConfig.auditFreezeEnabled &&
      !effectiveConfig.auditFreezeReason.trim()
    ) {
      toast.error("Please enter a freeze notice message");
      return;
    }

    try {
      await updateSiteConfig({
        ...effectiveConfig,
        siteName: effectiveConfig.siteName.trim(),
        shortName: effectiveConfig.shortName.trim(),
        tagline: effectiveConfig.tagline.trim(),
        headerSubtitle: effectiveConfig.headerSubtitle.trim(),
        logoUrl: effectiveConfig.logoUrl.trim(),
        iconLogoUrl: effectiveConfig.iconLogoUrl.trim(),
        supportEmail: effectiveConfig.supportEmail.trim(),
        announcementText: effectiveConfig.announcementText.trim(),
        auditFreezeReason: effectiveConfig.auditFreezeReason.trim(),
      }).unwrap();
      setDraft({});
      router.refresh();
      toast.success("Site configuration saved and synced across the app");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to save site configuration"));
    }
  };

  const handleConfirmReset = async () => {
    try {
      await resetSiteConfig().unwrap();
      setDraft({});
      setResetModalOpen(false);
      router.refresh();
      toast.success("Site configuration restored to JomaJatra defaults");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to reset site configuration"));
    }
  };

  if (isLoading) {
    return (
      <div className="bg-card border border-border rounded-md p-8">
        <InlineLoader text="Loading site configuration..." />
      </div>
    );
  }

  const previewBannerClass =
    effectiveConfig.announcementTone === "URGENT"
      ? "border-rose-200 bg-rose-50 text-rose-950"
      : effectiveConfig.announcementTone === "WARNING"
        ? "border-amber-200 bg-amber-50 text-amber-950"
        : "border-[#cce3d8] bg-[#eef7f2] text-[#04503b]";

  return (
    <>
      <form
        noValidate
        onSubmit={handleSave}
        className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start"
      >
        {/* Left Column: 3 Calm Grouped Configuration Cards */}
        <div className="xl:col-span-7 space-y-4 min-w-0">
          {/* Card 1: Brand Identity */}
          <section className="bg-card border border-border rounded-md p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded border bg-[#e9f4ef] text-[#046c4e] border-[#cce3d8] flex items-center justify-center shrink-0">
                <Palette className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Brand Identity
                </h2>
                <p className="text-xs text-muted-foreground">
                  Customize site name, subtitle, contact email, and brand logos
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div className="space-y-1.5">
                <label className="block font-medium text-text-description">
                  Site Name
                </label>
                <input
                  type="text"
                  maxLength={50}
                  value={effectiveConfig.siteName}
                  onChange={(e) => setField("siteName", e.target.value)}
                  placeholder="JomaJatra"
                  className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-medium text-text-description">
                  Short Name (PWA / App Title)
                </label>
                <input
                  type="text"
                  maxLength={25}
                  value={effectiveConfig.shortName}
                  onChange={(e) => setField("shortName", e.target.value)}
                  placeholder="JomaJatra"
                  className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-medium text-text-description">
                  Header Subtitle
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={effectiveConfig.headerSubtitle}
                  onChange={(e) => setField("headerSubtitle", e.target.value)}
                  placeholder="JomaJatra Savings Ledger"
                  className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block font-medium text-text-description">
                  Support Email (Optional)
                </label>
                <input
                  type="email"
                  value={effectiveConfig.supportEmail}
                  onChange={(e) => setField("supportEmail", e.target.value)}
                  placeholder="support@example.com"
                  className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
                />
              </div>

              <div className="sm:col-span-2 space-y-1.5">
                <label className="block font-medium text-text-description">
                  Tagline / Meta Description
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={effectiveConfig.tagline}
                  onChange={(e) => setField("tagline", e.target.value)}
                  placeholder="Group Savings & Money Management Ledger"
                  className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div className="space-y-1.5">
                <ProofUploadField
                  label="Main Wide Logo"
                  value={effectiveConfig.logoUrl}
                  onChange={(url) =>
                    setField("logoUrl", url || DEFAULT_SITE_CONFIG.logoUrl)
                  }
                  folder="joma-jatra/branding"
                  attachedText={
                    effectiveConfig.logoUrl === DEFAULT_SITE_CONFIG.logoUrl
                      ? "Default wide logo"
                      : "Custom wide logo"
                  }
                  uploadPromptText="Upload wide logo (JPG, PNG, WEBP — max 5MB)"
                  successMessage="Wide logo loaded into preview — click Save Config to apply"
                  allowReplace
                  allowRemove={
                    effectiveConfig.logoUrl !== DEFAULT_SITE_CONFIG.logoUrl
                  }
                  onRemoveRequest={() => setRemovingAsset("logo")}
                  imageFit="contain"
                />
                <p className="text-[11px] text-muted-foreground">
                  Shown in expanded Sidebar, Navbar, and Login header.
                </p>
              </div>

              <div className="space-y-1.5">
                <ProofUploadField
                  label="Compact Square Icon"
                  value={effectiveConfig.iconLogoUrl}
                  onChange={(url) =>
                    setField(
                      "iconLogoUrl",
                      url || DEFAULT_SITE_CONFIG.iconLogoUrl,
                    )
                  }
                  folder="joma-jatra/branding"
                  attachedText={
                    effectiveConfig.iconLogoUrl ===
                    DEFAULT_SITE_CONFIG.iconLogoUrl
                      ? "Default compact icon"
                      : "Custom compact icon"
                  }
                  uploadPromptText="Upload square icon (JPG, PNG, WEBP — max 5MB)"
                  successMessage="Icon loaded into preview — click Save Config to apply"
                  allowReplace
                  allowRemove={
                    effectiveConfig.iconLogoUrl !==
                    DEFAULT_SITE_CONFIG.iconLogoUrl
                  }
                  onRemoveRequest={() => setRemovingAsset("icon")}
                  imageFit="contain"
                />
                <p className="text-[11px] text-muted-foreground">
                  Shown in Browser Tab (Favicon), Collapsed Sidebar, and PWA Icon.
                </p>
              </div>
            </div>
          </section>

          {/* Card 2: Ledger & Habit Rules */}
          <section className="bg-card border border-border rounded-md p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded border bg-muted text-foreground border-border flex items-center justify-center shrink-0">
                <SlidersHorizontal className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Ledger &amp; Habit Rules
                </h2>
                <p className="text-xs text-muted-foreground">
                  Adjust safe operational parameters (core custody &amp; pro-rata
                  math stay strictly locked)
                </p>
              </div>
            </div>

            <div className="max-w-xs space-y-1.5 text-xs">
              <label className="block font-medium text-text-description">
                Early Bird Cutoff
              </label>
              <AppSelect
                value={String(effectiveConfig.earlyBirdCutoffDay)}
                onChange={(val) =>
                  setField("earlyBirdCutoffDay", Number(val) || 5)
                }
                options={CUTOFF_DAY_OPTIONS}
              />
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-medium text-text-description">
                Quick Deposit Preset Chips (Add Deposit Modal · BDT)
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {effectiveConfig.quickDepositAmounts.map((amt) => (
                  <span
                    key={amt}
                    className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded border border-[#b9dacb] bg-[#e9f4ef] text-[#046c4e] text-xs font-semibold font-money"
                  >
                    +৳{amt.toLocaleString("en-IN")}
                    <button
                      type="button"
                      onClick={() => handleRemoveQuickAmount(amt)}
                      aria-label={`Remove ${amt}`}
                      className="p-0.5 rounded hover:bg-[#cce3d8] text-[#046c4e] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>

              <div className="flex items-center gap-2 max-w-xs pt-1">
                <input
                  type="number"
                  step="any"
                  value={quickAmountInput}
                  onChange={(e) => setQuickAmountInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddQuickAmount();
                    }
                  }}
                  placeholder="Add preset (e.g. 2000)"
                  className="flex-1 h-8 px-2.5 rounded border border-input bg-card text-xs text-foreground font-money focus:outline-none focus:ring-2 focus:ring-primary/15"
                />
                <button
                  type="button"
                  onClick={handleAddQuickAmount}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded border border-border bg-background hover:bg-muted text-xs font-medium text-foreground cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5 text-primary" />
                  Add
                </button>
              </div>
            </div>
          </section>

          {/* Card 3: Announcement Banner & Audit Freeze */}
          <section className="bg-card border border-border rounded-md p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded border bg-amber-50 text-amber-700 border-amber-200 flex items-center justify-center shrink-0">
                <Megaphone className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-foreground">
                  Group Notice &amp; Audit Freeze
                </h2>
                <p className="text-xs text-muted-foreground">
                  Pin an announcement across the dashboard or pause new entries
                  during monthly audit
                </p>
              </div>
            </div>

            {/* Announcement toggle + fields */}
            <div className="p-3.5 rounded border border-border bg-muted/25 space-y-3 text-xs">
              <label
                htmlFor="site-cfg-announcement-toggle"
                className="flex items-start gap-2.5 cursor-pointer select-none"
              >
                <Checkbox
                  id="site-cfg-announcement-toggle"
                  checked={effectiveConfig.announcementEnabled}
                  onCheckedChange={(checked) =>
                    setField("announcementEnabled", checked === true)
                  }
                  className="mt-0.5"
                />
                <div>
                  <p className="font-semibold text-foreground">
                    Show Dashboard Announcement Banner
                  </p>
                  <p className="text-muted-foreground mt-0.5">
                    Displays a pinned notice bar at the top of every member&apos;s
                    dashboard.
                  </p>
                </div>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block font-medium text-text-description">
                    Banner Tone
                  </label>
                  <AppSelect
                    value={effectiveConfig.announcementTone}
                    onChange={(val) =>
                      setField("announcementTone", val as AnnouncementTone)
                    }
                    options={ANNOUNCEMENT_TONE_OPTIONS}
                    size="sm"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="block font-medium text-text-description">
                    Announcement Message
                  </label>
                  <input
                    type="text"
                    maxLength={220}
                    value={effectiveConfig.announcementText}
                    onChange={(e) =>
                      setField("announcementText", e.target.value)
                    }
                    placeholder="e.g. Monthly closing starts tomorrow — submit deposits by 8 PM."
                    className="w-full h-8 px-2.5 rounded border border-input bg-card text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
                  />
                </div>
              </div>
            </div>

            {/* Audit Freeze toggle + reason */}
            <div className="p-3.5 rounded border border-amber-200/80 bg-amber-50/40 space-y-3 text-xs">
              <label
                htmlFor="site-cfg-freeze-toggle"
                className="flex items-start gap-2.5 cursor-pointer select-none"
              >
                <Checkbox
                  id="site-cfg-freeze-toggle"
                  checked={effectiveConfig.auditFreezeEnabled}
                  onCheckedChange={(checked) =>
                    setField("auditFreezeEnabled", checked === true)
                  }
                  className="mt-0.5"
                />
                <div>
                  <p className="font-semibold text-foreground flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-700" />
                    Enable Audit Freeze (Pause New Entries)
                  </p>
                  <p className="text-muted-foreground mt-0.5">
                    Temporarily blocks new deposit &amp; return submissions so
                    account totals stay fixed during closing reconciliation.
                  </p>
                </div>
              </label>

              <div className="space-y-1">
                <label className="block font-medium text-text-description">
                  Freeze Notice Shown to Members
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={effectiveConfig.auditFreezeReason}
                  onChange={(e) =>
                    setField("auditFreezeReason", e.target.value)
                  }
                  className="w-full h-8 px-2.5 rounded border border-input bg-card text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Right Column: Live Preview & Save Controls */}
        <aside className="xl:col-span-5 xl:sticky xl:top-20 space-y-4">
          <div className="bg-card border border-border rounded-md p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-primary" />
                <h2 className="text-sm font-semibold text-foreground">
                  Live Preview
                </h2>
              </div>
              {hasChanges ? (
                <StatusPill status="PENDING" label="Unsaved Changes" />
              ) : (
                <StatusPill status="APPROVED" label="Synced" />
              )}
            </div>

            {/* Simulated Header & Sidebar Brand Strip */}
            <div className="rounded-md border border-border bg-dashboard-bg p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-border">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded border border-border bg-card flex items-center justify-center shrink-0 overflow-hidden p-1">
                    <Image
                      src={effectiveConfig.iconLogoUrl}
                      alt={effectiveConfig.shortName}
                      width={24}
                      height={24}
                      unoptimized={effectiveConfig.iconLogoUrl.startsWith("http")}
                      className="h-6 w-6 object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">
                      {effectiveConfig.siteName}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {effectiveConfig.headerSubtitle}
                    </p>
                  </div>
                </div>
                <Image
                  src={effectiveConfig.logoUrl}
                  alt={effectiveConfig.siteName}
                  width={90}
                  height={28}
                  unoptimized={effectiveConfig.logoUrl.startsWith("http")}
                  className="h-6 w-auto object-contain shrink-0"
                />
              </div>

              {effectiveConfig.auditFreezeEnabled && (
                <div className="flex items-start gap-2 rounded border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-950">
                  <Lock className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Audit Freeze:</strong>{" "}
                    {effectiveConfig.auditFreezeReason}
                  </span>
                </div>
              )}

              {effectiveConfig.announcementEnabled &&
                effectiveConfig.announcementText.trim() && (
                  <div
                    className={`flex items-start gap-2 rounded border px-2.5 py-2 text-[11px] ${previewBannerClass}`}
                  >
                    <Megaphone className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{effectiveConfig.announcementText}</span>
                  </div>
                )}

              {!effectiveConfig.auditFreezeEnabled &&
                !(
                  effectiveConfig.announcementEnabled &&
                  effectiveConfig.announcementText.trim()
                ) && (
                  <p className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0" />
                    Normal operation — no active banner or submission freeze.
                  </p>
                )}

              <div className="pt-1 border-t border-border/70 space-y-1.5">
                <p className="text-[11px] text-muted-foreground">
                  Early Bird cutoff:{" "}
                  <strong className="text-foreground">
                    1st – {formatOrdinal(effectiveConfig.earlyBirdCutoffDay)}
                  </strong>{" "}
                  of month
                </p>
                <div className="flex flex-wrap gap-1">
                  {effectiveConfig.quickDepositAmounts.map((amt) => (
                    <span
                      key={amt}
                      className="px-2 py-0.5 rounded border border-border bg-card text-[10px] font-medium font-money text-foreground"
                    >
                      +৳{amt.toLocaleString("en-IN")}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
              <CustomButton
                type="button"
                variant="outline"
                btnText="Reset Defaults"
                icon={<RotateCcw className="w-3.5 h-3.5" />}
                onClick={() => setResetModalOpen(true)}
                disabled={isSaving || isResetting}
                className="h-9 px-3 border-border bg-card text-foreground hover:bg-muted text-xs font-medium cursor-pointer"
              />

              <div className="flex items-center gap-2">
                {hasChanges && (
                  <button
                    type="button"
                    onClick={() => setDraft({})}
                    className="h-9 px-3 rounded border border-border bg-card text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                  >
                    Discard
                  </button>
                )}
                <CustomButton
                  type="submit"
                  btnText="Save Config"
                  icon={<Save className="w-3.5 h-3.5" />}
                  loading={isSaving}
                  disabled={!hasChanges || isResetting}
                  className="h-9 px-4 bg-primary text-primary-foreground hover:bg-brand-dark text-xs font-medium cursor-pointer"
                />
              </div>
            </div>
          </div>
        </aside>
      </form>

      <ConfirmModal
        open={Boolean(removingAsset)}
        title={
          removingAsset === "icon"
            ? "Remove Custom Compact Icon?"
            : "Remove Custom Wide Logo?"
        }
        description="This removes your custom uploaded image and switches back to the default JomaJatra asset. Click Save Config to apply."
        confirmText="Remove & Use Default"
        tone="danger"
        onConfirm={() => {
          if (removingAsset === "icon") {
            setField("iconLogoUrl", DEFAULT_SITE_CONFIG.iconLogoUrl);
            toast.info("Reverted to default compact icon — click Save Config to apply");
          } else if (removingAsset === "logo") {
            setField("logoUrl", DEFAULT_SITE_CONFIG.logoUrl);
            toast.info("Reverted to default wide logo — click Save Config to apply");
          }
          setRemovingAsset(null);
        }}
        onClose={() => setRemovingAsset(null)}
      />

      <ConfirmModal
        open={resetModalOpen}
        title="Reset Site Configuration?"
        description="Restore all branding, Early Bird cutoff, quick deposit chips, and banner toggles back to JomaJatra factory defaults?"
        confirmText="Reset to Defaults"
        tone="default"
        loading={isResetting}
        onConfirm={handleConfirmReset}
        onClose={() => setResetModalOpen(false)}
      />
    </>
  );
}
