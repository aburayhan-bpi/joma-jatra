import { describe, expect, it } from "vitest";
import { AppError } from "../core/app-error";
import { updateSelfProfileSchema } from "../modules/auth/auth.validation";
import {
  batchReviewDepositsSchema,
  createDepositSchema,
  reviewDepositSchema,
} from "../modules/deposits/deposit.validation";
import { buildDhakaDateRangeFilter } from "../shared/normalize";
import { computeLedgerPdfColumns } from "../../utils/exportStatements";
import {
  changeMemberRoleSchema,
  createMemberSchema,
  deactivateMemberSchema,
  resetMemberPasswordSchema,
  updateMemberSchema,
} from "../modules/members/member.validation";
import {
  buildBackupEnvelope,
  decodeRawBackupContent,
  parseAndValidateBackupEnvelope,
  sealSecretText,
  unsealSecretText,
} from "../modules/system/backup-codec";
import {
  formatBackupRecipientEmails,
  parseBackupRecipientEmails,
  resolveBackupRecipients,
} from "../../lib/backup-recipients";
import { normalizeSiteConfig, resolvePwaIconSet } from "../../lib/site-config";
import {
  buildCanonicalReceiptNo,
  buildLegacyReceiptSearchConditions,
  buildReceiptVerifyPath,
  buildStatementVerifyPath,
  extractStatementSealShort,
  isValidCanonicalReceiptRef,
  maskHolderName,
  resolveDepositReceiptNo,
  resolveReturnReceiptNo,
} from "../../lib/receipt";
import {
  signMemberStatementToken,
  signMonthlyStatementToken,
  signReceiptVerification,
  verifyReceiptSignature,
  verifyStatementToken,
} from "../shared/verification-seal";
import { computeSavingsProjection } from "../../lib/savingsSimulator";
import { resolveRuntimeTopology } from "../modules/system/runtime-topology";
import {
  executeRestoreSchema,
  exportSystemBackupSchema,
  syncBackupsEmailSchema,
  updateBackupPolicySchema,
  updateSiteConfigSchema,
} from "../modules/system/system.validation";
import { upsertMonthlyTargetSchema } from "../modules/monthly-targets/monthly-target.validation";
import { updatePaymentAccountSchema } from "../modules/payment-accounts/payment-account.validation";
import { createReturnSchema } from "../modules/returns/deposit-return.validation";
import { createTransferSchema } from "../modules/transfers/account-transfer.validation";
import {
  computeFundReconciliation,
  computeMemberHabitMetrics,
  computePersonalGoalProgress,
  computeProRataChargeAllocations,
  computeReturnNetPayout,
  computeSingleAccountBalance,
  validateReturnPayoutFee,
} from "../shared/accounting.service";
import { updateGroupMissionSchema } from "../../app/api/v1/dashboard/mission/route";
import { applySiteBrandingToEmail } from "../shared/email";
import {
  buildAdminPasswordResetEmail,
  buildBackupArchiveSyncEmail,
  buildBackupSnapshotEmail,
  buildChargeAllocationEmail,
  buildCustomNotificationEmail,
  buildDepositReceiptEmail,
  buildMemberEmailChangedEmail,
  buildPendingApprovalRequestEmail,
  buildReturnReceiptEmail,
  getAppBaseUrl,
  makeReceiptRef,
} from "../shared/email-templates";
import {
  createNotificationCampaignSchema,
  updateAutoRulesSchema,
  updateNotificationCampaignSchema,
} from "../modules/notifications/notification.validation";
import {
  signNotificationAckToken,
  verifyNotificationAckToken,
} from "../modules/notifications/notification.service";
import {
  formatYearMonth,
  normalizeTrxId,
  resolveTransactionDate,
  roundMoney,
} from "../shared/normalize";
import {
  buildMemberSearchFilter,
  buildPaginationMeta,
  buildSearchFilter,
  escapeRegex,
  parsePaginationQuery,
} from "../shared/pagination";
import { checkRateLimit, clearRateLimitStore } from "../shared/rate-limit";
import { safeImageUrlSchema } from "../shared/validation-helpers";
import {
  evaluateDepositReviewPermission,
  evaluateReturnReviewPermission,
  resolveDepositCreationPolicy,
  resolveReturnCreationPolicy,
} from "../../utils/custodyPolicy";
import {
  computeExcelColumnWidths,
  wrapTextToLines,
} from "../../utils/exportStatements";
import { parsePaymentSms } from "../../utils/parsePaymentSms";

describe("Accounting Reconciliation & Account Balance Math", () => {
  it("computes single account balance accurately across deposits, returns, transfers, and charges", () => {
    const bkashBalance = computeSingleAccountBalance({
      totalInDeposits: 25000,
      totalOutReturns: 3000,
      totalTransferIn: 2000,
      totalTransferOut: 10000,
      totalTransferFees: 185,
      totalStandaloneCharges: 15,
    });

    // 25000 + 2000 - 3000 - 10000 - 185 - 15 = 13800
    expect(bkashBalance).toBe(13800);
  });

  it("reconciles group fund with zero discrepancy when account sums match cash in hand", () => {
    const result = computeFundReconciliation({
      totalApprovedDeposits: 50000,
      totalApprovedPayoutReturns: 4000,
      totalTransferFees: 185,
      totalStandaloneCharges: 15,
      unsettledFormerMemberPayable: 4500,
      accountBalancesSum: 45800, // 50000 - 4000 - 200
    });

    expect(result.totalCharges).toBe(200);
    expect(result.totalCashInHand).toBe(45800);
    expect(result.activeNetFund).toBe(41300);
    expect(result.reconciliationDifference).toBe(0);
  });

  it("caps personal monthly goal progress by verified netBalance after returns or waivers", () => {
    // Deposited 200 this month, returned/donated 200 -> netBalance is 0 -> goal progress must be 0
    expect(
      computePersonalGoalProgress({
        currentMonthDeposited: 200,
        netBalance: 0,
        personalMonthlyGoal: 700,
      }),
    ).toEqual({
      achievedAmount: 0,
      remainingAmount: 700,
      progressPercent: 0,
    });

    // Deposited 1450 this month, returned/donated 450 -> netBalance is 1000 -> goal capped at 1000 (100%)
    expect(
      computePersonalGoalProgress({
        currentMonthDeposited: 1450,
        netBalance: 1000,
        personalMonthlyGoal: 1000,
      }),
    ).toEqual({
      achievedAmount: 1000,
      remainingAmount: 0,
      progressPercent: 100,
    });

    // Existing 5000 balance + 700 deposited this month -> full 700 counts toward 700 goal
    expect(
      computePersonalGoalProgress({
        currentMonthDeposited: 700,
        netBalance: 5700,
        personalMonthlyGoal: 700,
      }),
    ).toEqual({
      achievedAmount: 700,
      remainingAmount: 0,
      progressPercent: 100,
    });
  });
});

describe("Normalization & Pagination Helpers", () => {
  it("normalizes TrxID cleanly", () => {
    expect(normalizeTrxId("  bks9x2k1  ")).toBe("BKS9X2K1");
    expect(normalizeTrxId("   ")).toBeUndefined();
    expect(normalizeTrxId(null)).toBeUndefined();
  });

  it("formats YYYY-MM in Asia/Dhaka (UTC+6) and resolves date-only inputs safely", () => {
    expect(formatYearMonth(new Date("2026-11-23T00:00:00Z"))).toBe("2026-11");
    // 2026-11-30 19:30 UTC === 2026-12-01 01:30 AM BDT -> must group into December!
    expect(formatYearMonth(new Date("2026-11-30T19:30:00Z"))).toBe("2026-12");
    expect(roundMoney(100.1 + 200.2)).toBe(300.3);

    // Backdated date-only input (UTC midnight) pins to midday BDT (06:00 UTC), never 6:00 AM BDT
    const backdated = resolveTransactionDate(new Date("2025-05-10T00:00:00.000Z"));
    expect(backdated.toISOString()).toBe("2025-05-10T06:00:00.000Z");
  });

  it("parses URL pagination query safely and caps excessive limits", () => {
    const req = new Request(
      "http://localhost:3000/api/v1/deposits?page=2&limit=500&search=rahim",
    );
    const parsed = parsePaginationQuery(req);

    expect(parsed.page).toBe(2);
    expect(parsed.limit).toBe(100);
    expect(parsed.skip).toBe(100);
    expect(parsed.search).toBe("rahim");

    expect(buildPaginationMeta(55, 2, 25)).toEqual({
      page: 2,
      limit: 25,
      total: 55,
      totalPage: 3,
    });
  });

  it("escapes regex special characters in search queries", () => {
    expect(escapeRegex("a+b(c)?")).toBe("a\\+b\\(c\\)\\?");
    const filter = buildSearchFilter("test.*", ["name", "trxId"]);
    expect(filter).toHaveProperty("$or");
  });
});

