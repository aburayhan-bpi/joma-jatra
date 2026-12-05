/**
 * Pure Client-Side "What-If Future Savings" Projection Utilities
 * Zero network or database side effects; operates purely in memory for the signed-in user.
 */

export interface SavingsProjectionInput {
  currentBalance: number;
  monthlyAmount: number;
  horizonMonths: number;
  boostMonthlyAmount?: number;
  targetAmount?: number | null;
  referenceDate?: Date;
}

export interface SavingsProjectionPoint {
  monthOffset: number;
  label: string;
  balance: number;
  boostedBalance: number;
}

export interface SavingsProjectionResult {
  startingBalance: number;
  monthlyAmount: number;
  horizonMonths: number;
  projectedMonthLabel: string;
  futureContributions: number;
  projectedBalance: number;
  boostMonthlyAmount: number;
  boostedProjectedBalance: number;
  boostExtraGain: number;
  existingBalancePercent: number;
  targetAmount: number | null;
  targetAlreadyReached: boolean;
  monthsToTarget: number | null;
  estimatedTargetMonthLabel: string | null;
  boostedMonthsToTarget: number | null;
  boostedTargetMonthLabel: string | null;
  monthsSavedWithBoost: number | null;
  series: SavingsProjectionPoint[];
}

function sanitizeNonNegative(val: number | null | undefined): number {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) {
    return 0;
  }
  return Math.round(val * 100) / 100;
}

/**
 * Adds N calendar months cleanly in Asia/Dhaka and formats as "MMM YYYY" (e.g. "Oct 2027").
 */
export function formatProjectedMonthLabel(
  monthsAhead: number,
  referenceDate = new Date(),
): string {
  const bdNow = new Date(referenceDate.getTime() + 6 * 60 * 60 * 1000);
  const baseYear = bdNow.getUTCFullYear();
  const baseMonthIndex = bdNow.getUTCMonth(); // 0..11
  const safeOffset = Math.max(0, Math.ceil(monthsAhead));
  const targetDate = new Date(
    Date.UTC(baseYear, baseMonthIndex + safeOffset, 1),
  );
  return targetDate.toLocaleDateString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Computes deterministic savings projections, optional boost gain, and target completion timelines.
 */
export function computeSavingsProjection(
  input: SavingsProjectionInput,
): SavingsProjectionResult {
  const startingBalance = sanitizeNonNegative(input.currentBalance);
  const monthlyAmount = sanitizeNonNegative(input.monthlyAmount);
  const horizonMonths = Math.max(
    1,
    Math.min(120, Math.round(input.horizonMonths || 12)),
  );
  const boostMonthlyAmount = sanitizeNonNegative(input.boostMonthlyAmount);

  const futureContributions = Math.round(monthlyAmount * horizonMonths);
  const projectedBalance = Math.round(startingBalance + futureContributions);
  const boostedContributions = Math.round(
    (monthlyAmount + boostMonthlyAmount) * horizonMonths,
  );
  const boostedProjectedBalance = Math.round(
    startingBalance + boostedContributions,
  );
  const boostExtraGain = Math.max(
    0,
    boostedProjectedBalance - projectedBalance,
  );

  const existingBalancePercent =
    projectedBalance > 0
      ? Math.min(100, Math.round((startingBalance / projectedBalance) * 100))
      : 0;

  const rawTarget = sanitizeNonNegative(input.targetAmount);
  const targetAmount = rawTarget > 0 ? rawTarget : null;
  const targetAlreadyReached =
    targetAmount !== null && startingBalance >= targetAmount;
  const projectedMonthLabel = formatProjectedMonthLabel(
    horizonMonths,
    input.referenceDate,
  );

  // Build evenly distributed monthly growth checkpoints for the interactive area chart
  const stepMonths =
    horizonMonths <= 12
      ? Math.max(1, Math.round(horizonMonths / 6))
      : horizonMonths <= 24
        ? 4
        : horizonMonths <= 36
          ? 6
          : 10;
  const offsets = new Set<number>([0]);
  for (let m = stepMonths; m < horizonMonths; m += stepMonths) {
    offsets.add(m);
  }
  offsets.add(horizonMonths);

  const series: SavingsProjectionPoint[] = Array.from(offsets)
    .sort((a, b) => a - b)
    .map((m) => ({
      monthOffset: m,
      label:
        m === 0
          ? "Now"
          : formatProjectedMonthLabel(m, input.referenceDate),
      balance: Math.round(startingBalance + monthlyAmount * m),
      boostedBalance: Math.round(
        startingBalance + (monthlyAmount + boostMonthlyAmount) * m,
      ),
    }));

  let monthsToTarget: number | null = null;
  let estimatedTargetMonthLabel: string | null = null;
  let boostedMonthsToTarget: number | null = null;
  let boostedTargetMonthLabel: string | null = null;
  let monthsSavedWithBoost: number | null = null;

  if (targetAmount !== null && !targetAlreadyReached) {
    const remainingNeeded = targetAmount - startingBalance;
    if (monthlyAmount > 0) {
      monthsToTarget = Math.ceil(remainingNeeded / monthlyAmount);
      estimatedTargetMonthLabel = formatProjectedMonthLabel(
        monthsToTarget,
        input.referenceDate,
      );
    }

    const totalBoostedMonthly = monthlyAmount + boostMonthlyAmount;
    if (boostMonthlyAmount > 0 && totalBoostedMonthly > 0) {
      boostedMonthsToTarget = Math.ceil(remainingNeeded / totalBoostedMonthly);
      boostedTargetMonthLabel = formatProjectedMonthLabel(
        boostedMonthsToTarget,
        input.referenceDate,
      );
      if (monthsToTarget !== null) {
        monthsSavedWithBoost = Math.max(
          0,
          monthsToTarget - boostedMonthsToTarget,
        );
      }
    }
  }

  return {
    startingBalance,
    monthlyAmount,
    horizonMonths,
    projectedMonthLabel,
    futureContributions,
    projectedBalance,
    boostMonthlyAmount,
    boostedProjectedBalance,
    boostExtraGain,
    existingBalancePercent,
    targetAmount,
    targetAlreadyReached,
    monthsToTarget,
    estimatedTargetMonthLabel,
    boostedMonthsToTarget,
    boostedTargetMonthLabel,
    monthsSavedWithBoost,
    series,
  };
}
