"use client";

import CustomModal from "@/components/shared/CustomModal";
import { computeSavingsProjection } from "@/lib/savingsSimulator";
import { useUpdateProfileMutation } from "@/redux/api/getMe/getMeApi";
import { setUser } from "@/redux/features/user/authSlice";
import { useAppDispatch } from "@/redux/hooks";
import { formatTaka, getApiErrorMessage } from "@/utils/formatMoney";
import {
  CheckCircle2,
  Lock,
  Minus,
  Plus,
  Sparkles,
  Target,
  TrendingUp,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { toast } from "sonner";

interface SavingsSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentBalance: number;
  currentPersonalGoal: number;
  defaultMonthlyTarget: number;
}

const MONTHLY_PRESETS = [500, 1000, 2000, 5000];
const HORIZON_OPTIONS = [
  { months: 6, label: "৬ মাস" },
  { months: 12, label: "১ বছর" },
  { months: 24, label: "২ বছর" },
  { months: 36, label: "৩ বছর" },
  { months: 60, label: "৫ বছর" },
];
const DREAM_PRESETS = [
  { label: "ট্যুর", amount: 15000 },
  { label: "ল্যাপটপ/ফোন", amount: 50000 },
  { label: "বড় ফান্ড", amount: 100000 },
];

function formatCompactAxisTaka(value: number): string {
  if (value >= 100000) {
    return `৳${(value / 100000).toFixed(1).replace(/\.0$/, "")}L`;
  }
  if (value >= 1000) {
    return `৳${(value / 1000).toFixed(0)}k`;
  }
  return `৳${value}`;
}