describe("Domain Zod Validations", () => {
  it("requires paymentAccountId when action is SETTLE_AND_CLOSE", () => {
    const invalid = deactivateMemberSchema.safeParse({
      action: "SETTLE_AND_CLOSE",
    });
    expect(invalid.success).toBe(false);

    const valid = deactivateMemberSchema.safeParse({
      action: "SETTLE_AND_CLOSE",
      paymentAccountId: "65f1a2b3c4d5e6f7a8b9c0d1",
      trxId: "TRX999",
    });
    expect(valid.success).toBe(true);
  });

  it("requires rejectionReason when rejecting a deposit", () => {
    const invalid = reviewDepositSchema.safeParse({ status: "REJECTED" });
    expect(invalid.success).toBe(false);

    const valid = reviewDepositSchema.safeParse({
      status: "REJECTED",
      rejectionReason: "TrxID not received in bKash",
    });
    expect(valid.success).toBe(true);
  });

  it("prevents transferring from and to the same payment account", () => {
    const sameAccount = createTransferSchema.safeParse({
      fromAccountId: "acc1",
      toAccountId: "acc1",
      amount: 1000,
    });
    expect(sameAccount.success).toBe(false);

    const validTransfer = createTransferSchema.safeParse({
      fromAccountId: "acc1",
      toAccountId: "acc2",
      amount: 10000,
      transferFee: 185,
    });
    expect(validTransfer.success).toBe(true);
  });

  it("validates YYYY-MM format on monthly targets and flexible deposits", () => {
    expect(
      upsertMonthlyTargetSchema.safeParse({
        month: "2026-13",
        targetAmount: 15000,
      }).success,
    ).toBe(false);

    expect(
      createDepositSchema.safeParse({
        amount: 500,
        month: "2026-11",
        paymentAccountId: "65f1a2b3c4d5e6f7a8b9c0d1",
      }).success,
    ).toBe(true);
  });

  it("enforces single-admin creation rule and validates admin transfer next role", () => {
    expect(
      createMemberSchema.safeParse({
        name: "Second Admin",
        email: "second@example.com",
        password: "password123",
        role: "ADMIN",
      }).success,
    ).toBe(false);

    expect(
      changeMemberRoleSchema.safeParse({
        role: "ADMIN",
        previousAdminNextRole: "MEMBER",
      }).success,
    ).toBe(true);
  });

  it("validates private personalMonthlyGoal in self profile update", () => {
    expect(
      updateSelfProfileSchema.safeParse({ personalMonthlyGoal: 2000 }).success,
    ).toBe(true);
    expect(
      updateSelfProfileSchema.safeParse({ personalMonthlyGoal: 0 }).success,
    ).toBe(true);
    expect(
      updateSelfProfileSchema.safeParse({ personalMonthlyGoal: -500 }).success,
    ).toBe(false);
  });

  it("blocks unsafe image URL schemes and enforces min ৳1 rounded monetary amounts", () => {
    expect(safeImageUrlSchema.safeParse("").success).toBe(true);
    expect(
      safeImageUrlSchema.safeParse(
        "https://res.cloudinary.com/demo/image/upload/v1/slip.png",
      ).success,
    ).toBe(true);
    expect(safeImageUrlSchema.safeParse("/icons/icon-192x192.png").success).toBe(
      true,
    );
    expect(safeImageUrlSchema.safeParse("javascript:alert(1)").success).toBe(
      false,
    );
    expect(
      safeImageUrlSchema.safeParse("data:text/html,<script>alert(1)</script>")
        .success,
    ).toBe(false);
    expect(safeImageUrlSchema.safeParse("//evil.example/a.png").success).toBe(
      false,
    );

    expect(
      createDepositSchema.safeParse({
        amount: 0.5,
        paymentAccountId: "65f1a2b3c4d5e6f7a8b9c0d1",
      }).success,
    ).toBe(false);

    const rounded = createDepositSchema.parse({
      amount: 100.126,
      paymentAccountId: "65f1a2b3c4d5e6f7a8b9c0d1",
    });
    expect(rounded.amount).toBe(100.13);
  });

  it("enforces in-memory rate limiting and formats receipt refs in Asia/Dhaka", () => {
    clearRateLimitStore();
    const opts = { namespace: "test:login", max: 2, windowMs: 60_000 };
    expect(checkRateLimit("127.0.0.1", opts).remaining).toBe(1);
    expect(checkRateLimit("127.0.0.1", opts).remaining).toBe(0);
    expect(() => checkRateLimit("127.0.0.1", opts)).toThrow(AppError);
    clearRateLimitStore();

    // 2026-11-30 19:30 UTC === 2026-12-01 01:30 AM BDT
    expect(makeReceiptRef("JJ", new Date("2026-11-30T19:30:00Z"))).toBe(
      "JJ-20261201",
    );
    expect(
      makeReceiptRef("JJ", new Date("2026-11-30T19:30:00Z"), "bks987654"),
    ).toBe("JJ-987654");
  });

  it("does not inject default fields when partially updating a payment account (Zod 4 regression)", () => {
    const toggleOnly = updatePaymentAccountSchema.parse({ isActive: false });
    expect(toggleOnly).toEqual({ isActive: false });

    const renameOnly = updatePaymentAccountSchema.parse({
      accountName: "Updated Group bKash",
    });
    expect(renameOnly).toEqual({ accountName: "Updated Group bKash" });
    expect("isActive" in renameOnly).toBe(false);
    expect("bankName" in renameOnly).toBe(false);
    expect("accountType" in renameOnly).toBe(false);
  });

  it("allows custom high pagination cap for statement exports while bounding oversized limits", () => {
    const exportReq = new Request(
      "http://localhost:3000/api/v1/members/123/audit-trail?page=1&limit=1000",
    );
    expect(parsePaginationQuery(exportReq, 25, 1000).limit).toBe(1000);

    const abusiveReq = new Request(
      "http://localhost:3000/api/v1/members/123/audit-trail?page=1&limit=99999",
    );
    expect(parsePaginationQuery(abusiveReq, 25, 1000).limit).toBe(1000);
  });

  it("deducts return & settlement payout fees safely without violating reconciliation or allowing invalid fees", () => {
    expect(computeReturnNetPayout(1000, 20)).toBe(980);
    expect(validateReturnPayoutFee(1000, 20, "FULL_SETTLEMENT")).toBeNull();
    expect(validateReturnPayoutFee(1000, 1000, "PARTIAL")).not.toBeNull();
    expect(validateReturnPayoutFee(1000, -5, "PARTIAL")).not.toBeNull();
    expect(validateReturnPayoutFee(1000, 10, "DONATED_WAIVER")).not.toBeNull();

    // Create return Zod rules
    expect(
      createReturnSchema.safeParse({
        amount: 1000,
        payoutFee: 20,
        returnType: "PARTIAL",
      }).success,
    ).toBe(true);
    expect(
      createReturnSchema.safeParse({
        amount: 500,
        payoutFee: 500,
        returnType: "PARTIAL",
      }).success,
    ).toBe(false);
    expect(
      createReturnSchema.safeParse({
        amount: 500,
        payoutFee: 10,
        returnType: "DONATED_WAIVER",
      }).success,
    ).toBe(false);

    // Deactivate settlement fee rules
    expect(
      deactivateMemberSchema.safeParse({
        action: "SETTLE_AND_CLOSE",
        paymentAccountId: "65f1a2b3c4d5e6f7a8b9c0d1",
        payoutFee: 20,
      }).success,
    ).toBe(true);
    expect(
      deactivateMemberSchema.safeParse({
        action: "DONATE_AND_CLOSE",
        payoutFee: 20,
      }).success,
    ).toBe(false);

    // Receipt email clearly separates Gross Settled, Payout Fee, and Net Disbursed
    const receipt = buildReturnReceiptEmail({
      memberName: "Karim",
      status: "APPROVED",
      amount: 1000,
      payoutFee: 20,
      returnType: "FULL_SETTLEMENT",
      returnDate: new Date("2026-11-26T06:00:00Z"),
      paymentAccountName: "Group bKash",
      paymentMethod: "BKASH",
      trxId: "RET999",
      reviewedByName: "Admin",
      newNetBalance: 0,
    });
    expect(receipt.text).toContain("Gross Settled: BDT 1,000");
    expect(receipt.text).toContain("Payout Fee (Deducted): BDT 20");
    expect(receipt.text).toContain("Net Disbursed: BDT 980");
  });

  it("allocates shared charges pro-rata with 2-decimal Largest Remainder precision and validates transfer fee bearers", () => {
    // 100 BDT split across 2000 & 1000 active balances (0-balance skipped) -> exact 66.67 + 33.33 = 100.00
    const split2 = computeProRataChargeAllocations(100, [
      { memberId: "m1", balance: 2000 },
      { memberId: "m2", balance: 1000 },
      { memberId: "m3", balance: 0 },
    ]);
    expect(split2).toHaveLength(2);
    expect(split2[0].allocatedAmount).toBe(66.67);
    expect(split2[1].allocatedAmount).toBe(33.33);
    expect(
      roundMoney(split2.reduce((sum, a) => sum + a.allocatedAmount, 0)),
    ).toBe(100);

    // 10 BDT split equally across 3 members -> 3.34 + 3.33 + 3.33 = 10.00
    const split3 = computeProRataChargeAllocations(10, [
      { memberId: "a", balance: 1000 },
      { memberId: "b", balance: 1000 },
      { memberId: "c", balance: 1000 },
    ]);
    expect(split3.map((a) => a.allocatedAmount).sort()).toEqual([
      3.33, 3.33, 3.34,
    ]);
    expect(
      roundMoney(split3.reduce((sum, a) => sum + a.allocatedAmount, 0)),
    ).toBe(10);

    // Returns empty when active pool cannot cover charge (protects donated reserve & former payable)
    expect(
      computeProRataChargeAllocations(500, [{ memberId: "m1", balance: 300 }]),
    ).toEqual([]);

    // Specific-member transfer fee Zod invariant
    expect(
      createTransferSchema.safeParse({
        fromAccountId: "acc1",
        toAccountId: "acc2",
        amount: 1000,
        transferFee: 30,
        feeBearerType: "SPECIFIC_MEMBER",
      }).success,
    ).toBe(false);
    expect(
      createTransferSchema.safeParse({
        fromAccountId: "acc1",
        toAccountId: "acc2",
        amount: 1000,
        transferFee: 30,
        feeBearerType: "SPECIFIC_MEMBER",
        feeBearerMemberId: "mem1",
      }).success,
    ).toBe(true);

    // Charge notice email formatting
    const notice = buildChargeAllocationEmail({
      memberName: "Rahim",
      sourceType: "ACCOUNT_CHARGE",
      allocationMode: "PRO_RATA_ACTIVE",
      title: "Bank SMS Fee",
      chargeDate: new Date("2026-11-27T06:00:00Z"),
      totalChargeAmount: 100,
      allocatedAmount: 66.67,
      sharePercent: 66.67,
      memberBalanceSnapshot: 2000,
      eligibleTotalSnapshot: 3000,
      recordedByName: "Admin",
      newNetBalance: 1933.33,
    });
    expect(notice.subject).toContain("66.67");
    expect(notice.text).toContain("Updated Net Balance: BDT 1,933.33");
  });

  it("handles extreme sub-taka balances, 100% drain pro-rata splits, negative-zero, and sub-taka settlements cleanly", () => {
    // 100% drain on tiny paisa balances (0.01, 0.02, 100.00): integer math keeps exact sums <= balance
    const drain = computeProRataChargeAllocations(100.03, [
      { memberId: "m1", balance: 0.01 },
      { memberId: "m2", balance: 0.02 },
      { memberId: "m3", balance: 100.0 },
    ]);
    expect(drain.find((d) => d.memberId === "m1")?.allocatedAmount).toBe(0.01);
    expect(drain.find((d) => d.memberId === "m2")?.allocatedAmount).toBe(0.02);
    expect(drain.find((d) => d.memberId === "m3")?.allocatedAmount).toBe(100);
    expect(
      roundMoney(drain.reduce((sum, a) => sum + a.allocatedAmount, 0)),
    ).toBe(100.03);

    // Sub-taka leftover balance settlement/return allowed down to 0.01 BDT
    expect(
      createReturnSchema.safeParse({
        amount: 0.55,
        payoutFee: 0,
        returnType: "FULL_SETTLEMENT",
      }).success,
    ).toBe(true);
    expect(
      createReturnSchema.safeParse({
        amount: 0.55,
        payoutFee: 0.55,
        returnType: "FULL_SETTLEMENT",
      }).success,
    ).toBe(false);

    // Negative zero normalization
    expect(Object.is(roundMoney(-0), -0)).toBe(false);
    expect(roundMoney(-0)).toBe(0);
  });

  it("formats pending deposit and return approval alerts cleanly with role guidance and review links", () => {
    const depositAlert = buildPendingApprovalRequestEmail({
      kind: "DEPOSIT",
      recipientName: "Abu Rayhan",
      recipientRole: "ADMIN",
      requesterName: "Rezwan",
      requesterRole: "CASHIER",
      amount: 1500,
      date: new Date("2026-11-29T10:00:00Z"),
      month: "2026-11",
      paymentAccountName: "bKash Main",
      paymentMethod: "BKASH",
      trxId: "BKX9901",
      noteOrReason: "<script>alert(1)</script> প্রথম ডিপোজিট",
      appBaseUrl: "https://joma-jatra.vercel.app",
    });

    expect(depositAlert.subject).toContain("Approval Needed");
    expect(depositAlert.subject).toContain("Rezwan");
    expect(depositAlert.subject).toContain("Deposit Request");
    expect(depositAlert.html).toContain(
      "https://joma-jatra.vercel.app/dashboard/deposits?status=PENDING",
    );
    expect(depositAlert.html).toContain("cannot be self-approved");
    expect(depositAlert.html).not.toContain("<script>alert(1)</script>");
    expect(depositAlert.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");

    const returnAlert = buildPendingApprovalRequestEmail({
      kind: "RETURN",
      recipientName: "Rezwan",
      recipientRole: "CASHIER",
      requesterName: "Afif Hasan",
      requesterRole: "MEMBER",
      amount: 500,
      date: new Date("2026-11-29T10:00:00Z"),
      returnType: "PARTIAL",
      paymentMethod: "NAGAD",
      recipientAccount: "01700000002",
      noteOrReason: "Emergency",
      appBaseUrl: "https://joma-jatra.vercel.app",
    });

    expect(returnAlert.subject).toContain("Return Request");
    expect(returnAlert.html).toContain(
      "https://joma-jatra.vercel.app/dashboard/returns?status=PENDING",
    );
    expect(returnAlert.html).toContain("01700000002");
    expect(returnAlert.text).toContain("Review here: https://joma-jatra.vercel.app/dashboard/returns?status=PENDING");
  });

  it("builds member search filter covering name/email/phone plus short hex suffix and full ObjectId", () => {
    expect(buildMemberSearchFilter("")).toEqual({});

    const textOnly = buildMemberSearchFilter("Abu Rayhan") as {
      $or?: Array<Record<string, unknown>>;
    };
    expect(textOnly.$or).toHaveLength(3);

    const suffixFilter = buildMemberSearchFilter("Member ID: BA0BA886") as {
      $or?: Array<Record<string, unknown>>;
    };
    expect(suffixFilter.$or).toHaveLength(4);
    expect(suffixFilter.$or?.[3]).toEqual({
      $expr: {
        $regexMatch: {
          input: { $toString: "$_id" },
          regex: "BA0BA886$",
          options: "i",
        },
      },
    });

    const fullIdFilter = buildMemberSearchFilter(
      "6b0416d166c353cb8a822fbb",
    ) as {
      $or?: Array<Record<string, unknown>>;
    };
    expect(fullIdFilter.$or).toHaveLength(4);
    expect(String(fullIdFilter.$or?.[3]?._id)).toBe("6b0416d166c353cb8a822fbb");
  });

  it("auto-sizes Excel column widths from table rows while ignoring merged title banners", () => {
    const aoa = [
      ["JomaJatra — Very Long Merged Statement Title Banner That Must Not Stretch Column A"],
      [],
      ["SL.", "Member", "Summary"],
      [1, "Abu Rayhan", "প্রথম ডিপোজিট 🤩"],
    ];
    const cols = computeExcelColumnWidths(aoa, 2);
    expect(cols).toHaveLength(3);
    // Column A stays compact (minimum 10) instead of stretching to the banner length
    expect(cols[0].wch).toBe(10);
    expect(cols[1].wch).toBeGreaterThanOrEqual(13);
    // Bangla + emoji summary gets wider allowance than pure ASCII char count
    expect(cols[2].wch).toBeGreaterThanOrEqual(19);

    // Long 80-char summary expands column cleanly past old 54-char cap
    const longCols = computeExcelColumnWidths(
      [
        ["SL.", "Summary"],
        [1, "Nabil Khan updated deposit (2026-12) from BDT 20 to BDT 500 with full note text"],
      ],
      0,
    );
    expect(longCols[1].wch).toBeGreaterThanOrEqual(80);

    // Word + grapheme wrapping preserves full text across lines with zero "..." truncation
    const sampleSummary =
      "Nabil Khan updated deposit (2026-12) from ৳20 to ৳500 (December advance deposit for first time)";
    const wrapped = wrapTextToLines(sampleSummary, 28, (s) => s.length);
    expect(wrapped.length).toBeGreaterThan(2);
    expect(wrapped.join(" ")).toBe(sampleSummary);
    expect(wrapped.join(" ")).not.toContain("...");
  });

  it("enforces Option A2 Strict Cashier Custody & Admin/Cashier Maker-Checker rules across deposits and returns", () => {
    // 1. Deposits: Admin self-deposit stays PENDING when active Cashier exists; Admin for others auto-approves; solo Admin auto-approves
    expect(
      resolveDepositCreationPolicy({
        actorRole: "ADMIN",
        isSelfEntry: true,
        hasActiveCashier: true,
      }),
    ).toMatchObject({ status: "PENDING", canAutoApprove: false, canCustomDate: false });

    expect(
      resolveDepositCreationPolicy({
        actorRole: "ADMIN",
        isSelfEntry: false,
        hasActiveCashier: true,
      }),
    ).toMatchObject({ status: "APPROVED", entrySource: "ADMIN_MANUAL", canAutoApprove: true });

    expect(
      resolveDepositCreationPolicy({
        actorRole: "ADMIN",
        isSelfEntry: true,
        hasActiveCashier: false,
      }),
    ).toMatchObject({ status: "APPROVED", canAutoApprove: true });

    expect(
      evaluateDepositReviewPermission({
        actorRole: "ADMIN",
        actorId: "admin1",
        targetMemberId: "admin1",
        hasActiveCashier: true,
      }).allowed,
    ).toBe(false);

    expect(
      evaluateDepositReviewPermission({
        actorRole: "CASHIER",
        actorId: "cashier1",
        targetMemberId: "admin1",
        hasActiveCashier: true,
      }).allowed,
    ).toBe(true);

    // 2. Returns (Option A2): Admin cash/wallet returns stay PENDING when Cashier exists; DONATED_WAIVER auto-approves
    expect(
      resolveReturnCreationPolicy({
        actorRole: "ADMIN",
        isSelfEntry: false,
        hasActiveCashier: true,
        requestedReturnType: "PARTIAL",
      }),
    ).toMatchObject({
      status: "PENDING",
      canAutoApprove: false,
      canChooseWaiver: true,
    });

    expect(
      resolveReturnCreationPolicy({
        actorRole: "ADMIN",
        isSelfEntry: false,
        hasActiveCashier: true,
        requestedReturnType: "DONATED_WAIVER",
      }),
    ).toMatchObject({
      status: "APPROVED",
      canAutoApprove: true,
      entrySource: "ADMIN_MANUAL",
    });

    // Solo Admin fallback (no active Cashier) allows immediate payout
    expect(
      resolveReturnCreationPolicy({
        actorRole: "ADMIN",
        isSelfEntry: false,
        hasActiveCashier: false,
        requestedReturnType: "PARTIAL",
      }),
    ).toMatchObject({ status: "APPROVED", canAutoApprove: true });

    // Cashier pays others immediately; Cashier self-request stays PENDING for Admin
    expect(
      resolveReturnCreationPolicy({
        actorRole: "CASHIER",
        isSelfEntry: false,
        hasActiveCashier: true,
        requestedReturnType: "PARTIAL",
      }),
    ).toMatchObject({ status: "APPROVED", entrySource: "CASHIER_MANUAL" });

    expect(
      resolveReturnCreationPolicy({
        actorRole: "CASHIER",
        isSelfEntry: true,
        hasActiveCashier: true,
        requestedReturnType: "PARTIAL",
      }),
    ).toMatchObject({ status: "PENDING", canChooseWaiver: false });

    // 3. Return review permissions: Cashier approves member & Admin returns; Admin approves ONLY Cashier's self-request (no deadlock) or when no active Cashier exists
    expect(
      evaluateReturnReviewPermission({
        actorRole: "ADMIN",
        actorId: "admin1",
        targetMemberId: "mem1",
        targetMemberRole: "MEMBER",
        returnType: "PARTIAL",
        hasActiveCashier: true,
      }).allowed,
    ).toBe(false);

    expect(
      evaluateReturnReviewPermission({
        actorRole: "CASHIER",
        actorId: "cashier1",
        targetMemberId: "mem1",
        targetMemberRole: "MEMBER",
        returnType: "PARTIAL",
        hasActiveCashier: true,
      }).allowed,
    ).toBe(true);

    expect(
      evaluateReturnReviewPermission({
        actorRole: "ADMIN",
        actorId: "admin1",
        targetMemberId: "cashier1",
        targetMemberRole: "CASHIER",
        returnType: "PARTIAL",
        hasActiveCashier: true,
      }).allowed,
    ).toBe(true);

    expect(
      evaluateReturnReviewPermission({
        actorRole: "CASHIER",
        actorId: "cashier1",
        targetMemberId: "cashier1",
        targetMemberRole: "CASHIER",
        returnType: "PARTIAL",
        hasActiveCashier: true,
      }).allowed,
    ).toBe(false);

    // Email alerts inform Admin/Cashier cleanly without breaking Cashier self-request guidance
    const adminPendingReturnMail = buildPendingApprovalRequestEmail({
      kind: "RETURN",
      recipientName: "Rezwan",
      recipientRole: "CASHIER",
      requesterName: "Abu Rayhan",
      requesterRole: "ADMIN",
      amount: 1200,
      date: new Date("2026-11-30T10:00:00Z"),
      returnType: "PARTIAL",
      recipientAccount: "01700000001",
    });
    expect(adminPendingReturnMail.html).toContain("Cashier disbursement");
  });

  it("validates Admin member password reset schemas, EJSON/AES-256-GCM backup roundtrip, tamper checks, and email templates", async () => {
    const mongooseMod = await import("mongoose");
    const zlib = await import("node:zlib");
    const oid = new mongooseMod.default.Types.ObjectId("6b0416d166c353cb8a822fbb");
    const accId = new mongooseMod.default.Types.ObjectId("6b04181066c353cb8a822fd0");
    const depDate = new Date("2026-12-01T06:00:00.000Z");

    // 1. Zod validation checks for Admin password reset & System Backup/Restore
    expect(resetMemberPasswordSchema.safeParse({ newPassword: "123" }).success).toBe(
      false,
    );
    expect(
      resetMemberPasswordSchema.safeParse({
        newPassword: "TempPass#2026",
        mustChangePassword: true,
        notifyByEmail: true,
      }).success,
    ).toBe(true);

    expect(
      exportSystemBackupSchema.safeParse({
        mode: "live",
        includeCredentials: true,
      }).success,
    ).toBe(false);
    expect(
      exportSystemBackupSchema.safeParse({
        mode: "live",
        includeCredentials: false,
      }).success,
    ).toBe(true);
    expect(
      executeRestoreSchema.safeParse({
        source: "file",
        rawContent: "{}",
        adminPassword: "pass",
        confirmText: "WRONG",
      }).success,
    ).toBe(false);
    expect(updateBackupPolicySchema.safeParse({ retentionCount: 14 }).success).toBe(
      true,
    );

    // Multi-recipient backup email validation & normalization
    const validMultiPolicy = updateBackupPolicySchema.safeParse({
      backupRecipientEmail: "First@Gmail.com ; second@gmail.com, first@gmail.com",
    });
    expect(validMultiPolicy.success).toBe(true);
    if (validMultiPolicy.success) {
      expect(validMultiPolicy.data.backupRecipientEmail).toBe(
        "first@gmail.com, second@gmail.com",
      );
    }
    expect(
      updateBackupPolicySchema.safeParse({ backupRecipientEmail: "" }).success,
    ).toBe(true);
    expect(
      updateBackupPolicySchema.safeParse({
        backupRecipientEmail: "first@gmail.com, not-an-email",
      }).success,
    ).toBe(false);
    expect(
      updateBackupPolicySchema.safeParse({
        backupRecipientEmail:
          "a@gmail.com, b@gmail.com, c@gmail.com, d@gmail.com, e@gmail.com, f@gmail.com",
      }).success,
    ).toBe(false);

    expect(
      resolveBackupRecipients("", "Admin@JomaJatra.app"),
    ).toEqual(["admin@jomajatra.app"]);
    expect(
      resolveBackupRecipients(
        formatBackupRecipientEmails(
          parseBackupRecipientEmails("One@Gmail.com, Two@Gmail.com"),
        ),
        "admin@jomajatra.app",
      ),
    ).toEqual(["admin@jomajatra.app", "one@gmail.com", "two@gmail.com"]);
    expect(
      resolveBackupRecipients(
        "Admin@JomaJatra.app, extra@gmail.com",
        "admin@jomajatra.app",
      ),
    ).toEqual(["admin@jomajatra.app", "extra@gmail.com"]);

    // Sealed email passphrase crypto roundtrip + policy/sync validation checks
    const sealed = sealSecretText("MySuperSecret!26", "server-key-123");
    expect(sealed.startsWith("v1:")).toBe(true);
    expect(sealed).not.toContain("MySuperSecret!26");
    expect(unsealSecretText(sealed, "server-key-123")).toBe(
      "MySuperSecret!26",
    );
    expect(() => unsealSecretText(sealed, "wrong-server-key")).toThrow();
    expect(
      updateBackupPolicySchema.safeParse({
        emailBackupEncryptionEnabled: true,
        emailBackupPassphrase: "short",
      }).success,
    ).toBe(false);
    expect(
      updateBackupPolicySchema.safeParse({
        emailBackupEncryptionEnabled: true,
        emailBackupPassphrase: "ValidLockPassword1!",
      }).success,
    ).toBe(true);
    expect(syncBackupsEmailSchema.safeParse({ onlyExtraEmails: true }).success).toBe(
      true,
    );

    const rawCollections = {
      users: [
        {
          _id: oid,
          name: "Abu Rayhan",
          email: "admin@jomajatra.app",
          role: "ADMIN",
          status: "ACTIVE",
          isDeleted: false,
          password: "$2b$10$hashedpasswordexample",
          resetOtp: "123456",
          resetTokenId: "secret-reset-id",
          joinedAt: depDate,
        },
      ],
      paymentAccounts: [
        { _id: accId, accountName: "Group bKash", method: "BKASH" },
      ],
      deposits: [
        {
          _id: new mongooseMod.default.Types.ObjectId(),
          memberId: oid,
          paymentAccountId: accId,
          amount: 500,
          depositDate: depDate,
        },
      ],
      depositReturns: [],
      accountTransfers: [],
      accountCharges: [],
      chargeAllocations: [],
      monthlyTargets: [],
      activityLogs: [],
    };

    // 2. Plain EJSON roundtrip preserves ObjectId/Date types and strips transient OTP fields
    const plain = buildBackupEnvelope({
      rawCollections,
      exportedBy: { id: oid.toString(), name: "Abu Rayhan" },
      includeCredentials: true,
      note: "Launch snapshot",
    });
    const parsedPlain = parseAndValidateBackupEnvelope(
      JSON.stringify(plain.envelope),
    );
    expect(parsedPlain.blockingErrors).toEqual([]);
    expect(parsedPlain.collections.users[0]._id).toBeInstanceOf(
      mongooseMod.default.mongo.BSON.ObjectId,
    );
    expect(parsedPlain.collections.deposits[0].depositDate).toBeInstanceOf(Date);
    expect("resetOtp" in parsedPlain.collections.users[0]).toBe(false);
    expect("resetTokenId" in parsedPlain.collections.users[0]).toBe(false);

    // 3. Tamper detection: modifying an amount breaks SHA-256 verification
    const tampered = JSON.parse(JSON.stringify(plain.envelope)) as {
      collections: { deposits: Array<{ amount: number }> };
    };
    tampered.collections.deposits[0].amount = 999999;
    expect(() =>
      parseAndValidateBackupEnvelope(JSON.stringify(tampered)),
    ).toThrow(/checksum/i);

    // 4. AES-256-GCM encrypted backup + base64 gzip roundtrip
    const encrypted = buildBackupEnvelope({
      rawCollections,
      exportedBy: { id: oid.toString(), name: "Abu Rayhan" },
      includeCredentials: true,
      passphrase: "StrongPassphrase!99",
    });
    const gzBase64 = zlib.gzipSync(
      Buffer.from(JSON.stringify(encrypted.envelope), "utf8"),
    ).toString("base64");
    expect(decodeRawBackupContent(gzBase64)).toContain('"encrypted":true');
    expect(() =>
      parseAndValidateBackupEnvelope(gzBase64, "WrongPass"),
    ).toThrow(/passphrase/i);
    const decrypted = parseAndValidateBackupEnvelope(
      gzBase64,
      "StrongPassphrase!99",
    );
    expect(decrypted.wasEncrypted).toBe(true);
    expect(decrypted.counts.deposits).toBe(1);

    // 5. Sanitized export blocks restore cleanly & strips sealed passphrase
    const sanitized = buildBackupEnvelope({
      rawCollections,
      systemSettings: {
        key: "backup_policy",
        emailBackupEncryptionEnabled: true,
        emailBackupPassphraseEnc: sealed,
      },
      exportedBy: null,
      includeCredentials: false,
    });
    const parsedSanitized = parseAndValidateBackupEnvelope(
      JSON.stringify(sanitized.envelope),
    );
    expect(parsedSanitized.blockingErrors.length).toBeGreaterThan(0);
    expect("emailBackupPassphraseEnc" in (parsedSanitized.systemSettings || {})).toBe(
      false,
    );
    expect(parsedSanitized.systemSettings?.emailBackupEncryptionEnabled).toBe(
      false,
    );

    // 6. Email templates render safely
    const resetMail = buildAdminPasswordResetEmail({
      memberName: "Karim",
      email: "karim@jomajatra.app",
      newPassword: "TempPass#2026",
      mustChangePassword: true,
      resetByName: "Abu Rayhan",
    });
    expect(resetMail.text).toContain("TempPass#2026");

    const backupMail = buildBackupSnapshotEmail({
      recipientName: "Abu Rayhan",
      triggerLabel: "Scheduled Daily Cron",
      filename: "jomajatra-full-backup-2026-12-01.jjbackup.json.gz",
      checksumSha256: plain.checksumSha256,
      compressedBytes: 2048,
      counts: { users: 4, paymentAccounts: 7, deposits: 6, depositReturns: 0 },
      capturedAt: depDate,
      encrypted: true,
    });
    expect(backupMail.subject).toContain("[Locked]");
    expect(backupMail.html).toContain(plain.checksumSha256);
    expect(backupMail.html).toContain("AES-256-GCM Password Locked");

    const syncMail = buildBackupArchiveSyncEmail({
      recipientName: "Admin",
      encrypted: true,
      totalBytes: 15360,
      items: [
        {
          capturedAt: depDate,
          title: "Auto Daily Backup — 02 Dec 2026",
          filename: "jomajatra-full-backup-2026-12-02.jjbackup.json.gz",
          sizeBytes: 6415,
        },
      ],
    });
    expect(syncMail.subject).toContain("Saved Backups Sync");
    expect(syncMail.subject).toContain("[Locked]");
    expect(syncMail.html).toContain("jomajatra-full-backup-2026-12-02.jjbackup.json.gz");

    // Ensure cron deployment-hash origins never leak into email logo/action URLs
    const prevProdUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    const prevVercelUrl = process.env.VERCEL_URL;
    try {
      process.env.VERCEL_PROJECT_PRODUCTION_URL = "joma-jatra.vercel.app";
      process.env.VERCEL_URL = "joma-jatra-abc123456-team.vercel.app";
      expect(
        getAppBaseUrl("https://joma-jatra-abc123456-team.vercel.app"),
      ).toBe("https://joma-jatra.vercel.app");
      expect(getAppBaseUrl("http://localhost:3000")).toBe(
        "https://joma-jatra.vercel.app",
      );
    } finally {
      if (prevProdUrl === undefined) {
        delete process.env.VERCEL_PROJECT_PRODUCTION_URL;
      } else {
        process.env.VERCEL_PROJECT_PRODUCTION_URL = prevProdUrl;
      }
      if (prevVercelUrl === undefined) {
        delete process.env.VERCEL_URL;
      } else {
        process.env.VERCEL_URL = prevVercelUrl;
      }
    }

    // 7. Admin member email update validation & security alert templates
    const parsedEmailUpdate = updateMemberSchema.safeParse({
      name: "Karim",
      email: "  Karim.New@JomaJatra.App ",
    });
    expect(parsedEmailUpdate.success).toBe(true);
    if (parsedEmailUpdate.success) {
      expect(parsedEmailUpdate.data.email).toBe("karim.new@jomajatra.app");
    }
    expect(
      updateMemberSchema.safeParse({ email: "not-an-email" }).success,
    ).toBe(false);

    const oldMailNotice = buildMemberEmailChangedEmail({
      memberName: "Karim",
      oldEmail: "old@jomajatra.app",
      newEmail: "new@jomajatra.app",
      changedByName: "Abu Rayhan",
      recipientType: "OLD",
    });
    expect(oldMailNotice.subject).toContain("Security Alert");
    expect(oldMailNotice.text).toContain("new@jomajatra.app");

    const newMailNotice = buildMemberEmailChangedEmail({
      memberName: "Karim",
      oldEmail: "old@jomajatra.app",
      newEmail: "new@jomajatra.app",
      changedByName: "Abu Rayhan",
      recipientType: "NEW",
    });
    expect(newMailNotice.subject).toContain("Updated");
    expect(newMailNotice.text).toContain("old@jomajatra.app");
    expect(newMailNotice.html).toContain("Email Updated");

    // 8. Bangladeshi MFS SMS parser extracts amount/TrxID/method and skips Fee & Balance
    const bkashSms = parsePaymentSms(
      "You have sent Tk 1,250.00 to 01700000001 via bKash. Fee Tk 5.00. Balance Tk 9,500.00. TrxID BK9X72KL01 at 02/12/2026 10:30.",
    );
    expect(bkashSms).toEqual({
      amount: 1250,
      trxId: "BK9X72KL01",
      method: "BKASH",
      hasAnyMatch: true,
    });

    const nagadSms = parsePaymentSms(
      "Money Sent. Fee: Tk 0.00. Balance: Tk 4,200.00. Amount: Tk 500.00 Receiver: 01800000002 TxnID: 72ab9c1d via Nagad.",
    );
    expect(nagadSms).toEqual({
      amount: 500,
      trxId: "72AB9C1D",
      method: "NAGAD",
      hasAnyMatch: true,
    });

    const rocketSms = parsePaymentSms(
      "DBBL Rocket Cash-In from A/C 01711000000 Tk 300.00 TxnId: 4590123456. Balance Tk 1,300.00.",
    );
    expect(rocketSms).toEqual({
      amount: 300,
      trxId: "4590123456",
      method: "ROCKET",
      hasAnyMatch: true,
    });

    const feeOnly = parsePaymentSms("Fee Tk 10.00 Balance Tk 500.00");
    expect(feeOnly.amount).toBeNull();

    const bankSms = parsePaymentSms(
      "BEFTN Bank Transfer Amount: BDT 2,500.00 Transaction ID: BFTN990122",
    );
    expect(bankSms).toEqual({
      amount: 2500,
      trxId: "BFTN990122",
      method: "BANK_TRANSFER",
      hasAnyMatch: true,
    });

    // 9. Phase 2 habit streaks (across year boundary) & Early Bird BDT check & Group Mission Zod
    const streakCrossYear = computeMemberHabitMetrics({
      approvedMonths: ["2026-10", "2026-11", "2026-12", "2027-01"],
      currentMonth: "2027-01",
      // 2027-01-05 22:00 BDT == 2027-01-05 16:00 UTC -> Early Bird!
      earliestCurrentMonthDepositDate: new Date("2027-01-05T16:00:00.000Z"),
    });
    expect(streakCrossYear).toEqual({
      streakMonths: 4,
      hasDepositedCurrentMonth: true,
      isEarlyBird: true,
    });

    // Grace period: member hasn't deposited yet in Feb 2027, retains 4-month streak until Feb ends
    const streakGrace = computeMemberHabitMetrics({
      approvedMonths: ["2026-10", "2026-11", "2026-12", "2027-01"],
      currentMonth: "2027-02",
    });
    expect(streakGrace).toEqual({
      streakMonths: 4,
      hasDepositedCurrentMonth: false,
      isEarlyBird: false,
    });

    // Advance deposit made in Nov for Dec also qualifies as Early Bird
    const advanceEarlyBird = computeMemberHabitMetrics({
      approvedMonths: ["2026-12"],
      currentMonth: "2026-12",
      earliestCurrentMonthDepositDate: new Date("2026-11-29T12:00:00.000Z"),
    });
    expect(advanceEarlyBird.isEarlyBird).toBe(true);

    // Day 6 BDT (2026-12-05T18:05:00Z = Dec 6, 00:05 BDT) is not Early Bird
    const lateDeposit = computeMemberHabitMetrics({
      approvedMonths: ["2026-12"],
      currentMonth: "2026-12",
      earliestCurrentMonthDepositDate: new Date("2026-12-05T18:05:00.000Z"),
    });
    expect(lateDeposit.isEarlyBird).toBe(false);

    expect(
      updateGroupMissionSchema.safeParse({
        title: "Sajek Tour Fund 2027",
        targetAmount: 50000,
        deadline: "2027-10-15",
      }).success,
    ).toBe(true);
    expect(
      updateGroupMissionSchema.safeParse({
        title: "Bad Mission",
        targetAmount: -100,
      }).success,
    ).toBe(false);

    // 10. Push & Customizable Notification validation, HMAC ack tokens & email builder
    expect(
      createNotificationCampaignSchema.safeParse({
        title: "Sajek Tour Fund Update",
        body: "We crossed 80% of our collective target!",
        style: "CELEBRATION",
        badgeText: "Milestone",
        iconEmoji: "🎉",
        clickUrl: "/dashboard",
        actions: [
          { title: "View Progress", url: "/dashboard" },
          { title: "Add Deposit", url: "/dashboard/deposits?action=new" },
        ],
        audience: "ALL_ACTIVE",
        channel: "BOTH",
      }).success,
    ).toBe(true);

    // Rejects CUSTOM_USERS without targetUserIds and blocks javascript: URLs
    expect(
      createNotificationCampaignSchema.safeParse({
        title: "Targeted Ping",
        body: "Test body",
        audience: "CUSTOM_USERS",
        targetUserIds: [],
      }).success,
    ).toBe(false);

    expect(
      createNotificationCampaignSchema.safeParse({
        title: "Bad URL Test",
        body: "Should reject javascript protocol",
        clickUrl: "javascript:alert(1)",
      }).success,
    ).toBe(false);

    // Reject protocol-relative open redirects and require targetUserId on SINGLE_USER
    expect(
      createNotificationCampaignSchema.safeParse({
        title: "Open Redirect Test",
        body: "Should reject //evil.com",
        clickUrl: "//evil.com",
      }).success,
    ).toBe(false);
    expect(
      updateNotificationCampaignSchema.safeParse({
        resendMode: "SINGLE_USER",
      }).success,
    ).toBe(false);
    expect(
      updateNotificationCampaignSchema.safeParse({
        audience: "CUSTOM_USERS",
        targetUserIds: [],
      }).success,
    ).toBe(false);

    expect(
      updateAutoRulesSchema.safeParse({
        rules: [
          {
            key: "DEPOSIT_SUBMITTED",
            label: "New Deposit Request",
            description: "Fires on pending deposit",
            enabled: true,
            titleTemplate: "Deposit {amount} BDT",
            bodyTemplate: "{name} submitted {amount} BDT for {month}",
          },
        ],
      }).success,
    ).toBe(true);

    const token = signNotificationAckToken("camp123", "user456");
    expect(verifyNotificationAckToken("camp123", "user456", token)).toBe(true);
    expect(verifyNotificationAckToken("camp123", "otherUser", token)).toBe(
      false,
    );
    expect(verifyNotificationAckToken("camp123", "user456", "tampered")).toBe(
      false,
    );
    // Multi-byte UTF-8 64-char token must safely return false instead of throwing RangeError
    expect(
      verifyNotificationAckToken("camp123", "user456", "é".repeat(64)),
    ).toBe(false);

    const customEmail = buildCustomNotificationEmail({
      recipientName: "Tariq",
      title: "Deposit Reminder",
      body: "Please submit before Friday.",
      style: "NUDGE",
      badgeText: "Due Soon",
      iconEmoji: "⏰",
      imageUrl: "/joma-jatra.png",
      actions: [{ title: "Pay Now", url: "/dashboard/deposits?action=new" }],
      senderName: "Rayhan",
      appBaseUrl: "https://joma-jatra.vercel.app",
    });
    expect(customEmail.subject).toContain("Deposit Reminder");
    expect(customEmail.html).toContain("Due Soon");
    expect(customEmail.html).toContain(
      "https://joma-jatra.vercel.app/joma-jatra.png",
    );
    expect(customEmail.html).toContain(
      "https://joma-jatra.vercel.app/dashboard/deposits?action=new",
    );
  });

  it("validates site configuration rules, safe fallbacks, and dynamic Early Bird cutoff", () => {
    expect(
      updateSiteConfigSchema.safeParse({
        siteName: "Bondhu Somity",
        logoUrl: "https://res.cloudinary.com/demo/image/upload/v1/logo.png",
        earlyBirdCutoffDay: 10,
        quickDepositAmounts: [500, 1000, 2000],
        announcementEnabled: true,
        announcementTone: "WARNING",
        announcementText: "Submit monthly deposits by 10th.",
      }).success,
    ).toBe(true);

    // Rejects javascript: XSS brand logo URLs and empty enabled announcements
    expect(
      updateSiteConfigSchema.safeParse({
        logoUrl: "javascript:alert(1)",
      }).success,
    ).toBe(false);

    expect(
      updateSiteConfigSchema.safeParse({
        announcementEnabled: true,
        announcementText: "   ",
      }).success,
    ).toBe(false);

    // Partial PATCH enabling announcement without repeating announcementText succeeds at Zod layer
    expect(
      updateSiteConfigSchema.safeParse({
        announcementEnabled: true,
      }).success,
    ).toBe(true);

    // Falls back safely when persisted fields are empty or invalid
    const normalized = normalizeSiteConfig({
      siteName: "   ",
      logoUrl: "javascript:alert(1)",
      supportEmail: "  Admin@JomaJatra.App ",
      earlyBirdCutoffDay: 99,
      quickDepositAmounts: [200, -5, 200, 500],
    });
    expect(normalized.siteName).toBe("JomaJatra");
    expect(normalized.logoUrl).toBe("/joma-jatra.png");
    expect(normalized.supportEmail).toBe("admin@jomajatra.app");
    expect(normalized.earlyBirdCutoffDay).toBe(5);
    expect(normalized.quickDepositAmounts).toEqual([200, 500]);

    // Enforces configured Early Bird cutoff day
    const cutoffTest = computeMemberHabitMetrics({
      approvedMonths: ["2026-12"],
      currentMonth: "2026-12",
      earliestCurrentMonthDepositDate: new Date("2026-12-08T10:00:00Z"),
      earlyBirdCutoffDay: 10,
    });
    expect(cutoffTest.isEarlyBird).toBe(true);

    const strictCutoff = computeMemberHabitMetrics({
      approvedMonths: ["2026-12"],
      currentMonth: "2026-12",
      earliestCurrentMonthDepositDate: new Date("2026-12-08T10:00:00Z"),
      earlyBirdCutoffDay: 5,
    });
    expect(strictCutoff.isEarlyBird).toBe(false);
  });

  it("applies custom site branding cleanly to email templates and preserves systemSettings in backups", async () => {
    const mongooseMod = await import("mongoose");
    const sampleMail = buildBackupSnapshotEmail({
      recipientName: "Karim",
      triggerLabel: "Manual Snapshot",
      filename: "snapshot.json.gz",
      checksumSha256: "abc123def456",
      compressedBytes: 4096,
      counts: { users: 3, paymentAccounts: 2, deposits: 5, depositReturns: 1 },
      capturedAt: new Date("2026-12-04T10:00:00Z"),
      appBaseUrl: "https://joma-jatra.vercel.app",
    });

    const branded = applySiteBrandingToEmail(sampleMail, {
      siteName: "Bondhu & Sons",
      logoUrl: "https://res.cloudinary.com/demo/image/upload/v1/brand-wide.png",
    });
    expect(branded.subject).toContain("Bondhu & Sons");
    expect(branded.subject).not.toContain("JomaJatra");
    expect(branded.text).toContain("Bondhu & Sons");
    expect(branded.text).toContain("https://joma-jatra.vercel.app/dashboard/system");
    expect(branded.html).toContain("Bondhu &amp; Sons");
    expect(branded.html).toContain(
      "https://res.cloudinary.com/demo/image/upload/v1/brand-wide.png",
    );
    expect(branded.html).not.toContain("/joma-jatra.png");

    // Verify default siteConfig leaves email unchanged
    const unbranded = applySiteBrandingToEmail(sampleMail, {
      siteName: "JomaJatra",
      logoUrl: "/joma-jatra.png",
    });
    expect(unbranded.subject).toBe(sampleMail.subject);
    expect(unbranded.html).toBe(sampleMail.html);

    // Verify SystemSettings (siteConfig + dates) roundtrip cleanly in plain & encrypted backups
    const oid = new mongooseMod.default.Types.ObjectId();
    const missionDeadline = new Date("2027-06-30T00:00:00.000Z");
    const rawCollections = {
      users: [
        {
          _id: oid,
          name: "Abu Rayhan",
          email: "rayhan@jomajatra.app",
          password: "$2b$10$hashedpasswordplaceholder",
          role: "ADMIN",
          status: "ACTIVE",
          isDeleted: false,
        },
      ],
      paymentAccounts: [],
      deposits: [],
      depositReturns: [],
      accountTransfers: [],
      accountCharges: [],
      chargeAllocations: [],
      monthlyTargets: [],
      activityLogs: [],
    };
    const rawSettings = {
      key: "backup_policy",
      groupMissionTitle: "Annual Fund",
      groupMissionTargetAmount: 500000,
      groupMissionDeadline: missionDeadline,
      siteConfig: {
        siteName: "Bondhu Somity",
        shortName: "Bondhu",
        supportEmail: "help@bondhu.org",
      },
    };

    const plainWithSettings = buildBackupEnvelope({
      rawCollections,
      systemSettings: rawSettings,
      exportedBy: { id: oid.toString(), name: "Abu Rayhan" },
      includeCredentials: true,
    });
    const parsedPlainWithSettings = parseAndValidateBackupEnvelope(
      JSON.stringify(plainWithSettings.envelope),
    );
    expect(parsedPlainWithSettings.systemSettings?.groupMissionDeadline).toBeInstanceOf(
      Date,
    );
    expect(
      (
        parsedPlainWithSettings.systemSettings?.siteConfig as {
          siteName?: string;
        }
      )?.siteName,
    ).toBe("Bondhu Somity");

    const encryptedWithSettings = buildBackupEnvelope({
      rawCollections,
      systemSettings: rawSettings,
      exportedBy: { id: oid.toString(), name: "Abu Rayhan" },
      includeCredentials: true,
      passphrase: "BackupSecret!2026",
    });
    const parsedEncWithSettings = parseAndValidateBackupEnvelope(
      JSON.stringify(encryptedWithSettings.envelope),
      "BackupSecret!2026",
    );
    expect(parsedEncWithSettings.systemSettings?.groupMissionTitle).toBe(
      "Annual Fund",
    );

    // PWA icon resolution: default icons, Cloudinary 192/512/180 PNG transforms, and custom fallback
    const defaultIcons = resolvePwaIconSet("/joma-jatra-icononly.png");
    expect(defaultIcons.hasCustomIcon).toBe(false);
    expect(defaultIcons.icon192.url).toBe("/icons/icon-192x192.png");
    expect(defaultIcons.icon512.url).toBe("/icons/icon-512x512.png");

    const cldIcons = resolvePwaIconSet(
      "https://res.cloudinary.com/demo/image/upload/v123/icon.webp",
    );
    expect(cldIcons.hasCustomIcon).toBe(true);
    expect(cldIcons.isCloudinary).toBe(true);
    expect(cldIcons.icon192.url).toBe(
      "https://res.cloudinary.com/demo/image/upload/c_pad,w_192,h_192,f_png/v123/icon.webp",
    );
    expect(cldIcons.icon512.url).toBe(
      "https://res.cloudinary.com/demo/image/upload/c_pad,w_512,h_512,f_png/v123/icon.webp",
    );
    expect(cldIcons.appleTouch.url).toBe(
      "https://res.cloudinary.com/demo/image/upload/c_pad,w_180,h_180,b_rgb:f6faf7,f_png/v123/icon.webp",
    );

    const extIcons = resolvePwaIconSet("https://cdn.example.com/app-icon.png");
    expect(extIcons.hasCustomIcon).toBe(true);
    expect(extIcons.isCloudinary).toBe(false);
    expect(extIcons.icon192).toEqual({
      url: "https://cdn.example.com/app-icon.png",
      sizes: "any",
      type: "image/png",
    });
  });

  it("generates canonical immutable receipt numbers and syncs email templates", () => {
    const sampleId = "6b04190166c353cb8a822ff1";
    const lateUtcDate = new Date("2026-11-30T19:30:00Z"); // 2026-12-01 01:30 AM in Asia/Dhaka

    expect(
      buildCanonicalReceiptNo({
        prefix: "DEP",
        date: lateUtcDate,
        id: sampleId,
      }),
    ).toBe("DEP-20261201-822FF1");

    expect(
      resolveDepositReceiptNo({
        id: sampleId,
        depositDate: lateUtcDate,
        status: "PENDING",
      }),
    ).toBeNull();

    expect(
      resolveDepositReceiptNo({
        id: sampleId,
        depositDate: lateUtcDate,
        status: "APPROVED",
      }),
    ).toBe("DEP-20261201-822FF1");

    expect(
      resolveDepositReceiptNo({
        id: sampleId,
        receiptNo: "dep-20261123-custom",
        depositDate: lateUtcDate,
        status: "APPROVED",
      }),
    ).toBe("DEP-20261123-CUSTOM");

    expect(
      resolveReturnReceiptNo({
        id: sampleId,
        returnDate: lateUtcDate,
        returnType: "DONATED_WAIVER",
        status: "APPROVED",
      }),
    ).toBe("WAV-20261201-822FF1");

    expect(
      resolveReturnReceiptNo({
        id: sampleId,
        returnDate: lateUtcDate,
        returnType: "PARTIAL",
        status: "APPROVED",
      }),
    ).toBe("PAY-20261201-822FF1");

    const depMail = buildDepositReceiptEmail({
      memberName: "Rahim Uddin",
      status: "APPROVED",
      amount: 1500,
      month: "2026-12",
      depositDate: lateUtcDate,
      paymentMethod: "CASH",
      paymentAccountName: "Group Cash",
      receiptNo: "DEP-20261201-822FF1",
      reviewedByName: "Abu Rayhan",
      newNetBalance: 5500,
    });
    expect(depMail.subject).toContain("DEP-20261201-822FF1");
    expect(depMail.html).toContain("DEP-20261201-822FF1");
    expect(depMail.text).toContain("DEP-20261201-822FF1");

    const retMail = buildReturnReceiptEmail({
      memberName: "Rahim Uddin",
      status: "APPROVED",
      amount: 1000,
      payoutFee: 15,
      returnType: "PARTIAL",
      returnDate: lateUtcDate,
      paymentAccountName: "bKash Main",
      paymentMethod: "BKASH",
      recipientAccount: "01711111111",
      receiptNo: "PAY-20261201-822FF1",
      reviewedByName: "Abu Rayhan",
      newNetBalance: 4500,
    });
    expect(retMail.subject).toContain("PAY-20261201-822FF1");
    expect(retMail.html).toContain("PAY-20261201-822FF1");
    expect(retMail.text).toContain("PAY-20261201-822FF1");

    // Legacy canonical receipt search matches date range, returnType guard, and _id suffix cleanly
    const depSearchConds = buildLegacyReceiptSearchConditions(
      "dep-20261123-822ff1",
      "DEPOSIT",
    );
    expect(depSearchConds).toHaveLength(1);
    expect(depSearchConds[0].status).toBe("APPROVED");
    expect("depositDate" in depSearchConds[0]).toBe(true);
    expect(
      buildLegacyReceiptSearchConditions("PAY-20261123-822FF1", "DEPOSIT"),
    ).toEqual([]);
    const wavSearchConds = buildLegacyReceiptSearchConditions(
      "WAV-20261123-823001",
      "RETURN",
    );
    expect(wavSearchConds).toHaveLength(1);
    expect(wavSearchConds[0].returnType).toBe("DONATED_WAIVER");
  });

  it("computes private what-if savings projections, boost savings, and target completion accurately", () => {
    const refDate = new Date("2026-11-30T19:30:00Z"); // 2026-12-01 in Asia/Dhaka

    const proj = computeSavingsProjection({
      currentBalance: 10000,
      monthlyAmount: 2000,
      horizonMonths: 12,
      boostMonthlyAmount: 500,
      targetAmount: 50000,
      referenceDate: refDate,
    });

    expect(proj.futureContributions).toBe(24000);
    expect(proj.projectedBalance).toBe(34000);
    expect(proj.projectedMonthLabel).toBe("Dec 2027");
    expect(proj.boostedProjectedBalance).toBe(40000);
    expect(proj.boostExtraGain).toBe(6000);
    expect(proj.monthsToTarget).toBe(20); // (50000 - 10000) / 2000 = 20
    expect(proj.estimatedTargetMonthLabel).toBe("Aug 2028");
    expect(proj.boostedMonthsToTarget).toBe(16); // (50000 - 10000) / 2500 = 16
    expect(proj.monthsSavedWithBoost).toBe(4);
    expect(proj.targetAlreadyReached).toBe(false);
    expect(proj.series[0]?.label).toBe("Now");
    expect(proj.series[proj.series.length - 1]?.balance).toBe(34000);
    expect(proj.series[proj.series.length - 1]?.boostedBalance).toBe(40000);

    // Target already reached & zero monthly rate edge cases
    const reached = computeSavingsProjection({
      currentBalance: 60000,
      monthlyAmount: 0,
      horizonMonths: 12,
      targetAmount: 50000,
    });
    expect(reached.targetAlreadyReached).toBe(true);
    expect(reached.monthsToTarget).toBeNull();

    const stalled = computeSavingsProjection({
      currentBalance: -500,
      monthlyAmount: 0,
      horizonMonths: 6,
      targetAmount: 10000,
    });
    expect(stalled.startingBalance).toBe(0);
    expect(stalled.monthsToTarget).toBeNull();
  });

  it("resolves dynamic client, Vercel, and MongoDB server topology accurately across environments", () => {
    const coLocatedHeaders = new Headers({
      "x-vercel-ip-city": "Dhaka",
      "x-vercel-ip-country": "BD",
      "x-vercel-id": "dac1::bom1::12345-abc",
    });

    const prodTopology = resolveRuntimeTopology({
      headers: coLocatedHeaders,
      env: { VERCEL: "1", VERCEL_ENV: "production", VERCEL_REGION: "bom1" },
      helloDoc: {
        isWritablePrimary: true,
        hosts: ["n1:27017", "n2:27017", "n3:27017"],
        tags: { provider: "AWS", region: "AP_SOUTH_1" },
      },
      maskedHost: "***@cluster0.pw1gp.mongodb.net",
    });

    expect(prodTopology.client.label).toBe("Dhaka, BD");
    expect(prodTopology.client.edgePop).toBe("dac1");
    expect(prodTopology.appServer.platform).toBe("Vercel");
    expect(prodTopology.appServer.regionCode).toBe("bom1");
    expect(prodTopology.appServer.fluidCompute).toBe(true);
    expect(prodTopology.database.provider).toBe("AWS");
    expect(prodTopology.database.regionCode).toBe("ap-south-1");
    expect(prodTopology.database.nodesCount).toBe(3);
    expect(prodTopology.coLocated).toBe(true);

    const crossRegion = resolveRuntimeTopology({
      headers: new Headers({ host: "joma-jatra.vercel.app" }),
      env: { VERCEL: "1", VERCEL_ENV: "production", VERCEL_REGION: "iad1" },
      helloDoc: {
        isWritablePrimary: true,
        hosts: ["n1:27017", "n2:27017", "n3:27017"],
        tags: { provider: "AWS", region: "AP_SOUTH_1" },
      },
      maskedHost: "***@cluster0.pw1gp.mongodb.net",
    });
    expect(crossRegion.coLocated).toBe(false);

    const localDev = resolveRuntimeTopology({
      headers: new Headers({ host: "localhost:3000" }),
      env: { NODE_ENV: "development" },
      helloDoc: {
        isWritablePrimary: true,
        hosts: ["n1:27017", "n2:27017", "n3:27017"],
      },
      maskedHost: "***@cluster0.pw1gp.mongodb.net",
    });
    expect(localDev.client.label).toBe("Local Browser (localhost)");
    expect(localDev.appServer.platform).toBe("Local Node.js");
    expect(localDev.database.regionLabel).toBe("Replica Set (3 nodes)");
    expect(localDev.coLocated).toBeNull();
  });

  it("generates and verifies tamper-proof cryptographic seals for receipts and PDF statements", () => {
    const depInput = {
      kind: "DEPOSIT" as const,
      receiptNo: "DEP-20261206-8A2F9C",
      amount: 2500,
      payoutFee: 0,
      date: new Date("2026-12-06T08:00:00Z"),
      memberId: "6753000000000000008a2f9c",
    };

    const sig = signReceiptVerification(depInput);
    expect(sig).toMatch(/^[A-F0-9]{16}$/);
    expect(verifyReceiptSignature(depInput, sig)).toBe(true);

    // Tampering with amount, memberId, date, receiptNo, or seal breaks verification
    expect(verifyReceiptSignature({ ...depInput, amount: 2501 }, sig)).toBe(false);
    expect(verifyReceiptSignature({ ...depInput, memberId: "6753000000000000008a2f9d" }, sig)).toBe(false);
    expect(verifyReceiptSignature({ ...depInput, receiptNo: "DEP-20261207-8A2F9C" }, sig)).toBe(false);
    expect(verifyReceiptSignature(depInput, "0000000000000000")).toBe(false);
    expect(verifyReceiptSignature(depInput, "SHORT")).toBe(false);

    // Statement tokens (Member & Monthly)
    const memberStmtToken = signMemberStatementToken({
      memberId: "6753000000000000008a2f9c",
      memberName: "Abu Rayhan",
      totalDeposited: 12000,
      totalReturned: 2000,
      totalCharges: 150,
      netBalance: 9850,
      issuedAt: "2026-12-06T10:00:00.000Z",
    });

    const verifiedMemberStmt = verifyStatementToken(memberStmtToken);
    expect(verifiedMemberStmt.ok).toBe(true);
    if (verifiedMemberStmt.ok && verifiedMemberStmt.payload.k === "MS") {
      expect(verifiedMemberStmt.payload.mn).toBe("Abu Rayhan");
      expect(verifiedMemberStmt.payload.nb).toBe(9850);
      expect(extractStatementSealShort(memberStmtToken)).toBe(verifiedMemberStmt.seal);
    }

    const monthlyStmtToken = signMonthlyStatementToken({
      yearLabel: "2026",
      includeInactive: false,
      memberCount: 4,
      totalDeposited: 50000,
      totalReturned: 5000,
      totalCharges: 200,
      netBalance: 44800,
      issuedAt: "2026-12-06T10:00:00.000Z",
    });
    const verifiedMonthlyStmt = verifyStatementToken(monthlyStmtToken);
    expect(verifiedMonthlyStmt.ok).toBe(true);
    if (verifiedMonthlyStmt.ok && verifiedMonthlyStmt.payload.k === "MY") {
      expect(verifiedMonthlyStmt.payload.yr).toBe("2026");
      expect(verifiedMonthlyStmt.payload.mc).toBe(4);
      expect(verifiedMonthlyStmt.payload.nb).toBe(44800);
    }

    // Tampered payload or seal fails verification
    const [b64Part, sealPart] = memberStmtToken.split(".");
    const mutatedJson = JSON.stringify({
      v: 1,
      k: "MS",
      mid: "6753000000000000008a2f9c",
      mn: "Abu Rayhan",
      dp: 999999,
      rt: 0,
      ch: 0,
      nb: 999999,
      ts: "2026-12-06T10:00:00.000Z",
    });
    const tamperedPayloadToken = `${Buffer.from(mutatedJson).toString("base64url")}.${sealPart}`;
    expect(verifyStatementToken(tamperedPayloadToken)).toEqual({
      ok: false,
      reason: "TAMPERED_SIGNATURE",
    });
    expect(verifyStatementToken(`${b64Part}.FFFFFFFFFFFFFFFF`)).toEqual({
      ok: false,
      reason: "TAMPERED_SIGNATURE",
    });
    expect(verifyStatementToken("invalid-token")).toEqual({
      ok: false,
      reason: "INVALID_FORMAT",
    });

    // Public receipt helpers & privacy masking
    expect(isValidCanonicalReceiptRef("dep-20261206-8a2f9c")).toBe(true);
    expect(isValidCanonicalReceiptRef("WAV-20261206-0000AA")).toBe(true);
    expect(isValidCanonicalReceiptRef("DEP-2026-123456")).toBe(false);
    expect(buildReceiptVerifyPath("dep-20261206-8a2f9c", sig)).toBe(
      `/verify?ref=DEP-20261206-8A2F9C&sig=${sig}`,
    );
    expect(buildStatementVerifyPath(memberStmtToken)).toBe(
      `/verify?stmt=${encodeURIComponent(memberStmtToken)}`,
    );
    expect(maskHolderName("Abu Rayhan")).toBe("Ab** Ra****");
    expect(maskHolderName("Ali")).toBe("Al**");

    // Receipt emails include verification seal and /verify link
    const mailWithSeal = buildDepositReceiptEmail({
      memberName: "Rahim Uddin",
      status: "APPROVED",
      amount: 2500,
      month: "2026-12",
      depositDate: depInput.date,
      paymentMethod: "BKASH",
      paymentAccountName: "bKash Main",
      receiptNo: depInput.receiptNo,
      verificationSig: sig,
      reviewedByName: "Abu Rayhan",
    });
    expect(mailWithSeal.html).toContain(sig);
    expect(mailWithSeal.html).toContain(`/verify?ref=${depInput.receiptNo}`);
    expect(mailWithSeal.text).toContain(`Security Seal: ${sig}`);
  });

  it("validates batchReviewDepositsSchema and Asia/Dhaka date-range filter boundaries", () => {
    expect(
      batchReviewDepositsSchema.safeParse({
        ids: [],
        status: "APPROVED",
      }).success,
    ).toBe(false);

    expect(
      batchReviewDepositsSchema.safeParse({
        ids: ["dep1", "dep2"],
        status: "APPROVED",
      }).success,
    ).toBe(true);

    const range = buildDhakaDateRangeFilter("2026-12-01", "2026-12-07");
    expect(range?.$gte?.toISOString()).toBe("2026-11-30T18:00:00.000Z");
    expect(range?.$lte?.toISOString()).toBe("2026-12-07T17:59:59.999Z");

    expect(() =>
      buildDhakaDateRangeFilter("2026-12-10", "2026-12-05"),
    ).toThrow(/Start date/);

    // Portrait & Landscape PDF columns keep strict separation left of right-aligned amount
    const portraitCols = computeLedgerPdfColumns({
      marginX: 36,
      rightEdge: 559.28,
      isLandscape: false,
      includeRef: true,
      includeReview: true,
    });
    expect(
      portraitCols.colReviewerX + portraitCols.reviewerWidth,
    ).toBeLessThan(portraitCols.colAmountRightX - 75);

    const landscapeCols = computeLedgerPdfColumns({
      marginX: 36,
      rightEdge: 805.89,
      isLandscape: true,
      includeRef: true,
      includeReview: true,
    });
    expect(
      landscapeCols.colReviewerX + landscapeCols.reviewerWidth,
    ).toBeLessThan(landscapeCols.colAmountRightX - 75);
  });
});
