import {
  buildCanonicalReceiptNo,
  buildLegacyReceiptSearchConditions,
  resolveDepositReceiptNo,
} from "@/lib/receipt";
import { PaymentMethodType } from "@/types/backend";
import mongoose from "mongoose";
import {
  badRequest,
  conflict,
  forbidden,
  notFound,
} from "../../core/app-error";
import { AuthUser } from "../../core/auth-guard";
import { connectDB } from "../../core/db";
import {
  getAccountBalance,
  getMemberBalance,
} from "../../shared/accounting.service";
import { notifyManagersOfPendingRequest } from "../../shared/approval-notification";
import { hasActiveCashierInGroup } from "../../shared/custody-policy";
import {
  evaluateDepositReviewPermission,
  resolveDepositCreationPolicy,
} from "@/utils/custodyPolicy";
import { safeSendEmail } from "../../shared/email";
import { buildDepositReceiptEmail } from "../../shared/email-templates";
import { signReceiptVerification } from "../../shared/verification-seal";
import {
  buildDhakaDateRangeFilter,
  formatYearMonth,
  normalizeTrxId,
  resolveTransactionDate,
  roundMoney,
  toObjectId,
} from "../../shared/normalize";
import {
  buildPaginationMeta,
  buildSearchFilter,
  PaginationQuery,
} from "../../shared/pagination";
import { logActivity } from "../activity-logs/activity-log.service";
import { UserModel } from "../members/user.model";
import { dispatchAutoEventPush } from "../notifications/notification.service";
import { PaymentAccountModel } from "../payment-accounts/payment-account.model";
import { DepositReturnModel } from "../returns/deposit-return.model";
import { assertSubmissionsNotFrozen } from "../system/site-config.service";
import { DepositModel } from "./deposit.model";

export interface ListDepositsParams {
  pagination: PaginationQuery;
  memberId?: string;
  month?: string;
  status?: string;
  paymentMethod?: string;
  paymentAccountId?: string;
  fromDate?: string;
  toDate?: string;
  onlyDeleted?: boolean;
}

/**
 * Checks for duplicate TrxID across active PENDING/APPROVED deposits.
 */
async function ensureUniqueTrxId(trxId?: string, excludeId?: string) {
  if (!trxId) return;

  const query: Record<string, unknown> = {
    trxId,
    isDeleted: false,
    status: { $in: ["PENDING", "APPROVED"] },
  };
  if (excludeId) {
    query._id = { $ne: toObjectId(excludeId, "depositId") };
  }

  const duplicate = await DepositModel.findOne(query).select("_id memberId month amount").lean();
  if (duplicate) {
    throw conflict(
      `Duplicate TrxID "${trxId}" already exists on an existing deposit. Please verify the transaction reference.`,
    );
  }
}

function serializeDepositVerification<
  T extends {
    _id: { toString(): string };
    memberId: unknown;
    amount: number;
    depositDate: Date | string;
    status: string;
    receiptNo?: string | null;
  },
>(deposit: T) {
  const resolvedReceiptNo = resolveDepositReceiptNo(deposit);
  const rawMember = deposit.memberId;
  const memberIdStr =
    rawMember &&
    typeof rawMember === "object" &&
    "_id" in rawMember &&
    (rawMember as { _id?: { toString(): string } })._id
      ? (rawMember as { _id: { toString(): string } })._id.toString()
      : String(rawMember || "");

  const verificationSig =
    resolvedReceiptNo && memberIdStr
      ? signReceiptVerification({
          kind: "DEPOSIT",
          receiptNo: resolvedReceiptNo,
          amount: deposit.amount,
          date: deposit.depositDate,
          memberId: memberIdStr,
        })
      : null;

  return {
    ...deposit,
    id: deposit._id.toString(),
    ...(verificationSig ? { verificationSig } : {}),
  };
}

