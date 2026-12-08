"use client";

import { Pagination } from "@/components/dashboard/pagination";
import { SearchBar } from "@/components/dashboard/search-bar";
import AppSelect from "@/components/shared/AppSelect";
import ConfirmModal from "@/components/shared/ConfirmModal";
import CopyButton from "@/components/shared/CopyButton";
import CustomButton from "@/components/shared/CustomButton";
import CustomModal from "@/components/shared/CustomModal";
import EmptyState from "@/components/shared/EmptyState";
import InlineLoader from "@/components/shared/InlineLoader";
import PageHeader from "@/components/shared/PageHeader";
import SecretInput from "@/components/shared/SecretInput";
import StatusPill from "@/components/shared/StatusPill";
import { Checkbox } from "@/components/ui/checkbox";
import {
  useDeleteSystemBackupMutation,
  useGetSystemBackupsQuery,
  useGetSystemOverviewQuery,
  useRestoreSystemBackupRecordMutation,
  useSyncBackupsToEmailMutation,
  useUpdateBackupPolicyMutation,
} from "@/redux/api/system/systemApi";
import { selectCurrentUser } from "@/redux/features/user/authSlice";
import { useAppSelector } from "@/redux/hooks";
import {
  formatBackupRecipientEmails,
  isValidBackupEmail,
  MAX_BACKUP_RECIPIENT_EMAILS,
  parseBackupRecipientEmails,
} from "@/lib/backup-recipients";
import { BACKUP_TRIGGERS, BackupTrigger } from "@/types/backend";
import { ISystemBackupRecord } from "@/types/global";
import { formatDateTime } from "@/utils/formatDate";
import { getApiErrorMessage } from "@/utils/formatMoney";
import useSetParamsForPagination from "@/utils/setParamsForPagination";
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Database,
  DatabaseBackup,
  Download,
  FileUp,
  HardDrive,
  Lock,
  Mail,
  Monitor,
  Plus,
  RefreshCw,
  RotateCcw,
  SearchX,
  Server,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import SiteConfigTab from "./SiteConfigTab";

const ResetTestDataModal = dynamic(
  () => import("../overview/ResetTestDataModal"),
  { ssr: false },
);
const CreateSnapshotModal = dynamic(() => import("./CreateSnapshotModal"), {
  ssr: false,
});
const ExportBackupModal = dynamic(() => import("./ExportBackupModal"), {
  ssr: false,
});
const RestoreBackupModal = dynamic(() => import("./RestoreBackupModal"), {
  ssr: false,
});
const SystemGuideModal = dynamic(() => import("./SystemGuideModal"), {
  ssr: false,
});

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "N/A";
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

/**
 * Admin-Only System Management & Recovery Center (/dashboard/system)
 * Provides read-only DB health telemetry, scheduled auto-backup policy,
 * BSON EJSON snapshots, AES-256-GCM encrypted export, and Dry-Run Atomic Restore.
 */
