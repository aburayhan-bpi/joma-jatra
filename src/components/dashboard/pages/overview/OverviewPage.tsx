"use client";

import CopyButton from "@/components/shared/CopyButton";
import EmptyState from "@/components/shared/EmptyState";
import InlineLoader from "@/components/shared/InlineLoader";
import LedgerStatCard from "@/components/shared/LedgerStatCard";
import PageHeader from "@/components/shared/PageHeader";
import ProofPreviewModal, {
  ProofPreviewData,
} from "@/components/shared/ProofPreviewModal";
import StatusPill from "@/components/shared/StatusPill";
import { useSiteConfig } from "@/hooks/useSiteConfig";
import {
  useGetDashboardSummaryQuery,
  useGetMonthlyMatrixQuery,
} from "@/redux/api/dashboard/dashboardApi";
import { useReviewDepositMutation } from "@/redux/api/deposits/depositsApi";
import { selectCurrentUser } from "@/redux/features/user/authSlice";
import { useAppSelector } from "@/redux/hooks";
import {
  evaluateDepositReviewPermission,
  evaluateReturnReviewPermission,
} from "@/utils/custodyPolicy";
import { formatDate } from "@/utils/formatDate";
import {
  formatMonthLabel,
  formatTaka,
  getApiErrorMessage,
  getPaymentMethodColor,
  getPaymentMethodLabel,
} from "@/utils/formatMoney";
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  BarChart3,
  CalendarCheck2,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  Flame,
  HandCoins,
  HeartHandshake,
  Landmark,
  Lock,
  Mountain,
  Pencil,
  PiggyBank,
  Plus,
  Sheet,
  ShieldCheck,
  Target,
  TrendingUp,
  UserMinus,
  Wallet,
  Zap,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import type { OverviewInfoCardKey } from "./FundCardInfoModal";

const OverviewSavingsChart = dynamic(() => import("./OverviewSavingsChart"), {
  ssr: false,
  loading: () => (
    <div className="flex-1 min-h-[220px] w-full rounded bg-muted/30 animate-pulse" />
  ),
});

const DonatedReserveModal = dynamic(() => import("./DonatedReserveModal"), {
  ssr: false,
});
const FundCardInfoModal = dynamic(() => import("./FundCardInfoModal"), {
  ssr: false,
});
const GroupMissionModal = dynamic(() => import("./GroupMissionModal"), {
  ssr: false,
});
const MonthlyDepositBreakdownModal = dynamic(
  () => import("./MonthlyDepositBreakdownModal"),
  { ssr: false },
);
const PersonalGoalModal = dynamic(() => import("./PersonalGoalModal"), {
  ssr: false,
});
const SavingsSimulatorModal = dynamic(() => import("./SavingsSimulatorModal"), {
  ssr: false,
});

function formatWaitingBadge(
  createdAt: string | undefined,
  nowMs: number,
): { label: string; isOverdue: boolean } | null {
  if (!createdAt) return null;
  const createdMs = new Date(createdAt).getTime();
  if (!Number.isFinite(createdMs)) return null;
  const diffHours = Math.max(0, Math.floor((nowMs - createdMs) / 3600000));
  if (diffHours < 1) return { label: "<1h ago", isOverdue: false };
  if (diffHours < 24) return { label: `${diffHours}h waiting`, isOverdue: false };
  const days = Math.floor(diffHours / 24);
  return { label: `${days}d+ waiting`, isOverdue: true };
}

/**
 * Main Dashboard Overview (/dashboard)
 * Shows personal savings summary, group fund reconciliation with eye-cold stat cards,
 * monthly progress chart, account balances with 1-click copy, and pending approvals.
 */