export async function listDeposits({
  pagination,
  memberId,
  month,
  status,
  paymentMethod,
  paymentAccountId,
  fromDate,
  toDate,
  onlyDeleted = false,
}: ListDepositsParams) {
  await connectDB();

  const filter: Record<string, unknown> = {
    isDeleted: onlyDeleted,
    ...buildSearchFilter(pagination.search, [
      "receiptNo",
      "trxId",
      "note",
      "month",
    ]),
  };

  if (memberId) filter.memberId = toObjectId(memberId, "memberId");
  if (month) filter.month = month;
  if (status) filter.status = status;
  if (paymentMethod) filter.paymentMethod = paymentMethod;
  if (paymentAccountId) {
    filter.paymentAccountId = toObjectId(paymentAccountId, "paymentAccountId");
  }
  const dateRange = buildDhakaDateRangeFilter(fromDate, toDate);
  if (dateRange) {
    filter.depositDate = dateRange;
  }

  if (pagination.search) {
    const legacyConditions = buildLegacyReceiptSearchConditions(
      pagination.search,
      "DEPOSIT",
    );
    const matchedUsers = await UserModel.find(
      buildSearchFilter(pagination.search, ["name", "email", "phone"]),
    )
      .select("_id")
      .lean();
    if (matchedUsers.length > 0 || legacyConditions.length > 0) {
      const existingOr = (filter.$or as Record<string, unknown>[]) || [];
      filter.$or = [
        ...existingOr,
        ...(matchedUsers.length > 0
          ? [{ memberId: { $in: matchedUsers.map((u) => u._id) } }]
          : []),
        ...legacyConditions,
      ];
    }
  }

  const [items, total] = await Promise.all([
    DepositModel.find(filter)
      .sort({ depositDate: -1, createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .populate("memberId", "name email phone role status")
      .populate("paymentAccountId", "accountName accountNumber method")
      .populate("createdBy", "name role")
      .populate("reviewedBy", "name role")
      .lean(),
    DepositModel.countDocuments(filter),
  ]);

  return {
    items: items.map((d) => serializeDepositVerification(d)),
    meta: buildPaginationMeta(total, pagination.page, pagination.limit),
  };
}

export async function getDepositById(
  id: string,
  options?: { includeDeleted?: boolean },
) {
  await connectDB();

  const filter: Record<string, unknown> = { _id: toObjectId(id, "depositId") };
  if (!options?.includeDeleted) {
    filter.isDeleted = false;
  }

  const deposit = await DepositModel.findOne(filter)
    .populate("memberId", "name email phone role status")
    .populate("paymentAccountId", "accountName accountNumber method")
    .populate("createdBy", "name role")
    .populate("reviewedBy", "name role")
    .lean();

  if (!deposit) {
    throw notFound("Deposit record not found");
  }

  return serializeDepositVerification(deposit);
}

/**
 * Creates a flexible deposit entry:
 * - MEMBER -> always PENDING (for self)
 * - ADMIN -> directly APPROVED (manual entry, custom date/month allowed)
 * - CASHIER -> directly APPROVED for OTHER members; PENDING if entering for self (Admin must approve)
 */
export async function createDeposit(
  actor: AuthUser,
  input: {
    memberId?: string;
    amount: number;
    month?: string;
    depositDate?: Date;
    paymentAccountId: string;
    paymentMethod?: PaymentMethodType;
    trxId?: string;
    proofImage?: string;
    note?: string;
  },
  requestOrigin?: string,
) {
  await connectDB();
  await assertSubmissionsNotFrozen(actor.role);

  const canEnterForOthers = actor.role === "ADMIN" || actor.role === "CASHIER";
  const targetMemberId =
    canEnterForOthers && input.memberId ? input.memberId : actor.id;

  const targetMember = await UserModel.findOne({
    _id: toObjectId(targetMemberId, "memberId"),
    isDeleted: false,
    status: "ACTIVE",
  });
  if (!targetMember) {
    throw notFound("Active member not found for this deposit");
  }

  const account = await PaymentAccountModel.findOne({
    _id: toObjectId(input.paymentAccountId, "paymentAccountId"),
    isDeleted: false,
    isActive: true,
  });
  if (!account) {
    throw notFound("Active payment account not found");
  }

  if (input.paymentMethod && input.paymentMethod !== account.method) {
    throw badRequest(
      `Payment method (${input.paymentMethod}) does not match selected account "${account.accountName}" (${account.method}).`,
    );
  }

  const normalizedTrx = normalizeTrxId(input.trxId);
  await ensureUniqueTrxId(normalizedTrx);

  const isSelfEntry = targetMember._id.toString() === actor.id;
  const hasActiveCashier =
    actor.role === "ADMIN" && isSelfEntry
      ? await hasActiveCashierInGroup()
      : false;
  const policy = resolveDepositCreationPolicy({
    actorRole: actor.role,
    isSelfEntry,
    hasActiveCashier,
  });

  const depositDate = policy.canCustomDate
    ? resolveTransactionDate(input.depositDate)
    : new Date();
  const month = input.month || formatYearMonth(depositDate);

  const { status, entrySource } = policy;
  const reviewedBy = policy.canAutoApprove
    ? toObjectId(actor.id, "actorId")
    : null;
  const reviewedAt = policy.canAutoApprove ? new Date() : null;
  const depositId = new mongoose.Types.ObjectId();
  const receiptNo =
    status === "APPROVED"
      ? buildCanonicalReceiptNo({
          prefix: "DEP",
          date: depositDate,
          id: depositId.toString(),
        })
      : undefined;

  const deposit = await DepositModel.create({
    _id: depositId,
    memberId: targetMember._id,
    amount: roundMoney(input.amount),
    month,
    depositDate,
    paymentMethod: account.method,
    paymentAccountId: account._id,
    trxId: normalizedTrx,
    receiptNo,
    proofImage: input.proofImage || "",
    note: input.note || "",
    entrySource,
    status,
    createdBy: toObjectId(actor.id, "actorId"),
    reviewedBy,
    reviewedAt,
  });

  await logActivity({
    entityType: "DEPOSIT",
    entityId: deposit._id,
    targetMemberId: targetMember._id,
    action: status === "APPROVED" ? "APPROVED" : "CREATED",
    summary:
      status === "APPROVED"
        ? `${actor.name} recorded & approved ৳${deposit.amount} deposit for ${targetMember.name} (${month} via ${deposit.paymentMethod})`
        : `${actor.name} submitted ৳${deposit.amount} deposit request for ${month} via ${deposit.paymentMethod}`,
    amount: deposit.amount,
    proofImage: deposit.proofImage || null,
    performedBy: actor.id,
  });

  // Send deposit confirmation receipt when recorded directly as APPROVED,
  // or alert active Cashiers & Admin when a pending deposit awaits verification
  if (status === "APPROVED" && targetMember.email) {
    const updatedBalance = await getMemberBalance(targetMember._id);
    const emailVerificationSig = deposit.receiptNo
      ? signReceiptVerification({
          kind: "DEPOSIT",
          receiptNo: deposit.receiptNo,
          amount: deposit.amount,
          date: deposit.depositDate,
          memberId: targetMember._id.toString(),
        })
      : null;
    await safeSendEmail({
      to: targetMember.email,
      ...buildDepositReceiptEmail({
        memberName: targetMember.name,
        status: "APPROVED",
        amount: deposit.amount,
        month,
        depositDate,
        paymentMethod: deposit.paymentMethod,
        paymentAccountName: account.accountName,
        trxId: deposit.trxId,
        receiptNo: deposit.receiptNo,
        verificationSig: emailVerificationSig,
        appBaseUrl: requestOrigin,
        reviewedByName: actor.name,
        newNetBalance: updatedBalance.netBalance,
      }),
    });
  } else if (status === "PENDING") {
    await notifyManagersOfPendingRequest({
      kind: "DEPOSIT",
      requesterId: actor.id,
      requesterName: targetMember.name,
      requesterRole: actor.role,
      amount: deposit.amount,
      date: depositDate,
      month,
      paymentAccountName: account.accountName,
      paymentMethod: deposit.paymentMethod,
      trxId: deposit.trxId,
      noteOrReason: deposit.note,
      appBaseUrl: requestOrigin,
    });

    const managers = await UserModel.find({
      status: "ACTIVE",
      isDeleted: false,
      role: { $in: ["ADMIN", "CASHIER"] },
      _id: { $ne: toObjectId(actor.id, "actorId") },
    })
      .select("_id")
      .lean();
    void dispatchAutoEventPush({
      eventKey: "DEPOSIT_SUBMITTED",
      recipientUserIds: managers.map((m) => m._id.toString()),
      vars: { name: targetMember.name, amount: deposit.amount, month },
      clickUrl: "/dashboard/deposits?status=PENDING",
    });
  } else if (status === "APPROVED" && targetMember._id.toString() !== actor.id) {
    void dispatchAutoEventPush({
      eventKey: "DEPOSIT_REVIEWED",
      recipientUserIds: [targetMember._id.toString()],
      vars: { amount: deposit.amount, month, status: "approved" },
      clickUrl: "/dashboard/deposits",
    });
  }

  return getDepositById(deposit._id.toString());
}

/**
 * Updates a deposit:
 * - Members/Cashiers can only edit their own PENDING deposits.
 * - Admins can edit any non-deleted deposit (logs before -> after in Audit Trail).
 */
export async function updateDeposit(
  actor: AuthUser,
  id: string,
  input: {
    amount?: number;
    month?: string;
    depositDate?: Date;
    paymentAccountId?: string;
    paymentMethod?: PaymentMethodType;
    trxId?: string;
    proofImage?: string;
    note?: string;
    editReason?: string;
  },
) {
  await connectDB();

  const deposit = await DepositModel.findOne({
    _id: toObjectId(id, "depositId"),
    isDeleted: false,
  });
  if (!deposit) {
    throw notFound("Deposit not found");
  }

  const isOwner = deposit.memberId.toString() === actor.id;
  if (actor.role !== "ADMIN") {
    if (!isOwner || deposit.status !== "PENDING") {
      throw forbidden(
        "Only your own PENDING deposit requests can be edited. Approved records are locked.",
      );
    }
    await assertSubmissionsNotFrozen(actor.role);
  }

  const before = {
    amount: deposit.amount,
    month: deposit.month,
    paymentAccountId: deposit.paymentAccountId.toString(),
    paymentMethod: deposit.paymentMethod,
    trxId: deposit.trxId || null,
    note: deposit.note || "",
  };

  const nextAmount = input.amount !== undefined ? input.amount : deposit.amount;
  const nextAccountId = input.paymentAccountId || deposit.paymentAccountId.toString();

  // Accounting integrity guard when Admin modifies an APPROVED deposit
  if (deposit.status === "APPROVED") {
    const amountReduction = roundMoney(deposit.amount - nextAmount);
    if (amountReduction > 0) {
      const [memberBalance, pendingRetAgg] = await Promise.all([
        getMemberBalance(deposit.memberId),
        DepositReturnModel.aggregate<{ _id: null; total: number }>([
          {
            $match: {
              memberId: deposit.memberId,
              status: "PENDING",
              isDeleted: false,
            },
          },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ]),
      ]);
      const pendingRet = roundMoney(pendingRetAgg[0]?.total || 0);
      const availableBalance = roundMoney(memberBalance.netBalance - pendingRet);
      if (availableBalance < amountReduction) {
        throw badRequest(
          pendingRet > 0
            ? `Cannot reduce approved deposit by ৳${amountReduction}: member's available balance after ৳${pendingRet} pending return(s) is only ৳${availableBalance}.`
            : `Cannot reduce approved deposit by ৳${amountReduction}: member's remaining net balance is only ৳${memberBalance.netBalance}.`,
        );
      }
    }

    const isAccountChanged = nextAccountId !== deposit.paymentAccountId.toString();
    const oldAccountReduction = isAccountChanged
      ? deposit.amount
      : Math.max(0, amountReduction);

    if (oldAccountReduction > 0) {
      const oldAccountBalance = await getAccountBalance(deposit.paymentAccountId);
      if (oldAccountBalance.balance < oldAccountReduction) {
        throw badRequest(
          `Cannot modify approved deposit: original payment account only holds ৳${oldAccountBalance.balance}, which is less than the required ৳${oldAccountReduction} adjustment.`,
        );
      }
    }
  }

  if (input.paymentAccountId) {
    const isAccountChanged =
      input.paymentAccountId !== deposit.paymentAccountId.toString();
    const account = await PaymentAccountModel.findOne({
      _id: toObjectId(input.paymentAccountId, "paymentAccountId"),
      isDeleted: false,
      // Reassigning a deposit to a different account requires an active account
      ...(isAccountChanged ? { isActive: true } : {}),
    });
    if (!account) {
      throw notFound(
        isAccountChanged
          ? "Active payment account not found"
          : "Payment account not found",
      );
    }
    if (input.paymentMethod && input.paymentMethod !== account.method) {
      throw badRequest(
        `Payment method (${input.paymentMethod}) does not match selected account "${account.accountName}" (${account.method}).`,
      );
    }
    deposit.paymentAccountId = account._id;
    deposit.paymentMethod = account.method;
  } else if (input.paymentMethod && input.paymentMethod !== deposit.paymentMethod) {
    throw badRequest(
      "To change payment method, please select a matching paymentAccountId.",
    );
  }

  if (input.trxId !== undefined) {
    const normalizedTrx = normalizeTrxId(input.trxId);
    await ensureUniqueTrxId(normalizedTrx, deposit._id.toString());
    deposit.trxId = normalizedTrx;
  }

  if (input.amount !== undefined) deposit.amount = roundMoney(input.amount);
  if (input.month !== undefined) deposit.month = input.month;
  // Only Admin can backdate or override depositDate on edit
  if (input.depositDate !== undefined && actor.role === "ADMIN") {
    deposit.depositDate = resolveTransactionDate(input.depositDate);
  }
  if (input.proofImage !== undefined) deposit.proofImage = input.proofImage;
  if (input.note !== undefined) deposit.note = input.note;

  await deposit.save();

  await logActivity({
    entityType: "DEPOSIT",
    entityId: deposit._id,
    targetMemberId: deposit.memberId,
    action: "UPDATED",
    summary: `${actor.name} updated deposit (${deposit.month}) from ৳${before.amount} to ৳${deposit.amount}${input.editReason ? ` — Reason: ${input.editReason}` : ""}`,
    amount: deposit.amount,
    proofImage: deposit.proofImage || null,
    changes: {
      before,
      after: {
        amount: deposit.amount,
        month: deposit.month,
        paymentMethod: deposit.paymentMethod,
        trxId: deposit.trxId || null,
        note: deposit.note || "",
        editReason: input.editReason || null,
      },
    },
    performedBy: actor.id,
  });

  return getDepositById(deposit._id.toString());
}

/**
 * Approves or rejects a PENDING deposit.
 * Anti-Conflict Rule: CASHIER cannot approve/reject their own deposit.
 */
export async function reviewDeposit(
  actor: AuthUser,
  id: string,
  input: { status: "APPROVED" | "REJECTED"; rejectionReason?: string },
) {
  await connectDB();
  await assertSubmissionsNotFrozen(actor.role);

  const deposit = await DepositModel.findOne({
    _id: toObjectId(id, "depositId"),
    isDeleted: false,
  });
  if (!deposit) {
    throw notFound("Deposit not found");
  }

  if (deposit.status !== "PENDING") {
    throw badRequest(`This deposit has already been ${deposit.status}`);
  }

  const isOwnDeposit = deposit.memberId.toString() === actor.id;
  const hasActiveCashier =
    actor.role === "ADMIN" && isOwnDeposit
      ? await hasActiveCashierInGroup()
      : false;
  const reviewCheck = evaluateDepositReviewPermission({
    actorRole: actor.role,
    actorId: actor.id,
    targetMemberId: deposit.memberId.toString(),
    hasActiveCashier,
  });
  if (!reviewCheck.allowed) {
    throw forbidden(
      reviewCheck.reason || "You are not permitted to review this deposit.",
    );
  }

  // Ensure the destination payment account still exists and is not soft-deleted before approving
  if (input.status === "APPROVED") {
    const activeAccount = await PaymentAccountModel.exists({
      _id: deposit.paymentAccountId,
      isDeleted: false,
    });
    if (!activeAccount) {
      throw badRequest(
        "Cannot approve deposit: its payment account has been deleted. Restore the account or edit the deposit first.",
      );
    }
  }

  // Atomic conditional status transition prevents concurrent double-approval / duplicate emails
  const rejectionReason =
    input.status === "REJECTED" ? input.rejectionReason || "Rejected" : null;
  const reviewSetFields: Record<string, unknown> = {
    status: input.status,
    rejectionReason,
    reviewedBy: toObjectId(actor.id, "actorId"),
    reviewedAt: new Date(),
  };
  if (input.status === "APPROVED") {
    reviewSetFields.receiptNo =
      deposit.receiptNo ||
      buildCanonicalReceiptNo({
        prefix: "DEP",
        date: deposit.depositDate,
        id: deposit._id.toString(),
      });
  }

  const updatedDeposit = await DepositModel.findOneAndUpdate(
    { _id: deposit._id, status: "PENDING", isDeleted: false },
    {
      $set: reviewSetFields,
    },
    { new: true },
  );

  if (!updatedDeposit) {
    throw badRequest("This deposit has already been reviewed by another manager");
  }

  const [member, account] = await Promise.all([
    UserModel.findById(updatedDeposit.memberId).select("name email").lean(),
    PaymentAccountModel.findById(updatedDeposit.paymentAccountId)
      .select("accountName")
      .lean(),
  ]);

  await logActivity({
    entityType: "DEPOSIT",
    entityId: updatedDeposit._id,
    targetMemberId: updatedDeposit.memberId,
    action: input.status,
    summary:
      input.status === "APPROVED"
        ? `${actor.name} approved ৳${updatedDeposit.amount} deposit from ${member?.name || "Member"} (${updatedDeposit.month})`
        : `${actor.name} rejected ৳${updatedDeposit.amount} deposit from ${member?.name || "Member"} — ${updatedDeposit.rejectionReason}`,
    amount: updatedDeposit.amount,
    proofImage: updatedDeposit.proofImage || null,
    performedBy: actor.id,
  });

  if (member?.email) {
    const updatedBalance =
      input.status === "APPROVED"
        ? await getMemberBalance(updatedDeposit.memberId)
        : null;
    const resolvedReviewReceipt = resolveDepositReceiptNo(updatedDeposit);
    const emailVerificationSig = resolvedReviewReceipt
      ? signReceiptVerification({
          kind: "DEPOSIT",
          receiptNo: resolvedReviewReceipt,
          amount: updatedDeposit.amount,
          date: updatedDeposit.depositDate,
          memberId: updatedDeposit.memberId.toString(),
        })
      : null;
    await safeSendEmail({
      to: member.email,
      ...buildDepositReceiptEmail({
        memberName: member.name,
        status: input.status,
        amount: updatedDeposit.amount,
        month: updatedDeposit.month,
        depositDate: updatedDeposit.depositDate,
        paymentMethod: updatedDeposit.paymentMethod,
        paymentAccountName: account?.accountName || updatedDeposit.paymentMethod,
        trxId: updatedDeposit.trxId,
        receiptNo: updatedDeposit.receiptNo,
        verificationSig: emailVerificationSig,
        reviewedByName: actor.name,
        rejectionReason: updatedDeposit.rejectionReason,
        newNetBalance: updatedBalance?.netBalance,
      }),
    });
  }

  void dispatchAutoEventPush({
    eventKey: "DEPOSIT_REVIEWED",
    recipientUserIds: [updatedDeposit.memberId.toString()],
    vars: {
      amount: updatedDeposit.amount,
      month: updatedDeposit.month,
      status: input.status.toLowerCase(),
    },
    clickUrl: "/dashboard/deposits",
  });

  return getDepositById(updatedDeposit._id.toString());
}

/**
 * Batch-approves selected PENDING deposit requests while preserving every
 * single per-item custody check, atomic status lock, receipt number, audit log, and notification.
 */
export async function batchApproveDeposits(actor: AuthUser, ids: string[]) {
  if (actor.role !== "ADMIN" && actor.role !== "CASHIER") {
    throw forbidden("Only Admins or Cashiers can batch approve deposits");
  }

  await connectDB();
  const uniqueIds = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    throw badRequest("Select at least one pending deposit");
  }

  const approvedIds: string[] = [];
  let totalApprovedAmount = 0;
  const skipped: { id: string; reason: string }[] = [];

  for (const id of uniqueIds) {
    try {
      const approved = await reviewDeposit(actor, id, { status: "APPROVED" });
      approvedIds.push(approved.id);
      totalApprovedAmount = roundMoney(totalApprovedAmount + approved.amount);
    } catch (err) {
      const reason =
        err instanceof Error ? err.message : "Could not approve deposit";
      skipped.push({ id, reason });
    }
  }

  if (approvedIds.length === 0) {
    throw badRequest(
      skipped[0]?.reason || "No selected deposits could be approved",
    );
  }

  return {
    approvedCount: approvedIds.length,
    skippedCount: skipped.length,
    totalApprovedAmount,
    approvedIds,
    skipped,
  };
}

/**
 * Soft-deletes a deposit (Members can cancel their own PENDING deposit; Admins can soft-delete any).
 */
export async function softDeleteDeposit(actor: AuthUser, id: string) {
  await connectDB();

  const deposit = await DepositModel.findOne({
    _id: toObjectId(id, "depositId"),
    isDeleted: false,
  });
  if (!deposit) {
    throw notFound("Deposit not found");
  }

  const isOwner = deposit.memberId.toString() === actor.id;
  if (actor.role !== "ADMIN") {
    if (!isOwner || deposit.status !== "PENDING") {
      throw forbidden("You can only cancel your own PENDING deposit requests");
    }
    await assertSubmissionsNotFrozen(actor.role);
  }

  // Prevent soft-deleting an APPROVED deposit if doing so would make member/account negative or invalidate pending returns
  if (deposit.status === "APPROVED") {
    const [memberBalance, accountBalance, pendingRetAgg] = await Promise.all([
      getMemberBalance(deposit.memberId),
      getAccountBalance(deposit.paymentAccountId),
      DepositReturnModel.aggregate<{ _id: null; total: number }>([
        {
          $match: {
            memberId: deposit.memberId,
            status: "PENDING",
            isDeleted: false,
          },
        },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
    ]);

    const pendingRet = roundMoney(pendingRetAgg[0]?.total || 0);
    const availableBalance = roundMoney(memberBalance.netBalance - pendingRet);
    if (availableBalance < deposit.amount) {
      throw badRequest(
        pendingRet > 0
          ? `Cannot delete approved deposit of ৳${deposit.amount}: available balance is ৳${availableBalance} after ৳${pendingRet} pending return request(s).`
          : `Cannot delete approved deposit of ৳${deposit.amount}: member's current net balance is ৳${memberBalance.netBalance} (part of this money was returned or used for charges).`,
      );
    }

    if (accountBalance.balance < deposit.amount) {
      throw badRequest(
        `Cannot delete approved deposit of ৳${deposit.amount}: source payment account currently holds ৳${accountBalance.balance}.`,
      );
    }
  }

  deposit.isDeleted = true;
  deposit.deletedAt = new Date();
  deposit.deletedBy = toObjectId(actor.id, "actorId");
  await deposit.save();

  await logActivity({
    entityType: "DEPOSIT",
    entityId: deposit._id,
    targetMemberId: deposit.memberId,
    action: "DELETED",
    summary: `${actor.name} deleted/cancelled ৳${deposit.amount} deposit (${deposit.month})`,
    amount: deposit.amount,
    performedBy: actor.id,
  });

  return { id: deposit._id.toString(), isDeleted: true };
}

/**
 * Admin restores a soft-deleted deposit (re-checking TrxID uniqueness).
 */
export async function restoreDeposit(actor: AuthUser, id: string) {
  await connectDB();

  const deposit = await DepositModel.findOne({
    _id: toObjectId(id, "depositId"),
    isDeleted: true,
  });
  if (!deposit) {
    throw notFound("Deleted deposit not found");
  }

  // Ensure the destination payment account is not soft-deleted (prevents dashboard reconciliation mismatch)
  const accountActive = await PaymentAccountModel.exists({
    _id: deposit.paymentAccountId,
    isDeleted: false,
  });
  if (!accountActive) {
    throw badRequest(
      "Cannot restore deposit: its payment account is currently in Trash. Restore the payment account first.",
    );
  }

  // Prevent restoring a PENDING deposit onto a deactivated/former member
  if (deposit.status === "PENDING") {
    const memberActive = await UserModel.exists({
      _id: deposit.memberId,
      isDeleted: false,
      status: "ACTIVE",
    });
    if (!memberActive) {
      throw badRequest(
        "Cannot restore a pending deposit for a deactivated member. Restore the member first.",
      );
    }
  }

  if (deposit.trxId && deposit.status !== "REJECTED") {
    await ensureUniqueTrxId(deposit.trxId, deposit._id.toString());
  }

  deposit.isDeleted = false;
  deposit.deletedAt = null;
  deposit.deletedBy = null;
  await deposit.save();

  await logActivity({
    entityType: "DEPOSIT",
    entityId: deposit._id,
    targetMemberId: deposit.memberId,
    action: "RESTORED",
    summary: `${actor.name} restored ৳${deposit.amount} deposit (${deposit.month})`,
    amount: deposit.amount,
    performedBy: actor.id,
  });

  return getDepositById(deposit._id.toString());
}
