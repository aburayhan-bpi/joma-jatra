import {
  buildLegacyReceiptSearchConditions,
  isValidCanonicalReceiptRef,
  maskHolderName,
  resolveDepositReceiptNo,
  resolveReturnReceiptNo,
} from "@/lib/receipt";
import { badRequest } from "@/server/core/app-error";
import { connectDB } from "@/server/core/db";
import { getMonthlyMatrix } from "@/server/modules/dashboard/dashboard.service";
import { DepositModel } from "@/server/modules/deposits/deposit.model";
import { UserModel } from "@/server/modules/members/user.model";
import { DepositReturnModel } from "@/server/modules/returns/deposit-return.model";
import { getMemberBalance } from "@/server/shared/accounting.service";
import { roundMoney, toObjectId } from "@/server/shared/normalize";
import {
  type ReceiptKind,
  verifyReceiptSignature,
  verifyStatementToken,
} from "@/server/shared/verification-seal";
import type {
  IVerifyReceiptResult,
  IVerifyStatementResult,
} from "@/types/global";
import { getPaymentMethodLabel } from "@/utils/formatMoney";

type PopulatedMember = {
  _id: { toString(): string };
  name?: string;
} | null;

type PopulatedReviewer = {
  name?: string;
  role?: string;
} | null;

function formatTypeLabel(
  kind: ReceiptKind,
  returnType?: string | null,
): string {
  if (kind === "DEPOSIT") return "Verified Deposit Receipt";
  if (kind === "WAIVER") return "Donated Waiver Voucher";
  return returnType === "FULL_SETTLEMENT"
    ? "Full Settlement Payout"
    : "Partial Return Payout";
}

function toIsoOrNull(value?: Date | string | null): string | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function buildTamperedReceiptResponse(receiptNo: string): IVerifyReceiptResult {
  return {
    kind: "RECEIPT",
    verified: false,
    verdict: "TAMPERED_SEAL",
    receiptNo,
    sealMatched: false,
    record: null,
  };
}

/**
 * Verifies a signed PDF statement snapshot token against cryptographic HMAC-SHA256
 * integrity and enriches authentic snapshots with a live DB ledger comparison.
 */
async function verifyStatementProof(
  stmtToken: string,
  isAuthenticated: boolean,
): Promise<IVerifyStatementResult> {
  const verification = verifyStatementToken(stmtToken);
  if (!verification.ok) {
    return {
      kind: "STATEMENT",
      verified: false,
      verdict: "TAMPERED_SEAL",
      seal: null,
    };
  }

  const { payload, seal } = verification;
  await connectDB();

  if (payload.k === "MS") {
    let liveComparison: IVerifyStatementResult["liveComparison"] = null;
    try {
      const memberObjectId = toObjectId(payload.mid, "memberId");
      const [memberExists, liveBalance] = await Promise.all([
        UserModel.findById(memberObjectId).select("name").lean(),
        getMemberBalance(memberObjectId),
      ]);

      if (memberExists) {
        const matchesLive =
          roundMoney(liveBalance.totalDeposited) === payload.dp &&
          roundMoney(liveBalance.totalReturned) === payload.rt &&
          roundMoney(liveBalance.totalCharges) === payload.ch &&
          roundMoney(liveBalance.netBalance) === payload.nb;

        liveComparison = {
          matchesLiveLedger: matchesLive,
          ...(isAuthenticated
            ? {
                liveTotalDeposited: liveBalance.totalDeposited,
                liveTotalReturned: liveBalance.totalReturned,
                liveTotalCharges: liveBalance.totalCharges,
                liveNetBalance: liveBalance.netBalance,
              }
            : {}),
          note: matchesLive
            ? "Certified statement totals match the current live member ledger."
            : isAuthenticated
              ? "This statement was authentic when exported; newer approved transactions have since updated the live ledger."
              : "This statement was authentic when exported; newer approved transactions have updated the live ledger. Sign in as a member to view updated live balances.",
        };
      }
    } catch {
      liveComparison = null;
    }

    return {
      kind: "STATEMENT",
      verified: true,
      verdict: "VERIFIED_STATEMENT",
      seal,
      statementType: "MEMBER_STATEMENT",
      issuedAt: payload.ts,
      certifiedSummary: {
        title: payload.mn,
        subtitle: "Official Member Audit Statement Snapshot",
        totalDeposited: payload.dp,
        totalReturned: payload.rt,
        totalCharges: payload.ch,
        netBalance: payload.nb,
      },
      liveComparison,
    };
  }

  const yearFilter = payload.yr === "All" ? undefined : payload.yr;
  const liveMatrix = await getMonthlyMatrix({
    year: yearFilter,
    includeInactive: payload.inc,
  });

  const liveDeposited = roundMoney(
    liveMatrix.rows.reduce((sum, r) => sum + r.totalDeposited, 0),
  );
  const liveReturned = roundMoney(
    liveMatrix.rows.reduce((sum, r) => sum + r.totalReturned, 0),
  );
  const liveCharges = roundMoney(
    liveMatrix.rows.reduce((sum, r) => sum + (r.totalCharges || 0), 0),
  );
  const liveNet = roundMoney(
    liveMatrix.rows.reduce((sum, r) => sum + r.netBalance, 0),
  );

  const matchesLive =
    liveDeposited === payload.dp &&
    liveReturned === payload.rt &&
    liveCharges === payload.ch &&
    liveNet === payload.nb;

  return {
    kind: "STATEMENT",
    verified: true,
    verdict: "VERIFIED_STATEMENT",
    seal,
    statementType: "MONTHLY_SHEET",
    issuedAt: payload.ts,
    certifiedSummary: {
      title:
        payload.yr === "All"
          ? "All Years Group Savings Ledger"
          : `${payload.yr} Group Savings Ledger`,
      subtitle: isAuthenticated
        ? `${payload.mc} member${payload.mc === 1 ? "" : "s"} included${payload.inc ? " (including inactive/former)" : ""}`
        : "Official Group Savings Summary Snapshot",
      totalDeposited: payload.dp,
      totalReturned: payload.rt,
      totalCharges: payload.ch,
      netBalance: payload.nb,
      ...(isAuthenticated ? { memberCount: payload.mc } : {}),
    },
    liveComparison: {
      matchesLiveLedger: matchesLive,
      ...(isAuthenticated
        ? {
            liveTotalDeposited: liveDeposited,
            liveTotalReturned: liveReturned,
            liveTotalCharges: liveCharges,
            liveNetBalance: liveNet,
          }
        : {}),
      note: matchesLive
        ? "Certified group statement totals match the current live ledger."
        : isAuthenticated
          ? "This statement was authentic when exported; newer approved transactions have since updated the live ledger."
          : "This statement was authentic when exported; newer approved transactions have updated the live ledger. Sign in as a member to inspect current live totals.",
    },
  };
}

