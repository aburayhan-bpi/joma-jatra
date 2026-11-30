import {
  EntrySource,
  ReturnType,
  TransactionStatus,
  UserRole,
} from "@/types/backend";

export interface DepositCreationPolicy {
  canAutoApprove: boolean;
  canCustomDate: boolean;
  status: TransactionStatus;
  entrySource: EntrySource;
}

export interface ReturnCreationPolicy {
  canAutoApprove: boolean;
  canCustomDate: boolean;
  canChooseWaiver: boolean;
  status: TransactionStatus;
  entrySource: EntrySource;
}

export interface ReviewDecisionPermission {
  allowed: boolean;
  reason?: string;
}

/**
 * Determines whether a new deposit entry auto-approves immediately or enters the PENDING queue.
 * - ADMIN: auto-approves other members' entries (or self-entry if no active Cashier exists);
 *   self-entries remain PENDING when an active Cashier exists (Maker-Checker fairness).
 * - CASHIER: auto-approves other members' entries; self-entries stay PENDING for Admin review.
 * - MEMBER: always PENDING.
 */
export function resolveDepositCreationPolicy(params: {
  actorRole: UserRole;
  isSelfEntry: boolean;
  hasActiveCashier: boolean;
}): DepositCreationPolicy {
  const { actorRole, isSelfEntry, hasActiveCashier } = params;

  if (actorRole === "ADMIN") {
    if (isSelfEntry && hasActiveCashier) {
      return {
        canAutoApprove: false,
        canCustomDate: false,
        status: "PENDING",
        entrySource: "MEMBER_REQUEST",
      };
    }

    return {
      canAutoApprove: true,
      canCustomDate: true,
      status: "APPROVED",
      entrySource: "ADMIN_MANUAL",
    };
  }

  if (actorRole === "CASHIER" && !isSelfEntry) {
    return {
      canAutoApprove: true,
      canCustomDate: true,
      status: "APPROVED",
      entrySource: "CASHIER_MANUAL",
    };
  }

  return {
    canAutoApprove: false,
    canCustomDate: false,
    status: "PENDING",
    entrySource: "MEMBER_REQUEST",
  };
}

/**
 * Enforces anti-self-approval on PENDING deposit review for both Cashiers and Admins (when an active Cashier exists).
 */
export function evaluateDepositReviewPermission(params: {
  actorRole: UserRole;
  actorId: string;
  targetMemberId: string;
  hasActiveCashier: boolean;
}): ReviewDecisionPermission {
  const { actorRole, actorId, targetMemberId, hasActiveCashier } = params;

  if (actorRole !== "ADMIN" && actorRole !== "CASHIER") {
    return {
      allowed: false,
      reason: "Only Admins or Cashiers can review deposit requests.",
    };
  }

  const isOwn = Boolean(targetMemberId) && targetMemberId === actorId;

  if (actorRole === "CASHIER" && isOwn) {
    return {
      allowed: false,
      reason:
        "Cashiers cannot approve or reject their own deposits. Please ask an Admin.",
    };
  }

  if (actorRole === "ADMIN" && isOwn && hasActiveCashier) {
    return {
      allowed: false,
      reason:
        "When an active Cashier is present, Admins cannot approve or reject their own deposits. Please ask the Cashier to verify.",
    };
  }

  return { allowed: true };
}

/**
 * Determines whether a new return entry auto-approves immediately or enters PENDING for Cashier disbursement (Option A2):
 * - DONATED_WAIVER (non-cash ledger waiver) by ADMIN or CASHIER (for another member) processes immediately.
 * - Cash/wallet returns created by ADMIN remain PENDING when an active Cashier exists so Cashier approves upon actual payout.
 * - Solo ADMIN fallback (no active Cashier) allows immediate Admin payout to prevent deadlocks.
 * - CASHIER auto-approves payouts for other members, while self-returns stay PENDING for Admin review.
 */
export function resolveReturnCreationPolicy(params: {
  actorRole: UserRole;
  isSelfEntry: boolean;
  hasActiveCashier: boolean;
  requestedReturnType?: ReturnType;
}): ReturnCreationPolicy {
  const { actorRole, isSelfEntry, hasActiveCashier, requestedReturnType } =
    params;

  const isCashierOther = actorRole === "CASHIER" && !isSelfEntry;
  const canChooseWaiver = actorRole === "ADMIN" || isCashierOther;
  const isWaiver = requestedReturnType === "DONATED_WAIVER" && canChooseWaiver;

  if (actorRole === "ADMIN") {
    if (isWaiver || !hasActiveCashier) {
      return {
        canAutoApprove: true,
        canCustomDate: true,
        canChooseWaiver: true,
        status: "APPROVED",
        entrySource: "ADMIN_MANUAL",
      };
    }

    return {
      canAutoApprove: false,
      canCustomDate: false,
      canChooseWaiver: true,
      status: "PENDING",
      entrySource: isSelfEntry ? "MEMBER_REQUEST" : "ADMIN_MANUAL",
    };
  }

  if (isCashierOther) {
    return {
      canAutoApprove: true,
      canCustomDate: true,
      canChooseWaiver: true,
      status: "APPROVED",
      entrySource: "CASHIER_MANUAL",
    };
  }

  return {
    canAutoApprove: false,
    canCustomDate: false,
    canChooseWaiver: false,
    status: "PENDING",
    entrySource: "MEMBER_REQUEST",
  };
}

/**
 * Enforces Option A2 Strict Cashier Custody & anti-self-approval on PENDING return reviews:
 * - No self-approval by Cashier (always) or Admin (when an active Cashier exists).
 * - When an active Cashier exists, non-waiver cash/wallet returns must be approved/disbursed by Cashier,
 *   except when the target member IS a Cashier (Admin reviews Cashier's self-request to avoid deadlocks).
 */
export function evaluateReturnReviewPermission(params: {
  actorRole: UserRole;
  actorId: string;
  targetMemberId: string;
  targetMemberRole?: UserRole;
  returnType: ReturnType;
  hasActiveCashier: boolean;
}): ReviewDecisionPermission {
  const {
    actorRole,
    actorId,
    targetMemberId,
    targetMemberRole,
    returnType,
    hasActiveCashier,
  } = params;

  if (actorRole !== "ADMIN" && actorRole !== "CASHIER") {
    return {
      allowed: false,
      reason: "Only Admins or Cashiers can review return requests.",
    };
  }

  const isOwn = Boolean(targetMemberId) && targetMemberId === actorId;

  if (actorRole === "CASHIER" && isOwn) {
    return {
      allowed: false,
      reason:
        "Cashiers cannot approve or reject their own return requests. Please ask an Admin.",
    };
  }

  if (actorRole === "ADMIN" && isOwn && hasActiveCashier) {
    return {
      allowed: false,
      reason:
        "When an active Cashier is present, Admins cannot approve or reject their own return requests. Please ask the Cashier to process the payout.",
    };
  }

  if (
    actorRole === "ADMIN" &&
    hasActiveCashier &&
    returnType !== "DONATED_WAIVER" &&
    targetMemberRole !== "CASHIER"
  ) {
    return {
      allowed: false,
      reason:
        "When an active Cashier holds group funds, cash and wallet return payouts must be reviewed and disbursed by the Cashier.",
    };
  }

  return { allowed: true };
}
