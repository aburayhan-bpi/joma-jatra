"use client";

import AppSelect from "@/components/shared/AppSelect";
import CustomModal from "@/components/shared/CustomModal";
import InlineLoader from "@/components/shared/InlineLoader";
import StatusPill from "@/components/shared/StatusPill";
import { SearchInput } from "@/components/dashboard/search-bar";
import {
  useGetNotificationCampaignDetailsQuery,
  useUpdateNotificationCampaignMutation,
} from "@/redux/api/notifications/notificationsApi";
import { EmailDeliveryStatus, PushDeliveryStatus } from "@/types/backend";
import { INotificationCampaign } from "@/types/global";
import { getApiErrorMessage } from "@/utils/formatMoney";
import {
  Bell,
  CheckCircle2,
  Edit3,
  Mail,
  MousePointerClick,
  RefreshCw,
  Send,
  Smartphone,
  XCircle,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

interface DeliveryReportModalProps {
  campaignId: string | null;
  onClose: () => void;
  onEditCampaign: (campaign: INotificationCampaign) => void;
}

const PUSH_STATUS_UI: Record<
  PushDeliveryStatus,
  { label: string; className: string }
> = {
  CLICKED: {
    label: "Opened",
    className: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  SHOWN: {
    label: "Shown on Device",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  DISPATCHED: {
    label: "Sent to Push Service",
    className: "bg-sky-50 text-sky-700 border-sky-200",
  },
  NO_DEVICE: {
    label: "No Push Device",
    className: "bg-muted text-muted-foreground border-border",
  },
  FAILED: {
    label: "Push Failed",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
  SKIPPED: {
    label: "Skipped",
    className: "bg-muted text-muted-foreground border-border",
  },
};

const EMAIL_STATUS_UI: Record<
  EmailDeliveryStatus,
  { label: string; className: string }
> = {
  SENT: {
    label: "Email Sent",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  FAILED: {
    label: "Email Failed",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
  SKIPPED: {
    label: "Skipped",
    className: "bg-muted text-muted-foreground border-border",
  },
};

function formatDateTimeShort(val?: string | null) {
  if (!val) return "—";
  return new Date(val).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function DeliveryReportModal({
  campaignId,
  onClose,
  onEditCampaign,
}: DeliveryReportModalProps) {
  if (!campaignId) return null;
  return (
    <DeliveryReportModalInner
      key={campaignId}
      campaignId={campaignId}
      onClose={onClose}
      onEditCampaign={onEditCampaign}
    />
  );
}

function DeliveryReportModalInner({
  campaignId,
  onClose,
  onEditCampaign,
}: {
  campaignId: string;
  onClose: () => void;
  onEditCampaign: (campaign: INotificationCampaign) => void;
}) {
  const [recipientSearch, setRecipientSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [pendingKeys, setPendingKeys] = useState<string[]>([]);

  const { data, isLoading, isFetching, refetch } =
    useGetNotificationCampaignDetailsQuery(campaignId);
  const [updateCampaign] = useUpdateNotificationCampaignMutation();

  const isBulkResending =
    pendingKeys.includes("ALL") || pendingKeys.includes("FAILED_ONLY");

  const campaign = data?.data;

  const filteredRecipients = useMemo(() => {
    const list = campaign?.recipients || [];
    const q = recipientSearch.trim().toLowerCase();
    return list.filter((r) => {
      if (
        statusFilter === "SHOWN" &&
        r.pushStatus !== "SHOWN" &&
        r.pushStatus !== "CLICKED"
      ) {
        return false;
      }
      if (
        statusFilter === "FAILED_OR_NO_DEVICE" &&
        !["FAILED", "NO_DEVICE"].includes(r.pushStatus) &&
        r.emailStatus !== "FAILED"
      ) {
        return false;
      }
      if (statusFilter === "EMAIL_SENT" && r.emailStatus !== "SENT") {
        return false;
      }
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.role.toLowerCase().includes(q)
      );
    });
  }, [campaign?.recipients, recipientSearch, statusFilter]);

  const handleResend = async (
    resendMode: "ALL" | "FAILED_ONLY" | "SINGLE_USER",
    targetUserId?: string,
  ) => {
    if (!campaign) return;
    const actionKey =
      resendMode === "SINGLE_USER" && targetUserId ? targetUserId : resendMode;
    setPendingKeys((prev) =>
      prev.includes(actionKey) ? prev : [...prev, actionKey],
    );
    try {
      await updateCampaign({
        id: campaign.id,
        resendMode,
        targetUserId,
      }).unwrap();
      toast.success(
        resendMode === "SINGLE_USER"
          ? "Notification resent to member"
          : resendMode === "FAILED_ONLY"
            ? "Resent to failed / unshown members"
            : "Resent to all target recipients",
      );
      refetch();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to resend notification"));
    } finally {
      setPendingKeys((prev) => prev.filter((k) => k !== actionKey));
    }
  };

  return (
    <CustomModal
      isOpen={Boolean(campaignId)}
      onClose={onClose}
      title={campaign ? `Delivery Report — ${campaign.title}` : "Delivery Report"}
      subtitle="Per-member Web Push confirmation, email delivery status, and selective resend controls"
      className="max-w-4xl"
    >
      {isLoading ? (
        <div className="py-12 flex justify-center">
          <InlineLoader />
        </div>
      ) : !campaign ? (
        <p className="text-sm text-muted-foreground py-6 text-center">
          Delivery report not available.
        </p>
      ) : (
        <div className="space-y-4">
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-2.5">
            <div className="p-2.5 rounded border border-border bg-background">
              <div className="text-[11px] text-muted-foreground">Targets</div>
              <div className="text-lg font-semibold tabular-nums text-foreground">
                {campaign.stats.totalTargets}
              </div>
            </div>
            <div className="p-2.5 rounded border border-border bg-background">
              <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Shown
              </div>
              <div className="text-lg font-semibold tabular-nums text-foreground">
                {campaign.stats.pushShown}
              </div>
            </div>
            <div className="p-2.5 rounded border border-border bg-background">
              <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                <MousePointerClick className="w-3 h-3 text-primary" /> Clicked
              </div>
              <div className="text-lg font-semibold tabular-nums text-foreground">
                {campaign.stats.pushClicked}
              </div>
            </div>
            <div className="p-2.5 rounded border border-border bg-background">
              <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                <Mail className="w-3 h-3 text-primary" /> Email Sent
              </div>
              <div className="text-lg font-semibold tabular-nums text-foreground">
                {campaign.stats.emailSent}
              </div>
            </div>
            <div className="col-span-2 sm:col-span-2 lg:col-span-1 p-2.5 rounded border border-border bg-background">
              <div className="text-[11px] text-muted-foreground flex items-center gap-1">
                <XCircle className="w-3 h-3 text-rose-600" /> No Device / Fail
              </div>
              <div className="text-lg font-semibold tabular-nums text-foreground">
                {campaign.stats.pushNoDevice + campaign.stats.pushFailed}
              </div>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 pb-3 border-b border-border">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-stretch lg:items-center gap-2">
              <button
                type="button"
                disabled={pendingKeys.length > 0 || campaign.isDeleted}
                onClick={() => handleResend("FAILED_ONLY")}
                className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded border border-border bg-card text-foreground text-xs font-medium hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-amber-600 ${
                    pendingKeys.includes("FAILED_ONLY") ? "animate-spin" : ""
                  }`}
                />
                {pendingKeys.includes("FAILED_ONLY")
                  ? "Resending..."
                  : "Resend Failed / Unshown"}
              </button>
              <button
                type="button"
                disabled={pendingKeys.length > 0 || campaign.isDeleted}
                onClick={() => handleResend("ALL")}
                className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded border border-primary bg-primary text-primary-foreground text-xs font-medium hover:bg-brand-dark disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                {pendingKeys.includes("ALL") ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                {pendingKeys.includes("ALL") ? "Resending..." : "Resend to All"}
              </button>
              {!campaign.isDeleted && (
                <button
                  type="button"
                  onClick={() => {
                    onEditCampaign(campaign);
                    onClose();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded border border-border bg-card text-foreground text-xs font-medium hover:bg-muted transition-colors cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5 text-primary" />
                  Edit &amp; Resend
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => refetch()}
              disabled={isFetching}
              className="inline-flex items-center justify-center gap-1 h-8 px-2.5 rounded border border-border bg-card text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer w-full sm:w-auto"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          </div>

          {/* Search & Custom AppSelect Filter */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <SearchInput
              value={recipientSearch}
              onChange={setRecipientSearch}
              placeholder="Filter member name or email..."
              className="flex-1"
            />
            <div className="w-full sm:w-56">
              <AppSelect
                value={statusFilter}
                onChange={setStatusFilter}
                options={[
                  {
                    value: "ALL",
                    label: `All Recipients (${campaign.recipients?.length || 0})`,
                  },
                  { value: "SHOWN", label: "Push Shown / Opened" },
                  { value: "EMAIL_SENT", label: "Email Sent" },
                  {
                    value: "FAILED_OR_NO_DEVICE",
                    label: "Failed or No Push Device",
                  },
                ]}
              />
            </div>
          </div>

          {/* Mobile & Tablet Cards View (< lg) */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:hidden max-h-[46vh] overflow-y-auto gap-2.5 pr-0.5">
            {filteredRecipients.length === 0 ? (
              <div className="col-span-full py-8 text-center text-xs text-muted-foreground border border-border rounded">
                No recipients match your filter.
              </div>
            ) : (
              filteredRecipients.map((r) => {
                const pushUi =
                  PUSH_STATUS_UI[r.pushStatus] || PUSH_STATUS_UI.SKIPPED;
                const emailUi =
                  EMAIL_STATUS_UI[r.emailStatus] || EMAIL_STATUS_UI.SKIPPED;
                const isRowResending = pendingKeys.includes(r.userId);

                return (
                  <div
                    key={r.userId}
                    className="rounded border border-border bg-card p-3 space-y-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-medium text-foreground flex-wrap">
                          <span className="truncate">{r.name}</span>
                          <StatusPill status={r.role} />
                        </div>
                        <div className="text-[11px] text-muted-foreground break-all">
                          {r.email}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={
                          isBulkResending ||
                          isRowResending ||
                          campaign.isDeleted
                        }
                        onClick={() => handleResend("SINGLE_USER", r.userId)}
                        className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-border bg-background text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${
                            isRowResending ? "animate-spin" : ""
                          }`}
                        />
                        {isRowResending ? "Sending..." : "Resend"}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-border/60">
                      <div className="space-y-1 min-w-0">
                        <div className="text-[10px] text-muted-foreground flex items-center gap-1">
                          <Bell className="w-2.5 h-2.5" /> Push
                        </div>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-[3px] border text-[10px] font-medium ${pushUi.className}`}
                        >
                          {pushUi.label}
                        </span>
                        <div className="text-[10px] text-muted-foreground">
                          {r.devicesTargeted} device
                          {r.devicesTargeted === 1 ? "" : "s"}
                          {r.pushShownAt
                            ? ` • ${formatDateTimeShort(r.pushShownAt)}`
                            : ""}
                        </div>
                        {r.pushStatus === "FAILED" && r.lastError && (
                          <div className="text-[10px] text-rose-600 break-words">
                            {r.lastError}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1 min-w-0">
                        <div className="text-[10px] text-muted-foreground flex items-center gap-1">
                          <Mail className="w-2.5 h-2.5" /> Email
                        </div>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-[3px] border text-[10px] font-medium ${emailUi.className}`}
                        >
                          {emailUi.label}
                        </span>
                        {r.emailSentAt && (
                          <div className="text-[10px] text-muted-foreground">
                            {formatDateTimeShort(r.emailSentAt)}
                          </div>
                        )}
                        {r.emailStatus === "FAILED" && r.lastError && (
                          <div className="text-[10px] text-rose-600 break-words">
                            {r.lastError}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Desktop Table View (>= lg) */}
          <div className="hidden lg:block max-h-[42vh] overflow-y-auto rounded border border-border">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-muted/60 sticky top-0 z-10 border-b border-border text-muted-foreground">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Member</th>
                  <th className="py-2.5 px-3 font-medium">
                    <span className="inline-flex items-center gap-1">
                      <Bell className="w-3 h-3" /> Push Delivery
                    </span>
                  </th>
                  <th className="py-2.5 px-3 font-medium">
                    <span className="inline-flex items-center gap-1">
                      <Mail className="w-3 h-3" /> Email Status
                    </span>
                  </th>
                  <th className="py-2.5 px-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-card">
                {filteredRecipients.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-8 text-center text-muted-foreground"
                    >
                      No recipients match your filter.
                    </td>
                  </tr>
                ) : (
                  filteredRecipients.map((r) => {
                    const pushUi =
                      PUSH_STATUS_UI[r.pushStatus] || PUSH_STATUS_UI.SKIPPED;
                    const emailUi =
                      EMAIL_STATUS_UI[r.emailStatus] || EMAIL_STATUS_UI.SKIPPED;

                    return (
                      <tr key={r.userId} className="hover:bg-muted/30">
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5 font-medium text-foreground">
                            <span>{r.name}</span>
                            <StatusPill status={r.role} />
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {r.email}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 space-y-1">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-[3px] border text-[11px] font-medium ${pushUi.className}`}
                          >
                            {pushUi.label}
                          </span>
                          <div className="text-[10px] text-muted-foreground flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-0.5">
                              <Smartphone className="w-2.5 h-2.5" />
                              {r.devicesTargeted} device
                              {r.devicesTargeted === 1 ? "" : "s"}
                            </span>
                            {r.pushShownAt && (
                              <span>Shown: {formatDateTimeShort(r.pushShownAt)}</span>
                            )}
                            {r.clickedAt && (
                              <span className="text-emerald-700 font-medium">
                                Opened: {formatDateTimeShort(r.clickedAt)}
                              </span>
                            )}
                          </div>
                          {r.pushStatus === "FAILED" && r.lastError && (
                            <div className="text-[10px] text-rose-600 break-words max-w-[230px]">
                              {r.lastError}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 space-y-1">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-[3px] border text-[11px] font-medium ${emailUi.className}`}
                          >
                            {emailUi.label}
                          </span>
                          {r.emailSentAt && (
                            <div className="text-[10px] text-muted-foreground">
                              {formatDateTimeShort(r.emailSentAt)}
                            </div>
                          )}
                          {r.emailStatus === "FAILED" && r.lastError && (
                            <div className="text-[10px] text-rose-600 break-words max-w-[230px]">
                              {r.lastError}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {(() => {
                            const isRowResending = pendingKeys.includes(r.userId);
                            return (
                              <button
                                type="button"
                                disabled={
                                  isBulkResending ||
                                  isRowResending ||
                                  campaign.isDeleted
                                }
                                onClick={() =>
                                  handleResend("SINGLE_USER", r.userId)
                                }
                                className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-border bg-card text-[11px] font-medium text-foreground hover:bg-muted disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <RefreshCw
                                  className={`w-3 h-3 ${
                                    isRowResending ? "animate-spin" : ""
                                  }`}
                                />
                                {isRowResending ? "Sending..." : "Resend"}
                              </button>
                            );
                          })()}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </CustomModal>
  );
}