/**
 * Verifies an approved deposit, payout, or waiver receipt against live MongoDB
 * records and optional cryptographic HMAC signature while protecting PII.
 */
async function verifyReceiptProof(params: {
  rawRef: string;
  rawSig?: string;
  isAuthenticated: boolean;
}): Promise<IVerifyReceiptResult> {
  const receiptNo = params.rawRef.trim().toUpperCase();
  if (!isValidCanonicalReceiptRef(receiptNo)) {
    throw badRequest(
      "Invalid receipt reference format. Expected e.g. DEP-20261205-8A2F9C.",
    );
  }

  const candidateSig = params.rawSig?.trim().toUpperCase() || "";
  const isDeposit = receiptNo.startsWith("DEP-");

  await connectDB();

  let matched: {
    kind: ReceiptKind;
    resolvedNo: string;
    amount: number;
    payoutFee: number;
    txDate: Date | string;
    verifiedAt: Date | string | null;
    month: string | null;
    returnType?: string | null;
    paymentMethod?: string | null;
    memberId: string;
    memberName: string;
    reviewedByName: string | null;
    reviewedByRole: string | null;
  } | null = null;

  if (isDeposit) {
    const legacyConditions = buildLegacyReceiptSearchConditions(
      receiptNo,
      "DEPOSIT",
    );
    const deposit = await DepositModel.findOne({
      status: "APPROVED",
      isDeleted: false,
      $or: [{ receiptNo }, ...legacyConditions],
    })
      .select(
        "receiptNo status amount depositDate month paymentMethod memberId reviewedBy reviewedAt createdAt",
      )
      .populate("memberId", "name")
      .populate("reviewedBy", "name role")
      .lean();

    if (deposit) {
      const member = deposit.memberId as unknown as PopulatedMember;
      const reviewer = deposit.reviewedBy as unknown as PopulatedReviewer;
      const resolvedNo = resolveDepositReceiptNo(deposit) || receiptNo;
      if (resolvedNo === receiptNo && member?._id) {
        matched = {
          kind: "DEPOSIT",
          resolvedNo,
          amount: roundMoney(deposit.amount),
          payoutFee: 0,
          txDate: deposit.depositDate,
          verifiedAt: deposit.reviewedAt || deposit.createdAt || null,
          month: deposit.month || null,
          paymentMethod: deposit.paymentMethod || null,
          memberId: member._id.toString(),
          memberName: member.name || "Member",
          reviewedByName: reviewer?.name || null,
          reviewedByRole: reviewer?.role || null,
        };
      }
    }
  } else {
    const legacyConditions = buildLegacyReceiptSearchConditions(
      receiptNo,
      "RETURN",
    );
    const ret = await DepositReturnModel.findOne({
      status: "APPROVED",
      isDeleted: false,
      $or: [{ receiptNo }, ...legacyConditions],
    })
      .select(
        "receiptNo status amount payoutFee returnDate returnType paymentMethod memberId reviewedBy reviewedAt createdAt",
      )
      .populate("memberId", "name")
      .populate("reviewedBy", "name role")
      .lean();

    if (ret) {
      const member = ret.memberId as unknown as PopulatedMember;
      const reviewer = ret.reviewedBy as unknown as PopulatedReviewer;
      const resolvedNo = resolveReturnReceiptNo(ret) || receiptNo;
      if (resolvedNo === receiptNo && member?._id) {
        const kind: ReceiptKind =
          ret.returnType === "DONATED_WAIVER" ? "WAIVER" : "RETURN";
        matched = {
          kind,
          resolvedNo,
          amount: roundMoney(ret.amount),
          payoutFee:
            kind === "WAIVER" ? 0 : roundMoney(ret.payoutFee || 0),
          txDate: ret.returnDate,
          verifiedAt: ret.reviewedAt || ret.createdAt || null,
          month: null,
          returnType: ret.returnType,
          paymentMethod: ret.paymentMethod || null,
          memberId: member._id.toString(),
          memberName: member.name || "Member",
          reviewedByName: reviewer?.name || null,
          reviewedByRole: reviewer?.role || null,
        };
      }
    }
  }

  if (!matched) {
    // Reject tampered signatures uniformly without revealing existence nuances
    if (candidateSig) {
      return buildTamperedReceiptResponse(receiptNo);
    }
    return {
      kind: "RECEIPT",
      verified: false,
      verdict: "NOT_FOUND",
      receiptNo,
      sealMatched: null,
      record: null,
    };
  }

  if (candidateSig) {
    const validSig = verifyReceiptSignature(
      {
        kind: matched.kind,
        receiptNo: matched.resolvedNo,
        amount: matched.amount,
        payoutFee: matched.payoutFee,
        date: matched.txDate,
        memberId: matched.memberId,
      },
      candidateSig,
    );

    if (!validSig) {
      // Never leak record details when a presented security seal does not match
      return buildTamperedReceiptResponse(matched.resolvedNo);
    }
  }

  const revealUnmasked = Boolean(candidateSig) || params.isAuthenticated;
  const netAmount =
    matched.kind === "RETURN"
      ? roundMoney(Math.max(0, matched.amount - matched.payoutFee))
      : matched.amount;

  return {
    kind: "RECEIPT",
    verified: true,
    verdict: candidateSig
      ? "VERIFIED_SEALED"
      : params.isAuthenticated
        ? "LEDGER_MATCH"
        : "LEDGER_MATCH_MASKED",
    receiptNo: matched.resolvedNo,
    sealMatched: candidateSig ? true : null,
    privacyMasked: !revealUnmasked,
    record: {
      type: matched.kind,
      typeLabel: formatTypeLabel(matched.kind, matched.returnType),
      memberName: revealUnmasked
        ? matched.memberName
        : maskHolderName(matched.memberName),
      amount: matched.amount,
      payoutFee: matched.payoutFee,
      netAmount,
      transactionDate:
        toIsoOrNull(matched.txDate) || new Date(matched.txDate).toISOString(),
      verifiedAt: toIsoOrNull(matched.verifiedAt),
      month: matched.month,
      paymentMethodLabel: matched.paymentMethod
        ? getPaymentMethodLabel(matched.paymentMethod)
        : matched.kind === "WAIVER"
          ? "Ledger Waiver"
          : null,
      verifiedByName: params.isAuthenticated ? matched.reviewedByName : null,
      verifiedByRole: matched.reviewedByRole,
    },
  };
}

/**
 * Public entry point used by `/api/v1/verify` to validate either a receipt/voucher
 * reference (with optional HMAC seal) or a signed PDF statement snapshot token.
 */
export async function verifyPublicProof(params: {
  ref?: string | null;
  sig?: string | null;
  stmt?: string | null;
  isAuthenticated: boolean;
}) {
  const cleanStmt = params.stmt?.trim();
  if (cleanStmt) {
    return verifyStatementProof(cleanStmt, params.isAuthenticated);
  }

  const cleanRef = params.ref?.trim();
  if (cleanRef) {
    return verifyReceiptProof({
      rawRef: cleanRef,
      rawSig: params.sig || undefined,
      isAuthenticated: params.isAuthenticated,
    });
  }

  throw badRequest(
    "Provide either a receipt reference (`ref`) or a statement token (`stmt`) to verify.",
  );
}