export default function SystemManagementPage() {
  const user = useAppSelector(selectCurrentUser);
  const isAdmin = user?.role === "ADMIN";

  const searchParams = useSearchParams();
  const setParams = useSetParamsForPagination();

  const rawTab = searchParams.get("tab");
  const activeTab: "backups" | "site-config" =
    rawTab === "site-config" ? "site-config" : "backups";
  const page = Number(searchParams.get("page") || "1");
  const search = searchParams.get("search") || "";
  const trigger = (searchParams.get("trigger") || "") as BackupTrigger | "";
  const onlyDeleted = isAdmin && searchParams.get("trash") === "1";

  const {
    data: overviewRes,
    isLoading: isOverviewLoading,
    isFetching: isOverviewFetching,
    refetch: refetchOverview,
  } = useGetSystemOverviewQuery(undefined, { skip: !isAdmin });

  const { data: backupsRes, isLoading: isBackupsLoading } =
    useGetSystemBackupsQuery(
      {
        page,
        limit: 10,
        search: search || undefined,
        trigger: trigger || undefined,
        onlyDeleted: onlyDeleted || undefined,
      },
      { skip: !isAdmin },
    );

  const [updatePolicy, { isLoading: isSavingPolicy }] =
    useUpdateBackupPolicyMutation();
  const [deleteBackup, { isLoading: isDeleting }] =
    useDeleteSystemBackupMutation();
  const [restoreBackupRecord, { isLoading: isRestoringRecord }] =
    useRestoreSystemBackupRecordMutation();

  const [createOpen, setCreateOpen] = useState(false);
  const [exportState, setExportState] = useState<{
    open: boolean;
    snapshot: ISystemBackupRecord | null;
  }>({ open: false, snapshot: null });
  const [restoreState, setRestoreState] = useState<{
    open: boolean;
    snapshot: ISystemBackupRecord | null;
  }>({ open: false, snapshot: null });
  const [deletingBackup, setDeletingBackup] =
    useState<ISystemBackupRecord | null>(null);
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [syncOnlyExtra, setSyncOnlyExtra] = useState(false);

  const [syncBackups, { isLoading: isSyncing }] =
    useSyncBackupsToEmailMutation();

  const overview = overviewRes?.data;
  const health = overview?.health;
  const policy = overview?.policy;

  const [autoBackupOverride, setAutoBackupOverride] = useState<boolean | null>(
    null,
  );
  const [retentionOverride, setRetentionOverride] = useState<string | null>(
    null,
  );
  const [emailAutoOverride, setEmailAutoOverride] = useState<boolean | null>(
    null,
  );
  const [recipientEmailOverride, setRecipientEmailOverride] = useState<
    string | null
  >(null);
  const [recipientDraft, setRecipientDraft] = useState("");
  const [emailEncryptionOverride, setEmailEncryptionOverride] = useState<
    boolean | null
  >(null);
  const [emailPassphraseDraft, setEmailPassphraseDraft] = useState("");

  const autoBackupEnabled =
    autoBackupOverride ?? policy?.autoBackupEnabled ?? true;
  const retentionCount =
    retentionOverride ?? String(policy?.retentionCount ?? 14);
  const emailBackupOnAuto =
    emailAutoOverride ?? policy?.emailBackupOnAuto ?? false;
  const emailEncryptionEnabled =
    emailEncryptionOverride ?? policy?.emailBackupEncryptionEnabled ?? false;
  const backupRecipientEmail =
    recipientEmailOverride ?? policy?.backupRecipientEmail ?? "";
  const primaryAdminEmail = user?.email?.trim().toLowerCase() || "";
  const recipientEmails = parseBackupRecipientEmails(backupRecipientEmail).filter(
    (email) => email !== primaryAdminEmail,
  );

  if (!isAdmin) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="System & Site Config"
          subtitle="Restricted Admin control center"
        />
        <EmptyState
          tone="trash"
          icon={<ShieldAlert className="w-5 h-5" />}
          title="Admin Access Required"
          description="Only the active group Admin can view database diagnostics, manage auto-backup schedules, export snapshots, or run database restores."
        />
      </div>
    );
  }

  const backups = backupsRes?.data || [];
  const meta = backupsRes?.meta;

  const commitRecipientInput = (rawValue: string): string[] | null => {
    const incoming = parseBackupRecipientEmails(rawValue);
    if (incoming.length === 0) {
      setRecipientDraft("");
      return recipientEmails;
    }

    const invalid = incoming.find((email) => !isValidBackupEmail(email));
    if (invalid) {
      toast.error(`Please enter a valid email address (${invalid})`);
      return null;
    }

    const filteredIncoming = incoming.filter((email) => {
      if (primaryAdminEmail && email === primaryAdminEmail) {
        toast.info(
          `${primaryAdminEmail} already receives backups automatically as the primary Admin`,
        );
        return false;
      }
      return true;
    });

    const merged = parseBackupRecipientEmails(
      [...recipientEmails, ...filteredIncoming].join(", "),
    );
    if (merged.length > MAX_BACKUP_RECIPIENT_EMAILS) {
      toast.error(
        `You can add up to ${MAX_BACKUP_RECIPIENT_EMAILS} extra backup emails`,
      );
      return null;
    }

    setRecipientEmailOverride(formatBackupRecipientEmails(merged));
    setRecipientDraft("");
    return merged;
  };

  const handleRemoveRecipient = (targetEmail: string) => {
    const next = recipientEmails.filter((email) => email !== targetEmail);
    setRecipientEmailOverride(formatBackupRecipientEmails(next));
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericRetention = Number(retentionCount);
    if (
      Number.isNaN(numericRetention) ||
      numericRetention < 3 ||
      numericRetention > 30
    ) {
      toast.error("Retention count must be between 3 and 30 snapshots");
      return;
    }

    // Automatically absorb any pending email left in the input box on Save
    let finalEmails = recipientEmails;
    if (recipientDraft.trim()) {
      const committed = commitRecipientInput(recipientDraft);
      if (!committed) return;
      finalEmails = committed;
    }

    const trimmedPass = emailPassphraseDraft.trim();
    if (
      emailEncryptionEnabled &&
      !trimmedPass &&
      !policy?.hasEmailBackupPassphrase
    ) {
      toast.error(
        "Please create a backup lock password (min 6 characters) before enabling email lock",
      );
      return;
    }
    if (trimmedPass && trimmedPass.length < 6) {
      toast.error("Backup lock password must be at least 6 characters");
      return;
    }

    try {
      await updatePolicy({
        autoBackupEnabled,
        retentionCount: numericRetention,
        emailBackupOnAuto,
        backupRecipientEmail: formatBackupRecipientEmails(finalEmails),
        emailBackupEncryptionEnabled: emailEncryptionEnabled,
        ...(trimmedPass ? { emailBackupPassphrase: trimmedPass } : {}),
      }).unwrap();
      setAutoBackupOverride(null);
      setRetentionOverride(null);
      setEmailAutoOverride(null);
      setRecipientEmailOverride(null);
      setEmailPassphraseDraft("");
      setEmailEncryptionOverride(null);
      toast.success("Auto-backup policy saved");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to update backup policy"));
    }
  };

  const handleSyncOldBackups = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await syncBackups({ onlyExtraEmails: syncOnlyExtra }).unwrap();
      const info = res.data;
      if (info && info.failedRecipients.length > 0) {
        toast.warning(
          `Sent ${info.snapshotCount} backup(s), but failed for: ${info.failedRecipients.join(", ")}`,
        );
      } else {
        toast.success(
          info
            ? `Sent ${info.snapshotCount} saved backup(s) (${info.totalKb} KB) to ${info.recipients.join(", ")}`
            : "Saved backups synced to email",
        );
      }
      setSyncModalOpen(false);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to sync saved backups"));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingBackup) return;
    try {
      await deleteBackup(deletingBackup.id).unwrap();
      toast.success("Backup snapshot moved to trash");
      setDeletingBackup(null);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to delete snapshot"));
    }
  };

  const handleRestoreRecord = async (id: string) => {
    try {
      await restoreBackupRecord(id).unwrap();
      toast.success("Backup snapshot restored from trash");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not restore snapshot"));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="System & Site Config"
        subtitle="Manage branding, ledger rules, notice banners, database diagnostics, snapshots & atomic restore"
        actions={
          activeTab === "backups" ? (
            <>
              <button
                type="button"
                onClick={() => setGuideOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 h-9 min-h-9 px-3.5 rounded border border-[#b4cabe] bg-card text-foreground text-xs font-medium leading-none shadow-[0_1px_2px_rgba(7,42,31,0.05)] hover:bg-muted hover:border-[#8faea0] transition-colors cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 text-primary" />
                Backup Guide
              </button>
              <button
                type="button"
                onClick={() =>
                  setRestoreState({ open: true, snapshot: null })
                }
                className="inline-flex items-center justify-center gap-1.5 h-9 min-h-9 px-3.5 rounded border border-[#b4cabe] bg-card text-foreground text-xs font-medium leading-none shadow-[0_1px_2px_rgba(7,42,31,0.05)] hover:bg-muted hover:border-[#8faea0] transition-colors cursor-pointer"
              >
                <FileUp className="w-3.5 h-3.5 text-primary" />
                Import &amp; Restore
              </button>
              <button
                type="button"
                onClick={() =>
                  setExportState({ open: true, snapshot: null })
                }
                className="inline-flex items-center justify-center gap-1.5 h-9 min-h-9 px-3.5 rounded border border-[#b4cabe] bg-card text-foreground text-xs font-medium leading-none shadow-[0_1px_2px_rgba(7,42,31,0.05)] hover:bg-muted hover:border-[#8faea0] transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-primary" />
                Export DB
              </button>
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 h-9 min-h-9 px-3.5 rounded border border-primary bg-primary text-primary-foreground text-xs font-medium leading-none shadow-[0_1px_2px_rgba(7,42,31,0.08)] hover:bg-brand-dark hover:border-brand-dark transition-colors cursor-pointer"
              >
                <DatabaseBackup className="w-3.5 h-3.5" />
                Create Snapshot
              </button>
            </>
          ) : undefined
        }
      />

      {/* Responsive Tabs matching Notification Center pattern */}
      <div className="grid grid-cols-2 gap-1.5 pb-3 border-b border-border sm:pb-0 sm:flex sm:items-center sm:gap-1">
        <button
          type="button"
          onClick={() => setParams({ tab: "backups" })}
          className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 sm:py-2.5 text-xs font-medium rounded sm:rounded-none border sm:border-0 sm:border-b-2 sm:-mb-px transition-colors cursor-pointer ${
            activeTab === "backups"
              ? "border-primary bg-primary/10 text-primary sm:bg-transparent"
              : "border-border text-muted-foreground hover:text-foreground hover:bg-muted/40 sm:border-transparent sm:hover:bg-transparent"
          }`}
        >
          <Database className="w-3.5 h-3.5 shrink-0" />
          Backups &amp; Health
        </button>

        <button
          type="button"
          onClick={() => setParams({ tab: "site-config" })}
          className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 sm:py-2.5 text-xs font-medium rounded sm:rounded-none border sm:border-0 sm:border-b-2 sm:-mb-px transition-colors cursor-pointer ${
            activeTab === "site-config"
              ? "border-primary bg-primary/10 text-primary sm:bg-transparent"
              : "border-border text-muted-foreground hover:text-foreground hover:bg-muted/40 sm:border-transparent sm:hover:bg-transparent"
          }`}
        >
          <Settings2 className="w-3.5 h-3.5 shrink-0" />
          Site Configuration
        </button>
      </div>

      {activeTab === "site-config" ? (
        <SiteConfigTab />
      ) : (
        <>
          {/* Section 1: Read-Only Database Health & Connection Monitor */}
      <section className="bg-card border border-border rounded-md p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded border bg-[#e9f4ef] text-[#046c4e] border-[#cce3d8] flex items-center justify-center shrink-0">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Database Health &amp; Read-Only Diagnostics
              </h2>
              <p className="text-xs text-muted-foreground">
                Live MongoDB telemetry (connection credentials stay secured in
                server Environment Variables)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => refetchOverview()}
            disabled={isOverviewFetching}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded border border-border bg-background text-xs font-medium text-foreground hover:bg-muted cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isOverviewFetching ? "animate-spin" : ""}`}
            />
            Test Connection
          </button>
        </div>

        {isOverviewLoading || !health ? (
          <InlineLoader text="Checking database connection & stats..." />
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded border border-border bg-muted/25 space-y-1">
                <p className="text-muted-foreground">Connection Status</p>
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <CheckCircle2 className="w-4 h-4 text-[#046c4e]" />
                  <span>{health.connected ? "Connected" : "Disconnected"}</span>
                  <span className="font-mono text-primary">
                    ({health.latencyMs} ms)
                  </span>
                </div>
                <p
                  className="text-[11px] font-mono text-muted-foreground truncate"
                  title={`${health.maskedHost} / ${health.dbName}`}
                >
                  {health.maskedHost} • {health.dbName}
                </p>
              </div>

              <div className="p-3 rounded border border-border bg-muted/25 space-y-1">
                <p className="text-muted-foreground flex items-center gap-1">
                  <HardDrive className="w-3.5 h-3.5" />
                  Storage Footprint
                </p>
                <p className="text-sm font-semibold font-money text-foreground">
                  {formatBytes(health.storage.dataSizeBytes)}
                </p>
                <p className="text-[11px] text-muted-foreground font-money">
                  Indexes: {formatBytes(health.storage.indexSizeBytes)}
                </p>
              </div>

              <div className="p-3 rounded border border-border bg-muted/25 space-y-1">
                <p className="text-muted-foreground flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" />
                  Daily Auto-Cron Readiness
                </p>
                <p
                  className={`text-sm font-semibold ${health.cronConfigured ? "text-[#046c4e]" : "text-gold-dark"}`}
                >
                  {health.cronConfigured
                    ? "CRON_SECRET Active"
                    : "CRON_SECRET Not Set"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {policy?.lastAutoBackupAt
                    ? `Last run: ${formatDateTime(policy.lastAutoBackupAt)}`
                    : "Schedule: Daily 03:00 AM BDT"}
                </p>
              </div>

              <div className="p-3 rounded border border-border bg-muted/25 space-y-1">
                <p className="text-muted-foreground flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5" />
                  Off-Site Email Delivery
                </p>
                <p
                  className={`text-sm font-semibold ${health.smtpConfigured ? "text-[#046c4e]" : "text-muted-foreground"}`}
                >
                  {health.smtpConfigured ? "SMTP Ready" : "SMTP Not Configured"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {health.smtpConfigured
                    ? "Can email compressed backups"
                    : "Configure SMTP in .env for email copies"}
                </p>
              </div>
            </div>

            {health.topology && (
              <div className="rounded border border-border bg-muted/20 px-3 py-2.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
                  {/* Hop 1: User Browser */}
                  <div
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-border bg-card shadow-2xs"
                    title={
                      health.topology.client.edgePop
                        ? `Vercel Edge POP: ${health.topology.client.edgePop}`
                        : "Connected Browser"
                    }
                  >
                    <Monitor className="w-3.5 h-3.5 text-[#285a84] shrink-0" />
                    <span className="text-muted-foreground">Browser:</span>
                    <span className="font-semibold text-foreground">
                      {health.topology.client.label}
                    </span>
                  </div>

                  {/* Connector 1 <-> 2 */}
                  <div className="inline-flex items-center gap-1 text-[11px] font-mono text-muted-foreground px-0.5">
                    <span className="hidden sm:inline-block w-4 border-t border-dashed border-border" />
                    <ArrowLeftRight className="w-3 h-3 text-primary shrink-0" />
                    <span className="hidden sm:inline-block w-4 border-t border-dashed border-border" />
                  </div>

                  {/* Hop 2: App Server */}
                  <div
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#cce3d8] bg-[#f4faf7] shadow-2xs"
                    title={`${health.topology.appServer.platform} • ${health.topology.appServer.fluidCompute ? "Fluid Compute" : "Node Runtime"} (${health.topology.appServer.environment})`}
                  >
                    <Server className="w-3.5 h-3.5 text-[#046c4e] shrink-0" />
                    <span className="text-muted-foreground">
                      {health.topology.appServer.platform}:
                    </span>
                    <span className="font-semibold text-foreground">
                      {health.topology.appServer.regionCode === "localhost"
                        ? "localhost (Dev)"
                        : health.topology.appServer.regionLabel}
                    </span>
                  </div>

                  {/* Connector 2 <-> 3 with live ping */}
                  <div className="inline-flex items-center gap-1 text-[11px] font-mono">
                    <span className="hidden sm:inline-block w-3 border-t border-dashed border-primary/40" />
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-primary/10 text-primary font-semibold whitespace-nowrap">
                      <ArrowLeftRight className="w-3 h-3 shrink-0" />
                      {health.latencyMs} ms
                    </span>
                    <span className="hidden sm:inline-block w-3 border-t border-dashed border-primary/40" />
                  </div>

                  {/* Hop 3: MongoDB Server */}
                  <div
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-[#d4dced] bg-[#f5f7fc] shadow-2xs"
                    title={`${health.topology.database.provider} • ${health.topology.database.nodesCount || "?"} nodes • ${health.dbName}`}
                  >
                    <Database className="w-3.5 h-3.5 text-[#3b5284] shrink-0" />
                    <span className="text-muted-foreground">
                      MongoDB ({health.topology.database.provider}):
                    </span>
                    <span className="font-semibold text-foreground">
                      {health.topology.database.regionLabel}
                    </span>
                  </div>
                </div>

                {/* Co-location badge */}
                <div className="shrink-0">
                  {health.topology.coLocated === true ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-[#046c4e] text-[11px] font-medium">
                      <CheckCircle2 className="w-3 h-3" />
                      Same Region
                    </span>
                  ) : health.topology.coLocated === false ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-800 text-[11px] font-medium">
                      Cross-Region
                    </span>
                  ) : health.topology.appServer.platform === "Local Node.js" ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded border border-border bg-card text-muted-foreground text-[11px] font-medium">
                      Local Dev
                    </span>
                  ) : null}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px]">
              <span className="font-medium text-muted-foreground mr-1">
                Live Records:
              </span>
              <span className="px-2 py-0.5 rounded bg-muted font-money">
                Members: {health.collections.users}
              </span>
              <span className="px-2 py-0.5 rounded bg-muted font-money">
                Accounts: {health.collections.paymentAccounts}
              </span>
              <span className="px-2 py-0.5 rounded bg-muted font-money">
                Deposits: {health.collections.deposits}
              </span>
              <span className="px-2 py-0.5 rounded bg-muted font-money">
                Returns: {health.collections.depositReturns}
              </span>
              <span className="px-2 py-0.5 rounded bg-muted font-money">
                Transfers: {health.collections.accountTransfers}
              </span>
              <span className="px-2 py-0.5 rounded bg-muted font-money">
                Charges: {health.collections.accountCharges}
              </span>
              <span className="px-2 py-0.5 rounded bg-muted font-money">
                Targets: {health.collections.monthlyTargets}
              </span>
              <span className="px-2 py-0.5 rounded bg-muted font-money">
                Logs: {health.collections.activityLogs}
              </span>
            </div>

            <div className="flex items-start gap-2 p-2.5 rounded border border-border bg-background text-[11px] text-muted-foreground">
              <Lock className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
              <span>
                <strong className="text-foreground">
                  Why isn&apos;t MONGODB_URI editable here?
                </strong>{" "}
                For serverless consistency and security, DB connection strings
                always live in Vercel Environment Variables /{" "}
                <code className="font-mono">.env</code>. To migrate clusters,
                export a snapshot here, point the new deployment to your new
                cluster, and run Atomic Restore.
              </span>
            </div>
          </>
        )}
      </section>

      {/* Section 2: Auto-Backup Policy & Danger Reset */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form
          onSubmit={handleSavePolicy}
          className="lg:col-span-2 bg-card border border-border rounded-md p-5 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Automated Backup Policy
              </h2>
              <p className="text-xs text-muted-foreground">
                Controls Vercel daily cron snapshots, auto-pruning retention &amp;
                off-site email copies
              </p>
            </div>
            {policy?.lastAutoBackupStatus && (
              <StatusPill
                status={
                  policy.lastAutoBackupStatus === "SUCCESS"
                    ? "APPROVED"
                    : "REJECTED"
                }
                label={`Last Cron: ${policy.lastAutoBackupStatus}`}
              />
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
            <label
              htmlFor="sys-auto-enabled"
              className="flex items-start gap-2.5 p-3 rounded border border-border bg-muted/25 cursor-pointer select-none"
            >
              <Checkbox
                id="sys-auto-enabled"
                checked={autoBackupEnabled}
                onCheckedChange={(checked) =>
                  setAutoBackupOverride(checked === true)
                }
                className="mt-0.5"
              />
              <div>
                <p className="font-semibold text-foreground">
                  Enable Daily Scheduled Backup
                </p>
                <p className="text-muted-foreground mt-0.5">
                  Captures gzip EJSON snapshot daily via{" "}
                  <code className="font-mono">/api/v1/cron/backup</code>
                </p>
              </div>
            </label>

            <label
              htmlFor="sys-email-auto"
              className="flex items-start gap-2.5 p-3 rounded border border-border bg-muted/25 cursor-pointer select-none"
            >
              <Checkbox
                id="sys-email-auto"
                checked={emailBackupOnAuto}
                onCheckedChange={(checked) =>
                  setEmailAutoOverride(checked === true)
                }
                className="mt-0.5"
              />
              <div>
                <p className="font-semibold text-foreground">
                  Email Off-Site Copy Automatically
                </p>
                <p className="text-muted-foreground mt-0.5">
                  Emails compressed .json.gz snapshot to Admin for cluster-independent safety
                </p>
              </div>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-text-description">
                Auto-Snapshot Retention Limit (3–30)
              </label>
              <input
                type="number"
                min={3}
                max={30}
                value={retentionCount}
                onChange={(e) => setRetentionOverride(e.target.value)}
                className="w-full h-9 px-3 rounded border border-input bg-card text-sm font-money text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-text-description">
                Extra Off-Site Backup Emails (Optional)
              </label>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  inputMode="email"
                  name="offsite-backup-email"
                  autoComplete="off"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  data-bwignore="true"
                  data-form-type="other"
                  placeholder="Add extra Gmail & press Enter"
                  value={recipientDraft}
                  onChange={(e) => setRecipientDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === "," || e.key === ";") {
                      e.preventDefault();
                      commitRecipientInput(recipientDraft);
                    }
                  }}
                  className="flex-1 min-w-0 h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
                />
                <button
                  type="button"
                  onClick={() => commitRecipientInput(recipientDraft)}
                  disabled={
                    !recipientDraft.trim() ||
                    recipientEmails.length >= MAX_BACKUP_RECIPIENT_EMAILS
                  }
                  className="h-9 px-2.5 inline-flex items-center gap-1 rounded border border-input bg-muted/40 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {primaryAdminEmail && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-muted/70 text-foreground border border-border text-[11px] font-medium">
                    <Lock className="w-3 h-3 shrink-0 text-primary" />
                    <span className="max-w-[210px] truncate">
                      {primaryAdminEmail}
                    </span>
                    <span className="text-[10px] text-muted-foreground">
                      (Primary)
                    </span>
                  </span>
                )}
                {recipientEmails.map((email) => (
                  <span
                    key={email}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20 text-[11px] font-medium"
                  >
                    <Mail className="w-3 h-3 shrink-0" />
                    <span className="max-w-[200px] truncate">{email}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveRecipient(email)}
                      aria-label={`Remove ${email}`}
                      className="p-0.5 rounded hover:bg-primary/15 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>

              <p className="text-[11px] text-muted-foreground">
                Active Admin always receives backups automatically. Add up to{" "}
                {MAX_BACKUP_RECIPIENT_EMAILS} extra emails to also receive future off-site copies.
              </p>
            </div>
          </div>

          <div className="p-3 rounded border border-border bg-muted/20 space-y-2.5">
            <div className="space-y-1 text-xs">
              <div className="flex items-center gap-1.5 flex-wrap">
                <label
                  htmlFor="sys-email-lock"
                  className="inline-flex items-center gap-2.5 font-semibold text-foreground cursor-pointer select-none"
                >
                  <Checkbox
                    id="sys-email-lock"
                    checked={emailEncryptionEnabled}
                    onCheckedChange={(checked) =>
                      setEmailEncryptionOverride(checked === true)
                    }
                  />
                  <span>Password-Lock Backup Emails</span>
                </label>
                {emailEncryptionEnabled && policy?.hasEmailBackupPassphrase ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#ecfdf5] text-[#046c4e] border border-[#a7f3d0] text-[10px] font-medium">
                    <Lock className="w-2.5 h-2.5" />
                    Active (AES-256)
                  </span>
                ) : !emailEncryptionEnabled &&
                  policy?.hasEmailBackupPassphrase ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border text-[10px] font-medium">
                    Lock OFF (Password kept)
                  </span>
                ) : null}
              </div>
              <p className="pl-6 text-muted-foreground">
                Locks emailed backup files with AES-256 so nobody can open them without your password—even if Gmail is hacked.
              </p>
            </div>

            {emailEncryptionEnabled && (
              <div className="pl-6 space-y-1">
                <SecretInput
                  name="backup-lock-password"
                  autoComplete="new-password"
                  placeholder={
                    policy?.hasEmailBackupPassphrase
                      ? "Password already saved — leave blank to keep it, or type a new one"
                      : "Create a backup lock password (min 6 characters)"
                  }
                  value={emailPassphraseDraft}
                  onChange={(e) => setEmailPassphraseDraft(e.target.value)}
                  className="w-full h-9 px-3 rounded border border-input bg-card text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
                />
                <p className="text-[11px] text-muted-foreground">
                  Save Policy after enabling. Never written inside emails—you will need this password when restoring an emailed file.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-muted-foreground">
              {policy?.lastAutoBackupMessage || "Manual snapshots are never auto-pruned."}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!health?.smtpConfigured}
                onClick={() => {
                  setSyncOnlyExtra(false);
                  setSyncModalOpen(true);
                }}
                title={
                  health?.smtpConfigured
                    ? "Send all saved snapshots with dates to configured backup email(s)"
                    : "Configure SMTP credentials first"
                }
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded border border-input bg-card text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
              >
                <Mail className="w-3.5 h-3.5 text-primary" />
                Sync Old Backups
              </button>
              <CustomButton
                type="submit"
                btnText="Save Policy"
                loading={isSavingPolicy}
                className="h-9 px-4 bg-primary text-primary-foreground hover:bg-brand-dark cursor-pointer text-xs"
              />
            </div>
          </div>
        </form>

        {/* Danger Zone: Safe Clean Reset */}
        <div className="bg-card border border-error/30 rounded-md p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-error">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <h2 className="text-sm font-semibold">
                Clean / Fresh Start Zone
              </h2>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Need to wipe test transactions before launching? Take a{" "}
              <strong className="text-foreground">Snapshot</strong> or{" "}
              <strong className="text-foreground">Export DB</strong> first, then
              clean test records while keeping your Admin login (and optionally
              members) intact. Saved backup snapshots stay safe even after
              reset.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setResetModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded border border-error/40 bg-error-5 text-error text-xs font-medium hover:bg-error-20 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Test Database
          </button>
        </div>
      </div>

      {/* Section 3: Saved Snapshots History (Paginated, Searchable, Trash/Restore) */}
      <section className="space-y-3">
        <div className="bg-card border border-border rounded-md p-3.5 flex flex-wrap items-center gap-2.5">
          <SearchBar
            placeholder="Search snapshot title, note, or SHA-256..."
            className="flex-1 min-w-52"
          />

          <AppSelect
            value={trigger}
            onChange={(val) => setParams({ trigger: val || null, page: 1 })}
            options={[
              { value: "", label: "All Triggers" },
              ...BACKUP_TRIGGERS.map((t) => ({
                value: t,
                label: t.replace(/_/g, " "),
              })),
            ]}
            className="w-40 text-xs"
          />

          <button
            type="button"
            onClick={() =>
              setParams({ trash: onlyDeleted ? null : "1", page: 1 })
            }
            className={`inline-flex items-center justify-center gap-1.5 h-9 min-h-9 px-3 rounded border text-xs font-medium transition-colors cursor-pointer ${
              onlyDeleted
                ? "bg-muted border-primary text-primary"
                : "bg-card border-[#b4cabe] text-foreground hover:bg-muted"
            }`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            {onlyDeleted ? "Viewing Trash" : "Trash"}
          </button>

          {(trigger || search) && (
            <button
              type="button"
              onClick={() =>
                setParams({ trigger: null, search: null, page: 1 })
              }
              className="h-9 px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>

        {isBackupsLoading ? (
          <InlineLoader text="Loading backup snapshots..." />
        ) : backups.length === 0 ? (
          onlyDeleted ? (
            <EmptyState
              tone="trash"
              icon={<Trash2 className="w-5 h-5" />}
              title="Backup trash is empty"
              description="Soft-deleted backup snapshots appear here for Admin recovery."
            />
          ) : search || trigger ? (
            <EmptyState
              tone="search"
              icon={<SearchX className="w-5 h-5" />}
              title="No snapshots match your filters"
              description="Clear your search or trigger filter to view all saved snapshots."
              action={{
                label: "Clear Filters",
                onClick: () =>
                  setParams({ trigger: null, search: null, page: 1 }),
              }}
            />
          ) : (
            <EmptyState
              icon={<ShieldCheck className="w-5 h-5" />}
              title="No saved backup snapshots yet"
              description="Create your first BSON EJSON snapshot before making major changes or resetting test records."
              action={{
                label: "Create First Snapshot",
                variant: "primary",
                icon: <DatabaseBackup className="w-3.5 h-3.5" />,
                onClick: () => setCreateOpen(true),
              }}
            />
          )
        ) : (
          <div className="bg-card border border-border rounded-md overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground border-b border-border">
                  <tr>
                    <th className="px-4 py-3">Snapshot &amp; Captured</th>
                    <th className="px-4 py-3">Trigger</th>
                    <th className="px-4 py-3">Records Summary</th>
                    <th className="px-4 py-3">Size &amp; SHA-256</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {backups.map((snap) => (
                    <tr key={snap.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <p className="font-medium text-foreground text-xs">
                          {snap.title}
                        </p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {formatDateTime(snap.createdAt)}
                          {snap.createdBy?.name
                            ? ` • by ${snap.createdBy.name}`
                            : ""}
                        </p>
                        {snap.note && (
                          <p
                            className="text-[11px] text-muted-foreground truncate max-w-64"
                            title={snap.note}
                          >
                            {snap.note}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusPill
                          status={
                            snap.trigger === "PRE_RESTORE"
                              ? "PENDING"
                              : "APPROVED"
                          }
                          label={snap.trigger.replace(/_/g, " ")}
                        />
                      </td>

                      <td className="px-4 py-3 text-xs text-muted-foreground font-money">
                        {snap.counts.users} users • {snap.counts.paymentAccounts}{" "}
                        acc • {snap.counts.deposits} dep •{" "}
                        {snap.counts.depositReturns} ret
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="text-xs font-money text-foreground">
                          {formatBytes(snap.compressedBytes)}{" "}
                          <span className="text-[11px] text-muted-foreground">
                            (from {formatBytes(snap.uncompressedBytes)})
                          </span>
                        </p>
                        <div className="inline-flex items-center gap-1 mt-0.5">
                          <span className="text-[11px] font-mono text-muted-foreground">
                            {snap.checksumSha256.slice(0, 12)}…
                          </span>
                          <CopyButton
                            value={snap.checksumSha256}
                            label="SHA-256"
                            size="xs"
                          />
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {onlyDeleted ? (
                            <button
                              type="button"
                              disabled={isRestoringRecord}
                              onClick={() => handleRestoreRecord(snap.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border text-xs font-medium text-primary hover:bg-muted cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Restore
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setExportState({ open: true, snapshot: snap })
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                                title="Export EJSON / Encrypted file"
                              >
                                <Download className="w-3.5 h-3.5 text-primary" />
                                Export
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setRestoreState({
                                    open: true,
                                    snapshot: snap,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-amber-300 bg-amber-50 text-amber-800 text-xs font-medium hover:bg-amber-100 cursor-pointer"
                                title="Preview & restore database to this snapshot"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                Recover
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingBackup(snap)}
                                className="p-1.5 rounded text-muted-foreground hover:text-error hover:bg-error-5 cursor-pointer"
                                title="Move snapshot to trash"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {meta && meta.totalPage > 1 && (
              <div className="px-4 border-t border-border">
                <Pagination
                  currentPage={meta.page}
                  totalPages={meta.totalPage}
                  totalItems={meta.total}
                  itemsPerPage={meta.limit}
                />
              </div>
            )}
          </div>
        )}
      </section>
        </>
      )}

      {/* Modals */}
      <CreateSnapshotModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        smtpConfigured={Boolean(health?.smtpConfigured)}
      />

      <ExportBackupModal
        isOpen={exportState.open}
        snapshot={exportState.snapshot}
        onClose={() => setExportState({ open: false, snapshot: null })}
      />

      <RestoreBackupModal
        isOpen={restoreState.open}
        snapshot={restoreState.snapshot}
        onClose={() => setRestoreState({ open: false, snapshot: null })}
      />

      <ResetTestDataModal
        isOpen={resetModalOpen}
        onClose={() => setResetModalOpen(false)}
      />

      <SystemGuideModal
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
      />

      <ConfirmModal
        open={Boolean(deletingBackup)}
        title="Move Snapshot to Trash?"
        description={
          deletingBackup
            ? `Remove "${deletingBackup.title}" from active backup list? You can still recover it from Backup Trash.`
            : ""
        }
        confirmText="Move to Trash"
        tone="danger"
        loading={isDeleting}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeletingBackup(null)}
      />

      <CustomModal
        isOpen={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        title="Sync Saved Backups to Email"
        className="max-w-md"
      >
        <form onSubmit={handleSyncOldBackups} className="space-y-4">
          <div className="p-3 rounded border border-border bg-muted/35 text-xs space-y-2">
            <p className="text-foreground leading-relaxed">
              Sends all existing saved snapshots from the database—with their original dates—together so every backup inbox stays in sync.
            </p>
            <div className="flex items-center justify-between pt-1 border-t border-border/70">
              <span className="text-muted-foreground">Protection mode</span>
              <span
                className={`font-semibold ${
                  policy?.emailBackupEncryptionEnabled &&
                  policy?.hasEmailBackupPassphrase
                    ? "text-[#046c4e]"
                    : "text-foreground"
                }`}
              >
                {policy?.emailBackupEncryptionEnabled &&
                policy?.hasEmailBackupPassphrase
                  ? "Password Locked (.jjbackup.json.gz)"
                  : "Unlocked Gzip (.json.gz)"}
              </span>
            </div>
            <div className="flex items-start justify-between gap-3">
              <span className="text-muted-foreground shrink-0">Recipients</span>
              <span className="text-right font-medium text-foreground break-all">
                {syncOnlyExtra && recipientEmails.length > 0
                  ? recipientEmails.join(", ")
                  : [primaryAdminEmail, ...recipientEmails]
                      .filter(Boolean)
                      .join(", ")}
              </span>
            </div>
          </div>

          {(emailPassphraseDraft.trim() ||
            emailEncryptionOverride !== null ||
            recipientDraft.trim() ||
            recipientEmailOverride !== null) && (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-2">
              Tip: You have unsaved changes in Backup Policy—click{" "}
              <strong>Save Policy</strong> first so Sync uses your new settings.
            </p>
          )}

          {policy?.hasEmailBackupPassphrase &&
            !policy?.emailBackupEncryptionEnabled &&
            emailEncryptionOverride === null && (
              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-2">
                Note: Your lock password is saved, but{" "}
                <strong>Password-Lock Backup Emails</strong> is currently{" "}
                <strong>OFF</strong>. Turn that checkbox ON and click{" "}
                <strong>Save Policy</strong> first if you want locked files.
              </p>
            )}

          {recipientEmails.length > 0 && (
            <label
              htmlFor="sync-only-extra"
              className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none"
            >
              <Checkbox
                id="sync-only-extra"
                checked={syncOnlyExtra}
                onCheckedChange={(checked) =>
                  setSyncOnlyExtra(checked === true)
                }
              />
              <span>
                Send only to Extra Email(s) ({recipientEmails.join(", ")})
              </span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setSyncModalOpen(false)}
              className="h-9 px-3.5 rounded border border-input bg-card text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
            >
              Cancel
            </button>
            <CustomButton
              type="submit"
              btnText="Send Saved Backups"
              loading={isSyncing}
              className="h-9 px-4 bg-primary text-primary-foreground hover:bg-brand-dark cursor-pointer text-xs"
            />
          </div>
        </form>
      </CustomModal>
    </div>
  );
}