export default function OverviewPage() {
  const user = useAppSelector(selectCurrentUser);
  const { siteConfig } = useSiteConfig();
  const isAdmin = user?.role === "ADMIN";
  const isManager = isAdmin || user?.role === "CASHIER";
  const hasActiveCashier = Boolean(user?.hasActiveCashier);

  const { data: summaryRes, isLoading } = useGetDashboardSummaryQuery();
  // Include inactive/former members so monthly chart bars match the group Target card and See More modal
  const { data: matrixRes } = useGetMonthlyMatrixQuery({
    year: String(new Date().getFullYear()),
    includeInactive: true,
  });

  const [reviewDeposit, { isLoading: isReviewing }] =
    useReviewDepositMutation();

  const [personalGoalModalOpen, setPersonalGoalModalOpen] = useState(false);
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [groupMissionModalOpen, setGroupMissionModalOpen] = useState(false);
  const [mountNowMs] = useState(() => Date.now());
  const [cashBreakdownOpen, setCashBreakdownOpen] = useState(false);
  const [donatedModalOpen, setDonatedModalOpen] = useState(false);
  const [infoCardKey, setInfoCardKey] = useState<OverviewInfoCardKey | null>(
    null,
  );
  const [proofPreview, setProofPreview] = useState<ProofPreviewData | null>(
    null,
  );

  // Quick 1-click deposit approval directly from the overview queue
  const handleQuickApproveDeposit = async (depositId: string) => {
    try {
      await reviewDeposit({ id: depositId, status: "APPROVED" }).unwrap();
      toast.success("Deposit approved");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not approve deposit"));
    }
  };

  if (isLoading) {
    return <InlineLoader text="Loading ledger overview..." />;
  }

  const summary = summaryRes?.data;
  if (!summary) {
    return (
      <div className="bg-card border border-border rounded-md p-6 text-sm text-muted-foreground">
        Unable to load dashboard summary. Please refresh the page.
      </div>
    );
  }

  const { fundSummary, currentMonth, groupMission, accountBalances, counts, mySavings } =
    summary;

  // Prepare recent 6 months chart data & non-repetitive ledger pulse insights
  const currentMonthKey = currentMonth.month;
  const relevantMonths = (matrixRes?.data?.months || []).filter(
    (m) =>
      m.month <= currentMonthKey || m.collectedAmount > 0 || m.targetAmount > 0,
  );
  const chartData = relevantMonths.slice(-6).map((m) => ({
    month: formatMonthLabel(m.month).replace(/\s\d{4}$/, ""),
    fullMonth: formatMonthLabel(m.month),
    collected: m.collectedAmount,
    target: m.targetAmount,
    depositCount: m.depositCount,
    progressPercent: m.progressPercent,
  }));

  const positiveChannels = (summary.methodBalances || [])
    .filter((m) => m.balance > 0)
    .sort((a, b) => b.balance - a.balance);
  const totalChannelCash = positiveChannels.reduce(
    (sum, m) => sum + m.balance,
    0,
  );

  const activeMatrixRows = (matrixRes?.data?.rows || []).filter(
    (r) => r.status === "ACTIVE" && !r.isDeleted,
  );
  const totalActiveSavors =
    activeMatrixRows.length > 0
      ? activeMatrixRows.length
      : counts.activeMembersCount;
  const paidThisMonthCount = activeMatrixRows.filter(
    (r) => (r.monthlyBreakdown?.[currentMonthKey]?.amount || 0) > 0,
  ).length;
  const unpaidThisMonthCount = Math.max(
    0,
    totalActiveSavors - paidThisMonthCount,
  );
  const participationPercent =
    totalActiveSavors > 0
      ? Math.round((paidThisMonthCount / totalActiveSavors) * 100)
      : 0;

  const currentMonthShort = formatMonthLabel(currentMonth.month).replace(
    /\s\d{4}$/,
    "",
  );
  const activeMemberPoolSum =
    fundSummary.activeMemberBalancesSum ??
    Math.max(0, fundSummary.activeNetFund - fundSummary.totalDonatedWaivers);
  const avgMemberNetBalance =
    totalActiveSavors > 0
      ? Math.round(activeMemberPoolSum / totalActiveSavors)
      : 0;
  const topContributor =
    activeMatrixRows.length > 0
      ? [...activeMatrixRows].sort(
          (a, b) =>
            b.netBalance - a.netBalance || b.totalDeposited - a.totalDeposited,
        )[0]
      : null;
  const topContributorShortName = (() => {
    const parts = (topContributor?.name || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "";
    const firstLower = parts[0].toLowerCase().replace(/\.$/, "");
    if (
      parts.length > 1 &&
      ["md", "mohammad", "muhammad", "abu", "sk"].includes(firstLower)
    ) {
      return `${parts[0]} ${parts[1]}`;
    }
    return parts[0];
  })();
  const totalPendingRequests =
    counts.pendingDepositsCount + counts.pendingReturnsCount;
  const latestDeposit = summary.latestDeposit ?? null;
  const latestDepositDateLabel = latestDeposit
    ? new Date(latestDeposit.depositDate).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        timeZone: "Asia/Dhaka",
      })
    : null;

  const pendingDeposits = summary.pendingQueue?.deposits || [];
  const pendingReturns = summary.pendingQueue?.returns || [];
  const hasPendingQueue =
    isManager && (pendingDeposits.length > 0 || pendingReturns.length > 0);
  const personalGoalAchieved =
    mySavings.personalGoalAchieved ??
    Math.max(0, Math.min(mySavings.currentMonthDeposited, mySavings.netBalance));

  return (
    <div className="space-y-5">
      {/* Page Title & Primary Quick Actions */}
      <PageHeader
        title="Overview"
        subtitle={`Group savings ledger for ${formatMonthLabel(currentMonth.month)} • ${counts.activeMembersCount} active members`}
        actions={
          <>
            <Link
              href="/dashboard/monthly-sheet"
              className="inline-flex items-center justify-center gap-1.5 h-9 min-h-9 px-3.5 rounded border border-[#b4cabe] bg-card text-foreground text-xs font-medium leading-none shadow-[0_1px_2px_rgba(7,42,31,0.05)] hover:bg-muted hover:border-[#8faea0] transition-colors cursor-pointer"
            >
              <Sheet className="w-3.5 h-3.5 text-muted-foreground" />
              Monthly Sheet
            </Link>
            <Link
              href="/dashboard/deposits?action=new"
              className="inline-flex items-center justify-center gap-1.5 h-9 min-h-9 px-3.5 rounded border border-primary bg-primary text-primary-foreground text-xs font-medium leading-none shadow-[0_1px_2px_rgba(7,42,31,0.08)] hover:bg-brand-dark hover:border-brand-dark transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Deposit
            </Link>
          </>
        }
      />

      {/* Personal Savings Strip */}
      <section className="bg-card border border-border rounded-md p-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-border">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-foreground">
              My Savings Summary
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Your personal verified contribution balance
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:justify-end">
            {(mySavings.streakMonths || 0) > 0 && (
              <span
                title="Consecutive months with at least one approved deposit"
                className="inline-flex items-center gap-1 h-6 px-2.5 rounded-full bg-amber-50 border border-amber-200/90 text-amber-800 text-[11px] font-semibold leading-none whitespace-nowrap"
              >
                <Flame className="w-3 h-3 text-amber-600 shrink-0" />
                {mySavings.streakMonths}-Month Streak
              </span>
            )}
            {mySavings.isEarlyBird && (
              <span
                title={`Deposited before or within the first ${siteConfig.earlyBirdCutoffDay} day${siteConfig.earlyBirdCutoffDay === 1 ? "" : "s"} of this month`}
                className="inline-flex items-center gap-1 h-6 px-2.5 rounded-full bg-[#e9f4ef] border border-[#b9dacb] text-[#046c4e] text-[11px] font-semibold leading-none whitespace-nowrap"
              >
                <Zap className="w-3 h-3 shrink-0" />
                Early Bird
              </span>
            )}
            {mySavings.personalMonthlyGoal > 0 &&
              mySavings.personalGoalRemaining === 0 && (
                <span className="inline-flex items-center gap-1 h-6 px-2.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold leading-none whitespace-nowrap">
                  <Target className="w-3 h-3 shrink-0" />
                  Goal Met
                </span>
              )}
            {user?.id &&
              ((mySavings.streakMonths || 0) > 0 ||
                mySavings.isEarlyBird ||
                (mySavings.personalMonthlyGoal > 0 &&
                  mySavings.personalGoalRemaining === 0)) && (
                <span
                  aria-hidden="true"
                  className="hidden sm:block h-4 w-px bg-border mx-0.5"
                />
              )}
            <button
              type="button"
              onClick={() => setSimulatorOpen(true)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border bg-card text-[11px] font-medium text-foreground hover:text-primary hover:bg-muted transition-colors cursor-pointer whitespace-nowrap"
              title="Explore private what-if monthly savings projections"
            >
              <TrendingUp className="w-3 h-3 text-primary" />
              Future Simulator
            </button>

            {user?.id && (
              <Link
                href={`/dashboard/members/${user.id}`}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:text-brand-dark cursor-pointer whitespace-nowrap"
              >
                View My Audit Trail
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-3.5">
          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded border bg-[#e9f4ef] text-[#046c4e] border-[#cce3d8] flex items-center justify-center shrink-0 mt-0.5">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">My Net Balance</p>
              <p className="text-lg font-semibold text-primary font-money mt-0.5">
                {formatTaka(mySavings.netBalance)}
              </p>
              {(mySavings.totalCharges || 0) > 0 && (
                <p className="text-[11px] text-gold-dark font-money mt-0.5">
                  After {formatTaka(mySavings.totalCharges)} charges
                </p>
              )}
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded border bg-[#edf3f8] text-[#285a84] border-[#d2e0ed] flex items-center justify-center shrink-0 mt-0.5">
              <PiggyBank className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Total Deposited</p>
              <p className="text-lg font-semibold text-foreground font-money mt-0.5">
                {formatTaka(mySavings.totalDeposited)}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded border bg-[#eef1f8] text-[#3b5284] border-[#d4dced] flex items-center justify-center shrink-0 mt-0.5">
              <HandCoins className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Total Returned</p>
              <p className="text-lg font-semibold text-foreground font-money mt-0.5">
                {formatTaka(mySavings.totalReturned)}
              </p>
              {mySavings.totalDonatedWaived > 0 && (
                <p className="text-[11px] text-[#1c6b72] font-money mt-0.5">
                  Includes {formatTaka(mySavings.totalDonatedWaived)} donated
                </p>
              )}
            </div>
          </div>

          <div className="flex items-start gap-3">
            <div className="w-8 h-8 rounded border bg-[#e9f4f5] text-[#1c6b72] border-[#cae1e3] flex items-center justify-center shrink-0 mt-0.5">
              <CalendarCheck2 className="w-4 h-4" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">
                {formatMonthLabel(currentMonth.month)} Deposited
              </p>
              <p className="text-lg font-semibold text-foreground font-money mt-0.5">
                {formatTaka(mySavings.currentMonthDeposited)}
              </p>
              {mySavings.pendingDepositsCount > 0 && (
                <p className="text-[11px] text-gold-dark mt-0.5">
                  {mySavings.pendingDepositsCount} pending approval
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Private Personal Monthly Goal Tracker (Self-Only Motivation Strip) */}
        <div className="mt-4 pt-3.5 border-t border-border">
          {mySavings.personalMonthlyGoal > 0 ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-muted-foreground" />
                  <span className="font-medium text-foreground">
                    My {formatMonthLabel(currentMonth.month)} Personal Goal
                  </span>
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                    Private
                  </span>
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="font-money text-foreground">
                    <strong>{formatTaka(personalGoalAchieved)}</strong>{" "}
                    <span className="text-muted-foreground">
                      / {formatTaka(mySavings.personalMonthlyGoal)}
                    </span>
                  </span>
                  {mySavings.personalGoalProgressPercent >= 100 ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-success bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                      <CheckCircle2 className="w-3 h-3" />
                      Goal Reached ({mySavings.personalGoalProgressPercent}%)
                    </span>
                  ) : (
                    <span className="text-[11px] font-semibold text-primary font-money">
                      {mySavings.personalGoalProgressPercent}%
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setPersonalGoalModalOpen(true)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-primary transition-colors cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    Edit
                  </button>
                </div>
              </div>

              <div className="w-full h-2 bg-muted rounded-xs overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    mySavings.personalGoalProgressPercent >= 100
                      ? "bg-success"
                      : "bg-primary"
                  }`}
                  style={{
                    width: `${Math.min(mySavings.personalGoalProgressPercent, 100)}%`,
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span>
                  {mySavings.personalGoalRemaining > 0 ? (
                    <>
                      <strong className="text-foreground font-money">
                        {formatTaka(mySavings.personalGoalRemaining)}
                      </strong>{" "}
                      more to reach your personal goal this month
                    </>
                  ) : (
                    "Great job! You hit your personal savings goal for this month."
                  )}
                  {mySavings.currentMonthDeposited > personalGoalAchieved && (
                    <span className="text-muted-foreground ml-1.5">
                      • Capped by your {formatTaka(mySavings.netBalance)} net balance
                    </span>
                  )}
                  {mySavings.pendingDepositsCount > 0 && (
                    <span className="text-gold-dark ml-1.5">
                      • {mySavings.pendingDepositsCount} deposit pending approval
                    </span>
                  )}
                </span>
                <span>Visible only to you</span>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Lock className="w-3.5 h-3.5 text-muted-foreground/80 shrink-0" />
                <span>
                  Want to stay motivated? Set a{" "}
                  <strong className="text-foreground">
                    private personal monthly goal
                  </strong>{" "}
                  (visible only to you).
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPersonalGoalModalOpen(true)}
                className="inline-flex items-center gap-1 font-medium text-primary hover:text-brand-dark cursor-pointer"
              >
                <Target className="w-3.5 h-3.5" />
                Set Personal Goal
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Shared Group Dream Mission Banner (visible when configured, or configurable by Managers) */}
      {(groupMission || isManager) && (
        <section
          className={
            groupMission
              ? "bg-gradient-to-r from-[#eff8f3] via-[#f9fcfa] to-card border border-[#b9dacb] rounded-md p-4 shadow-[0_1px_3px_rgba(4,108,78,0.06)]"
              : "bg-[#f8fbf9] border border-dashed border-[#b4cabe] rounded-md px-4 py-3"
          }
        >
          {groupMission ? (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-md bg-primary text-primary-foreground flex items-center justify-center shrink-0 shadow-xs">
                    <Mountain className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        {groupMission.title}
                      </span>
                      <span className="inline-flex items-center h-5 px-2 rounded-full bg-[#e1f1e9] text-[#046c4e] border border-[#b9dacb] text-[10px] font-semibold leading-none">
                        Group Mission
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      গ্রুপের মোট Active Net Fund অনুযায়ী যৌথ লক্ষ্যের অগ্রগতি
                      {groupMission.deadline
                        ? ` • লক্ষ্য তারিখ: ${formatDate(groupMission.deadline)}`
                        : ""}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
                  <span className="font-money text-sm text-foreground">
                    <strong>{formatTaka(groupMission.currentSaved)}</strong>{" "}
                    <span className="text-xs text-muted-foreground">
                      / {formatTaka(groupMission.targetAmount)}
                    </span>
                  </span>
                  <span className="inline-flex items-center h-6 px-2.5 rounded-full bg-primary/10 border border-primary/20 text-[11px] font-semibold text-primary font-money leading-none">
                    {groupMission.progressPercent}%
                  </span>
                  {isManager && (
                    <button
                      type="button"
                      onClick={() => setGroupMissionModalOpen(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-primary transition-colors cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      Edit
                    </button>
                  )}
                </div>
              </div>

              <div className="w-full h-2.5 bg-[#dcebe3] rounded-full overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-all"
                  style={{
                    width: `${Math.min(groupMission.progressPercent, 100)}%`,
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span>
                  {groupMission.remainingAmount > 0 ? (
                    <>
                      যৌথ লক্ষ্য পূরণ হতে আর{" "}
                      <strong className="text-foreground font-money">
                        {formatTaka(groupMission.remainingAmount)}
                      </strong>{" "}
                      বাকি আছে
                    </>
                  ) : (
                    <span className="text-emerald-800 font-semibold">
                      অভিনন্দন! গ্রুপের যৌথ লক্ষ্য পূরণ হয়ে গেছে।
                    </span>
                  )}
                </span>
                <span className="text-[10px] font-medium text-[#046c4e]">
                  সবার যৌথ অগ্রগতি
                </span>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2.5 text-muted-foreground">
                <div className="w-7 h-7 rounded bg-[#e9f4ef] border border-[#cce3d8] text-[#046c4e] flex items-center justify-center shrink-0">
                  <Mountain className="w-3.5 h-3.5" />
                </div>
                <span>
                  সব বন্ধুকে উৎসাহ দিতে একটি{" "}
                  <strong className="text-foreground">Shared Group Mission</strong>{" "}
                  সেট করুন (যেমন সাজেক ট্যুর ফান্ড বা যৌথ লক্ষ্য)।
                </span>
              </div>
              <button
                type="button"
                onClick={() => setGroupMissionModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-[#b9dacb] bg-card font-medium text-primary hover:bg-[#e9f4ef] transition-colors cursor-pointer"
              >
                <Mountain className="w-3.5 h-3.5" />
                Set Group Mission
              </button>
            </div>
          )}
        </section>
      )}

      {/* Group Fund Reconciliation Cards (Eye-Cold Financial Palette) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <LedgerStatCard
          label="Total Cash in Hand"
          value={formatTaka(fundSummary.totalCashInHand)}
          icon={<Banknote className="w-[18px] h-[18px]" />}
          tone="steel"
          onInfoClick={() => setInfoCardKey("cash")}
          badge={
            fundSummary.reconciliationDifference === 0 ? (
              <span className="inline-flex items-center gap-0.5 text-[11px] text-success font-medium">
                <CheckCircle2 className="w-3 h-3" />
                Balanced
              </span>
            ) : (
              <span
                className="inline-flex items-center gap-0.5 text-[11px] text-error font-medium"
                title="Total cash in hand differs from the sum of payment accounts"
              >
                <AlertTriangle className="w-3 h-3" />
                Diff {formatTaka(fundSummary.reconciliationDifference)}
              </span>
            )
          }
          subtext={
            <div className="flex items-center justify-between gap-2">
              <span>
                Sum of {accountBalances.length} payment account
                {accountBalances.length === 1 ? "" : "s"}
              </span>
              <button
                type="button"
                onClick={() => setCashBreakdownOpen(true)}
                className="inline-flex items-center gap-0.5 text-primary hover:text-brand-dark font-medium whitespace-nowrap cursor-pointer"
              >
                See more
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          }
        />

        <LedgerStatCard
          label="Active Net Fund"
          value={formatTaka(fundSummary.activeNetFund)}
          valueClassName="text-primary"
          icon={<ShieldCheck className="w-[18px] h-[18px]" />}
          tone="emerald"
          onInfoClick={() => setInfoCardKey("activeFund")}
          subtext={
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
              <span className="font-money">
                Charges: {formatTaka(fundSummary.totalCharges)}
              </span>
              <Link
                href="/dashboard/returns?returnType=DONATED_WAIVER"
                className="font-money text-primary hover:text-brand-dark hover:underline cursor-pointer"
                title="Retained group reserve from donated/waived member balances"
              >
                Donated: {formatTaka(fundSummary.totalDonatedWaivers)}
              </Link>
            </div>
          }
        />

        <LedgerStatCard
          label="Unsettled Former Payable"
          value={formatTaka(fundSummary.unsettledFormerMemberPayable)}
          valueClassName={
            fundSummary.unsettledFormerMemberPayable > 0
              ? "text-gold-dark"
              : "text-foreground"
          }
          icon={<UserMinus className="w-[18px] h-[18px]" />}
          tone={
            fundSummary.unsettledFormerMemberPayable > 0 ? "amber" : "slate"
          }
          onInfoClick={() => setInfoCardKey("formerPayable")}
          subtext={
            <div className="flex items-center justify-between gap-2">
              <span>
                {counts.inactiveMembersCount} inactive / former member
                {counts.inactiveMembersCount === 1 ? "" : "s"}
              </span>
              {counts.inactiveMembersCount > 0 && (
                <Link
                  href="/dashboard/members?tab=former"
                  className="inline-flex items-center gap-0.5 text-primary hover:text-brand-dark font-medium whitespace-nowrap cursor-pointer"
                >
                  View
                  <ArrowRight className="w-3 h-3" />
                </Link>
              )}
            </div>
          }
        />

        <LedgerStatCard
          label={`${formatMonthLabel(currentMonth.month)} Target`}
          value={formatTaka(currentMonth.collectedAmount)}
          icon={<Target className="w-[18px] h-[18px]" />}
          tone="teal"
          onInfoClick={() => setInfoCardKey("monthTarget")}
          badge={
            <span className="text-[11px] font-semibold text-primary font-money">
              {currentMonth.progressPercent}%
            </span>
          }
          footer={
            <div className="w-full h-1.5 bg-muted rounded-xs overflow-hidden">
              <div
                className="h-full bg-primary transition-all"
                style={{
                  width: `${Math.min(currentMonth.progressPercent, 100)}%`,
                }}
              />
            </div>
          }
          subtext={
            <span className="font-money">
              Target:{" "}
              {currentMonth.targetAmount > 0
                ? formatTaka(currentMonth.targetAmount)
                : "Not set yet"}
            </span>
          }
        />
      </section>

      {/* Active Savings Breakdown & Donated Reserve Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <LedgerStatCard
          label="Active Members' Savings"
          value={formatTaka(
            fundSummary.activeMemberBalancesSum ??
              Math.max(
                0,
                fundSummary.activeNetFund - fundSummary.totalDonatedWaivers,
              ),
          )}
          icon={<PiggyBank className="w-[18px] h-[18px]" />}
          tone="emerald"
          onInfoClick={() => setInfoCardKey("activeMembersSavings")}
          subtext={
            <div className="flex items-center justify-between gap-2">
              <span>
                Combined net balance of {counts.activeMembersCount} active
                member{counts.activeMembersCount === 1 ? "" : "s"}
              </span>
              <Link
                href="/dashboard/members"
                className="inline-flex items-center gap-0.5 text-primary hover:text-brand-dark font-medium whitespace-nowrap cursor-pointer"
              >
                Members
                <ArrowRight className="w-3 h-3" />
              </Link>
            </div>
          }
        />

        <LedgerStatCard
          label="Donated / Waived Reserve"
          value={formatTaka(fundSummary.totalDonatedWaivers)}
          valueClassName="text-[#1c6b72]"
          icon={<HeartHandshake className="w-[18px] h-[18px]" />}
          tone="teal"
          onInfoClick={() => setInfoCardKey("donatedReserve")}
          subtext={
            <div className="flex items-center justify-between gap-2">
              <span>Protected group reserve • Untouched by charges</span>
              <button
                type="button"
                onClick={() => setDonatedModalOpen(true)}
                className="inline-flex items-center gap-0.5 text-primary hover:text-brand-dark font-medium whitespace-nowrap cursor-pointer"
              >
                Audit Trail
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          }
        />
      </section>

      {/* Chart + Payment Accounts Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Monthly Collection vs Target Bar Chart */}
        <div className="lg:col-span-7 bg-card border border-border rounded-md p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Monthly Collection vs Target
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Approved group deposits over recent months
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#d7e5dd] inline-block" />
                Target
              </span>
              <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                <span className="w-2.5 h-2.5 rounded-xs bg-primary inline-block" />
                Collected
              </span>
              <Link
                href="/dashboard/monthly-sheet"
                className="font-medium text-primary hover:text-brand-dark cursor-pointer ml-1"
              >
                Full Sheet
              </Link>
            </div>
          </div>

          {chartData.length > 0 ? (
            <OverviewSavingsChart data={chartData} />
          ) : (
            <EmptyState
              variant="embedded"
              icon={<BarChart3 className="w-5 h-5" />}
              title="No monthly collection data yet"
              description="Approved group deposits and targets over recent months will appear here."
              className="flex-1 min-h-[220px]"
            />
          )}

          {/* Fresh Fund Channel Mix & Member Participation Insights */}
          <div className="mt-4 pt-3.5 border-t border-border space-y-3">
            <div className="rounded-md border border-border/80 bg-muted/25 px-3.5 py-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-foreground">
                  Fund Liquidity by Channel
                </span>
                <span className="text-[11px] text-muted-foreground">
                  {positiveChannels.length}{" "}
                  {positiveChannels.length === 1
                    ? "active channel"
                    : "active channels"}
                </span>
              </div>

              {totalChannelCash > 0 ? (
                <>
                  <div className="flex w-full h-2 rounded-full overflow-hidden bg-background border border-border/60 gap-0.5">
                    {positiveChannels.map((ch) => {
                      const pct = (ch.balance / totalChannelCash) * 100;
                      const color = getPaymentMethodColor(ch.method);
                      return (
                        <div
                          key={ch.method}
                          className="h-full first:rounded-l-full last:rounded-r-full transition-all"
                          style={{ width: `${pct}%`, backgroundColor: color }}
                          title={`${getPaymentMethodLabel(ch.method)}: ${formatTaka(ch.balance)} (${Math.round(pct)}%)`}
                        />
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px]">
                    {positiveChannels.map((ch) => {
                      const pct = Math.round(
                        (ch.balance / totalChannelCash) * 100,
                      );
                      const color = getPaymentMethodColor(ch.method);
                      return (
                        <span
                          key={ch.method}
                          className="inline-flex items-center gap-1.5 text-muted-foreground"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: color }}
                          />
                          <span className="font-medium text-foreground">
                            {getPaymentMethodLabel(ch.method)}
                          </span>
                          <span className="font-money">
                            {formatTaka(ch.balance)} ({pct}%)
                          </span>
                        </span>
                      );
                    })}
                  </div>
                </>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  Channel distribution will appear once funds are held in
                  accounts.
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="rounded border border-border/80 bg-background px-3 py-2">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground block">
                  {currentMonthShort} Participation
                </span>
                <p className="text-sm font-bold font-money text-foreground mt-0.5">
                  {paidThisMonthCount} / {totalActiveSavors}{" "}
                  <span className="text-xs font-medium text-muted-foreground">
                    Members
                  </span>
                </p>
                <span
                  className={`text-[11px] font-medium ${
                    unpaidThisMonthCount === 0
                      ? "text-success"
                      : "text-muted-foreground"
                  }`}
                >
                  {participationPercent}% paid &middot;{" "}
                  {unpaidThisMonthCount === 0
                    ? "All settled"
                    : `${unpaidThisMonthCount} pending`}
                </span>
              </div>

              <div className="rounded border border-border/80 bg-background px-3 py-2 min-w-0">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground block">
                  Member Benchmark
                </span>
                <p className="text-sm font-bold font-money text-foreground mt-0.5">
                  {formatTaka(avgMemberNetBalance)}{" "}
                  <span className="text-xs font-medium text-muted-foreground">
                    / member
                  </span>
                </p>
                <span
                  className="text-[11px] text-muted-foreground block truncate"
                  title={
                    topContributor
                      ? `Top contributor: ${topContributor.name} (${formatTaka(topContributor.netBalance)})`
                      : undefined
                  }
                >
                  {topContributor && topContributor.netBalance > 0 ? (
                    <>
                      Top:{" "}
                      <strong className="font-medium text-foreground">
                        {topContributorShortName}
                      </strong>{" "}
                      <span className="font-money text-primary">
                        ({formatTaka(topContributor.netBalance)})
                      </span>
                    </>
                  ) : (
                    "Avg net savings per member"
                  )}
                </span>
              </div>

              <div className="rounded border border-border/80 bg-background px-3 py-2 min-w-0">
                <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground block">
                  Activity &amp; Queue
                </span>
                <p
                  className={`text-sm font-bold font-money mt-0.5 ${
                    totalPendingRequests > 0 ? "text-gold-dark" : "text-success"
                  }`}
                >
                  {totalPendingRequests > 0
                    ? `${totalPendingRequests} Pending`
                    : "All Clear"}
                </p>
                <span className="text-[11px] text-muted-foreground block truncate">
                  {latestDeposit && latestDepositDateLabel ? (
                    <>
                      Last:{" "}
                      <strong className="font-money text-foreground">
                        {formatTaka(latestDeposit.amount)}
                      </strong>{" "}
                      &middot; {latestDepositDateLabel}
                    </>
                  ) : (
                    "No approved deposits yet"
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Account-wise Live Balances (with 1-Click Copy) */}
        <div className="lg:col-span-5 bg-card border border-border rounded-md p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Payment Accounts
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Where the group funds are currently held
              </p>
            </div>
            <Link
              href="/dashboard/accounts"
              className="text-xs font-medium text-primary hover:text-brand-dark cursor-pointer"
            >
              Manage
            </Link>
          </div>

          {accountBalances.length === 0 ? (
            <EmptyState
              variant="embedded"
              tone="search"
              icon={<Landmark className="w-5 h-5" />}
              title="No payment accounts added yet"
              description="Group Bank, bKash, Nagad, or Cash accounts will appear here once configured."
              className="flex-1"
            />
          ) : (
            <div className="divide-y divide-border flex-1 max-h-[420px] overflow-y-auto custom-scrollbar pr-1">
              {accountBalances.map((acc) => (
                <div
                  key={acc.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p
                        className="text-sm font-medium text-foreground truncate"
                        title={acc.accountName}
                      >
                        {acc.accountName}
                      </p>
                      <span className="inline-flex items-center gap-1 text-[10px] font-medium px-1.5 py-0.5 rounded-[3px] bg-muted text-muted-foreground">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: getPaymentMethodColor(acc.method),
                          }}
                        />
                        {getPaymentMethodLabel(acc.method)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 mt-0.5">
                      <span className="text-xs font-mono text-muted-foreground">
                        {acc.accountNumber}
                      </span>
                      <CopyButton
                        value={acc.accountNumber}
                        label="Account number"
                        size="xs"
                        className="p-0.5 hover:bg-transparent"
                      />
                    </div>
                  </div>
                  <p className="text-sm font-semibold text-foreground font-money shrink-0">
                    {formatTaka(acc.balance)}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Pending Approval Queue (Admin & Cashier Only) */}
      {hasPendingQueue && (
        <section className="bg-card border border-border rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                Pending Approvals
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {counts.pendingDepositsCount} deposit(s) and{" "}
                {counts.pendingReturnsCount} return(s) waiting for review
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <Link
                href="/dashboard/deposits?status=PENDING"
                className="font-medium text-primary hover:text-brand-dark cursor-pointer"
              >
                All Deposits
              </Link>
              <Link
                href="/dashboard/returns?status=PENDING"
                className="font-medium text-primary hover:text-brand-dark cursor-pointer"
              >
                All Returns
              </Link>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground border-b border-border">
                <tr>
                  <th className="px-4 py-2.5">Type</th>
                  <th className="px-4 py-2.5">Member</th>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Method / Ref</th>
                  <th className="px-4 py-2.5 text-right">Amount</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {pendingDeposits.map((dep) => {
                  const depMemberId = dep.memberId?._id || dep.memberId?.id;
                  const reviewCheck = user
                    ? evaluateDepositReviewPermission({
                        actorRole: user.role,
                        actorId: user.id,
                        targetMemberId: depMemberId || "",
                        hasActiveCashier,
                      })
                    : { allowed: false };
                  const waitingLabel =
                    user?.role === "CASHIER"
                      ? "Awaiting Admin"
                      : "Awaiting Cashier";
                  const waitAge = formatWaitingBadge(dep.createdAt, mountNowMs);

                  return (
                    <tr key={dep.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusPill status="APPROVED" label="Deposit" />
                          {waitAge && (
                            <span
                              className={`inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded border ${
                                waitAge.isOverdue
                                  ? "bg-amber-50 border-amber-200 text-amber-800"
                                  : "bg-muted/60 border-border text-muted-foreground"
                              }`}
                            >
                              <Clock className="w-2.5 h-2.5" />
                              {waitAge.label}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">
                        {dep.memberId?.name || "Member"}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {formatDate(dep.depositDate)}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {getPaymentMethodLabel(dep.paymentMethod)}
                        {dep.trxId ? ` • ${dep.trxId}` : ""}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold font-money text-foreground">
                        {formatTaka(dep.amount)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {dep.proofImage && (
                            <button
                              type="button"
                              onClick={() =>
                                setProofPreview({
                                  title: `${dep.memberId?.name || "Member"} — Deposit Proof`,
                                  imageUrl: dep.proofImage!,
                                  amount: dep.amount,
                                  method: dep.paymentMethod,
                                  trxId: dep.trxId,
                                  date: dep.depositDate,
                                  note: dep.note,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border text-xs text-foreground hover:bg-muted cursor-pointer"
                            >
                              <Eye className="w-3 h-3" />
                              Proof
                            </button>
                          )}

                          {!reviewCheck.allowed ? (
                            <span className="text-[11px] text-gold-dark font-medium px-2">
                              {waitingLabel}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={isReviewing}
                              onClick={() => handleQuickApproveDeposit(dep.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-primary text-primary-foreground text-xs font-medium hover:bg-brand-dark cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3 h-3" />
                              Approve
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}

                {pendingReturns.map((ret) => {
                  const retMemberId = ret.memberId?._id || ret.memberId?.id;
                  const reviewCheck = user
                    ? evaluateReturnReviewPermission({
                        actorRole: user.role,
                        actorId: user.id,
                        targetMemberId: retMemberId || "",
                        targetMemberRole: ret.memberId?.role,
                        returnType: ret.returnType,
                        hasActiveCashier,
                      })
                    : { allowed: false };
                  const waitingLabel =
                    user?.role === "CASHIER"
                      ? "Awaiting Admin"
                      : "Awaiting Cashier";
                  const waitAge = formatWaitingBadge(ret.createdAt, mountNowMs);

                  return (
                    <tr key={ret.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusPill status="PENDING" label="Return" />
                          {waitAge && (
                            <span
                              className={`inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded border ${
                                waitAge.isOverdue
                                  ? "bg-amber-50 border-amber-200 text-amber-800"
                                  : "bg-muted/60 border-border text-muted-foreground"
                              }`}
                            >
                              <Clock className="w-2.5 h-2.5" />
                              {waitAge.label}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-medium text-foreground">
                        {ret.memberId?.name || "Member"}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {formatDate(ret.returnDate)}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {ret.recipientAccount || ret.reason || "Return request"}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold font-money text-gold-dark">
                        {formatTaka(ret.amount)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {!reviewCheck.allowed && (
                            <span className="text-[11px] text-gold-dark font-medium">
                              {waitingLabel}
                            </span>
                          )}
                          <Link
                            href="/dashboard/returns?status=PENDING"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
                          >
                            {reviewCheck.allowed ? "Review" : "View"}
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Proof Image Preview Modal */}
      <ProofPreviewModal
        proof={proofPreview}
        onClose={() => setProofPreview(null)}
      />

      {/* Fund KPI Card Bangla Explanation Modal */}
      <FundCardInfoModal
        cardKey={infoCardKey}
        onClose={() => setInfoCardKey(null)}
        fundSummary={fundSummary}
        currentMonth={currentMonth}
        inactiveMembersCount={counts.inactiveMembersCount}
        accountBalancesCount={accountBalances.length}
      />

      {/* Month-wise Total Deposits Breakdown Modal */}
      <MonthlyDepositBreakdownModal
        isOpen={cashBreakdownOpen}
        onClose={() => setCashBreakdownOpen(false)}
        fundSummary={fundSummary}
      />

      {/* Donated / Waived Reserve Audit Trail Modal */}
      <DonatedReserveModal
        isOpen={donatedModalOpen}
        onClose={() => setDonatedModalOpen(false)}
        totalDonatedWaivers={fundSummary.totalDonatedWaivers}
      />

      {/* Private Personal Monthly Goal Modal */}
      <PersonalGoalModal
        isOpen={personalGoalModalOpen}
        onClose={() => setPersonalGoalModalOpen(false)}
        currentGoal={mySavings.personalMonthlyGoal || 0}
        currentMonthLabel={formatMonthLabel(currentMonth.month)}
      />

      {/* Private What-If Future Savings Simulator Modal */}
      <SavingsSimulatorModal
        isOpen={simulatorOpen}
        onClose={() => setSimulatorOpen(false)}
        currentBalance={mySavings.netBalance || 0}
        currentPersonalGoal={mySavings.personalMonthlyGoal || 0}
        defaultMonthlyTarget={currentMonth.targetAmount || 0}
      />

      {/* Shared Group Mission Modal (Admin & Cashier) */}
      {isManager && (
        <GroupMissionModal
          isOpen={groupMissionModalOpen}
          onClose={() => setGroupMissionModalOpen(false)}
          currentMission={groupMission}
        />
      )}
    </div>
  );
}