function SimulatorContent({
  onClose,
  currentBalance,
  currentPersonalGoal,
  defaultMonthlyTarget,
}: Omit<SavingsSimulatorModalProps, "isOpen">) {
  const dispatch = useAppDispatch();
  const [updateProfile, { isLoading: isSavingGoal }] =
    useUpdateProfileMutation();

  const initialMonthly =
    currentPersonalGoal > 0
      ? currentPersonalGoal
      : defaultMonthlyTarget > 0
        ? defaultMonthlyTarget
        : 2000;

  const [monthlyInput, setMonthlyInput] = useState(String(initialMonthly));
  const [horizonMonths, setHorizonMonths] = useState(12);
  const [boostEnabled, setBoostEnabled] = useState(true);
  const [boostAmount, setBoostAmount] = useState(500);
  const [targetInput, setTargetInput] = useState("");

  const numericMonthly = Math.max(0, Number(monthlyInput) || 0);
  const numericTarget = Math.max(0, Number(targetInput) || 0);
  const activeBoost = boostEnabled ? boostAmount : 0;

  const projection = computeSavingsProjection({
    currentBalance,
    monthlyAmount: numericMonthly,
    horizonMonths,
    boostMonthlyAmount: activeBoost,
    targetAmount: numericTarget > 0 ? numericTarget : null,
  });

  const activeHorizonLabel =
    HORIZON_OPTIONS.find((h) => h.months === horizonMonths)?.label ||
    `${horizonMonths} মাস`;

  const chartSeries = useMemo(
    () =>
      projection.series.map((pt) => ({
        ...pt,
        label: pt.monthOffset === 0 ? "এখন" : pt.label,
      })),
    [projection.series],
  );

  const adjustMonthly = (delta: number) => {
    const next = Math.max(0, Math.round(numericMonthly + delta));
    setMonthlyInput(String(next));
  };

  const handleApplyAsPersonalGoal = async () => {
    if (numericMonthly <= 0) {
      toast.error("মাসিক টার্গেট সেট করতে অন্তত ৳১ বা তার বেশি দিন");
      return;
    }
    try {
      const res = await updateProfile({
        personalMonthlyGoal: numericMonthly,
      }).unwrap();
      if (res.data) {
        dispatch(
          setUser({
            id: res.data.id,
            name: res.data.name,
            email: res.data.email,
            phone: res.data.phone,
            profileImage: res.data.profileImage,
            role: res.data.role,
            status: res.data.status,
            joinedAt: res.data.joinedAt,
            mustChangePassword: res.data.mustChangePassword,
            personalMonthlyGoal: res.data.personalMonthlyGoal,
          }),
        );
      }
      toast.success(
        `মাসিক ব্যক্তিগত টার্গেট ${formatTaka(numericMonthly)} সেট হয়েছে`,
      );
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "টার্গেট সেভ করা যায়নি"));
    }
  };

  return (
    <div className="space-y-4">
      {/* Visual Result & Live Growth Curve Card */}
      <div
        className="rounded-md border border-[#cde3d7] p-4 space-y-3"
        style={{
          background:
            "linear-gradient(135deg, #f3faf6 0%, #ffffff 62%, #fefaf0 100%)",
        }}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[#046c4e]">
              {activeHorizonLabel} পর মোট ব্যালেন্স ({projection.projectedMonthLabel})
            </p>
            <p className="text-2xl sm:text-3xl font-bold font-money text-foreground mt-1 leading-none">
              {formatTaka(projection.projectedBalance)}
            </p>
            <p className="text-[11px] text-muted-foreground font-money mt-1.5">
              বর্তমান {formatTaka(projection.startingBalance)} + নতুন জমা{" "}
              <strong className="text-primary">
                {formatTaka(projection.futureContributions)}
              </strong>
            </p>
          </div>

          {/* Interactive Comparison Toggle */}
          <div className="flex flex-col items-end gap-1.5">
            <button
              type="button"
              onClick={() => setBoostEnabled((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-medium transition-colors cursor-pointer ${
                boostEnabled
                  ? "border-amber-300 bg-amber-50 text-amber-900"
                  : "border-dashed border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              <Sparkles
                className={`w-3 h-3 ${
                  boostEnabled ? "text-amber-600" : "text-muted-foreground"
                }`}
              />
              {boostEnabled
                ? "বেশি জমালে তুলনা: চালু"
                : "বেশি জমালে কত হবে দেখুন"}
            </button>

            {boostEnabled && (
              <div className="inline-flex items-center gap-1 text-[10px] font-money text-amber-800">
                <span>মাসে বাড়তি:</span>
                {[500, 1000].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setBoostAmount(amt)}
                    className={`px-1.5 py-0.5 rounded cursor-pointer ${
                      boostAmount === amt
                        ? "bg-amber-200/80 font-semibold text-amber-950"
                        : "hover:bg-amber-100/70 text-amber-800/80"
                    }`}
                  >
                    +৳{amt}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Clear Visual Chart Legend matching the 2 lines */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-money pt-0.5">
          <span className="inline-flex items-center gap-1.5 text-foreground">
            <span className="w-2.5 h-2.5 rounded-full bg-primary inline-block" />
            সাধারণ হিসাব:{" "}
            <strong className="text-primary">
              {formatTaka(projection.projectedBalance)}
            </strong>
          </span>
          {boostEnabled && (
            <span className="inline-flex items-center gap-1.5 text-amber-900">
              <span className="w-3 border-t-2 border-dashed border-[#d97706] inline-block" />
              মাসে +৳{boostAmount} বেশি দিলে:{" "}
              <strong>{formatTaka(projection.boostedProjectedBalance)}</strong>{" "}
              <span className="text-amber-700">
                (+{formatTaka(projection.boostExtraGain)} লাভ)
              </span>
            </span>
          )}
        </div>

        {/* Live Monthly Wealth Growth Curve */}
        <div className="h-36 w-full pt-1 overflow-hidden relative select-none [&_.recharts-wrapper]:outline-none [&_.recharts-surface]:outline-none [&_svg]:outline-none [&_*]:focus:outline-none">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <AreaChart
              data={chartSeries}
              accessibilityLayer={false}
              margin={{ top: 8, right: 16, left: -10, bottom: 2 }}
            >
              <defs>
                <linearGradient id="jjSimEmeraldFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#046c4e" stopOpacity={0.22} />
                  <stop offset="95%" stopColor="#046c4e" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="#dce8e1"
              />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 10, fill: "#557066" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tickFormatter={formatCompactAxisTaka}
                tick={{ fontSize: 10, fill: "#557066" }}
                axisLine={false}
                tickLine={false}
                width={46}
              />
              <Tooltip
                allowEscapeViewBox={{ x: false, y: false }}
                wrapperStyle={{
                  pointerEvents: "none",
                  outline: "none",
                  zIndex: 20,
                }}
                contentStyle={{
                  backgroundColor: "#ffffff",
                  border: "1px solid #d7e5dd",
                  borderRadius: "6px",
                  fontSize: "11px",
                  padding: "6px 10px",
                  boxShadow: "0 4px 12px rgba(7, 42, 31, 0.08)",
                }}
                formatter={(value, name) => [
                  formatTaka(Number(value) || 0),
                  name === "boostedBalance"
                    ? `মাসে +৳${boostAmount} বেশি দিলে`
                    : "সাধারণ হিসাব",
                ]}
              />
              {projection.targetAmount !== null && (
                <ReferenceLine
                  y={projection.targetAmount}
                  stroke="#0f766e"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                />
              )}
              {boostEnabled && (
                <Area
                  type="monotone"
                  dataKey="boostedBalance"
                  stroke="#d97706"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  fill="none"
                  dot={false}
                  activeDot={{ r: 4, fill: "#d97706" }}
                />
              )}
              <Area
                type="monotone"
                dataKey="balance"
                stroke="#046c4e"
                strokeWidth={2.5}
                fill="url(#jjSimEmeraldFill)"
                dot={{ r: 2.5, fill: "#046c4e", strokeWidth: 0 }}
                activeDot={{ r: 4.5, fill: "#046c4e" }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Controls: Monthly Deposit Amount & Duration */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
        <div className="sm:col-span-6 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-text-description">
              প্রতি মাসে জমা (BDT)
            </span>
            <span className="text-[11px] font-money text-muted-foreground">
              বছরে {formatTaka(numericMonthly * 12)}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => adjustMonthly(-500)}
              disabled={numericMonthly <= 0}
              className="inline-flex items-center justify-center w-9 h-9 rounded border border-border bg-card text-foreground hover:bg-muted disabled:opacity-40 cursor-pointer shrink-0"
              title="৳৫০০ কমান"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <input
              type="number"
              min={0}
              step="any"
              value={monthlyInput}
              onChange={(e) => setMonthlyInput(e.target.value)}
              placeholder="2000"
              className="flex-1 min-w-0 h-9 px-3 rounded border border-input bg-card text-sm font-money font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15 focus:border-primary"
            />
            <button
              type="button"
              onClick={() => adjustMonthly(500)}
              className="inline-flex items-center justify-center w-9 h-9 rounded border border-border bg-card text-foreground hover:bg-muted cursor-pointer shrink-0"
              title="৳৫০০ বাড়ান"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {MONTHLY_PRESETS.map((amt) => {
              const active = numericMonthly === amt;
              return (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setMonthlyInput(String(amt))}
                  className={`flex-1 py-1 rounded border text-[11px] font-money font-medium transition-colors cursor-pointer ${
                    active
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {formatCompactAxisTaka(amt)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="sm:col-span-6 space-y-1.5">
          <span className="block text-xs font-medium text-text-description">
            সময়সীমা বেছে নিন
          </span>
          <div className="grid grid-cols-5 p-1 rounded-md border border-border bg-muted/60 gap-0.5">
            {HORIZON_OPTIONS.map((opt) => {
              const active = horizonMonths === opt.months;
              return (
                <button
                  key={opt.months}
                  type="button"
                  onClick={() => setHorizonMonths(opt.months)}
                  className={`py-1.5 rounded text-[11px] font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-muted-foreground">
            হিসাবের শেষ মাস:{" "}
            <strong className="text-foreground">
              {projection.projectedMonthLabel}
            </strong>
          </p>
        </div>
      </div>

      {/* Total Milestone Calculator */}
      <div className="rounded-md border border-border bg-muted/30 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
            <Target className="w-3.5 h-3.5 text-primary" />
            মোট কত টাকা জমাতে চান?
            <span className="text-[11px] font-normal text-muted-foreground">
              (ঐচ্ছিক)
            </span>
          </span>

          <div className="flex flex-wrap items-center gap-1.5">
            {DREAM_PRESETS.map((preset) => {
              const active = numericTarget === preset.amount;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() =>
                    setTargetInput(active ? "" : String(preset.amount))
                  }
                  className={`px-2 py-0.5 rounded border text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {preset.label} ({formatCompactAxisTaka(preset.amount)})
                </button>
              );
            })}
            <input
              type="number"
              min={0}
              step="any"
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              placeholder="মোট ৳ লিখুন"
              className="w-24 h-7 px-2 rounded border border-input bg-card text-[11px] font-money text-foreground focus:outline-none focus:border-primary"
            />
          </div>
        </div>

        {projection.targetAmount !== null && (
          <div className="text-xs pt-0.5">
            {projection.targetAlreadyReached ? (
              <p className="flex items-center gap-1.5 font-medium text-primary">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                বাহ! আপনার বর্তমান ব্যালেন্সেই{" "}
                {formatTaka(projection.targetAmount)} পূর্ণ হয়ে গেছে।
              </p>
            ) : projection.monthsToTarget !== null ? (
              <p className="text-foreground">
                প্রতি মাসে{" "}
                <strong className="font-money">
                  {formatTaka(projection.monthlyAmount)}
                </strong>{" "}
                দিলে{" "}
                <strong className="text-primary">
                  {projection.estimatedTargetMonthLabel}
                </strong>{" "}
                নাগাদ ({projection.monthsToTarget} মাসে) এই টাকা জমে যাবে।
                {projection.monthsSavedWithBoost !== null &&
                  projection.monthsSavedWithBoost > 0 && (
                    <span className="text-amber-800 font-medium ml-1.5">
                      আর +৳{boostAmount} করে বেশি দিলে{" "}
                      {projection.monthsSavedWithBoost} মাস আগেই হয়ে যাবে!
                    </span>
                  )}
              </p>
            ) : (
              <p className="text-muted-foreground">
                কবে পৌঁছাবেন জানতে ওপরে প্রতি মাসের জমা ৳০-এর বেশি দিন।
              </p>
            )}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
        <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Lock className="w-3 h-3 text-primary" />
          এটা শুধু আপনার ব্যক্তিগত হিসাব — আসল ব্যালেন্সে প্রভাব ফেলবে না
        </span>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded border border-border bg-card text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
          >
            বন্ধ করুন
          </button>

          <button
            type="button"
            disabled={isSavingGoal || numericMonthly <= 0}
            onClick={handleApplyAsPersonalGoal}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-primary text-primary-foreground text-xs font-medium hover:bg-brand-dark disabled:opacity-50 cursor-pointer"
          >
            <TrendingUp className="w-3.5 h-3.5" />
            {isSavingGoal
              ? "সেভ হচ্ছে..."
              : `প্রতি মাসে ${formatTaka(numericMonthly)} টার্গেট সেট করুন`}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Private Client-Side "What-If Future Savings" Simulator Modal
 */
export default function SavingsSimulatorModal({
  isOpen,
  onClose,
  currentBalance,
  currentPersonalGoal,
  defaultMonthlyTarget,
}: SavingsSimulatorModalProps) {
  return (
    <CustomModal
      isOpen={isOpen}
      onClose={onClose}
      title="ভবিষ্যতের সঞ্চয় ক্যালকুলেটর"
      subtitle="প্রতি মাসে নিয়মিত টাকা জমালে সামনে কত দাঁড়াবে তা দেখে নিন"
      className="max-w-xl"
    >
      {isOpen && (
        <SimulatorContent
          key={`${currentBalance}-${currentPersonalGoal}-${defaultMonthlyTarget}`}
          onClose={onClose}
          currentBalance={currentBalance}
          currentPersonalGoal={currentPersonalGoal}
          defaultMonthlyTarget={defaultMonthlyTarget}
        />
      )}
    </CustomModal>
  );
}
