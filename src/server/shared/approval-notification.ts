import { UserRole } from "@/types/backend";
import { UserModel } from "../modules/members/user.model";
import { safeSendEmail } from "./email";
import { buildPendingApprovalRequestEmail } from "./email-templates";
import { toObjectId } from "./normalize";

interface NotifyManagersPendingParams {
  kind: "DEPOSIT" | "RETURN";
  requesterId: string;
  requesterName: string;
  requesterRole: UserRole;
  amount: number;
  date: Date | string;
  month?: string;
  returnType?: string;
  paymentAccountName?: string | null;
  paymentMethod?: string | null;
  recipientAccount?: string | null;
  trxId?: string | null;
  noteOrReason?: string | null;
  appBaseUrl?: string;
}

/**
 * Notifies all active Admins and Cashiers (excluding the submitting user so a
 * Cashier never receives an approval prompt for their own self-request).
 * Non-fatal via safeSendEmail + Promise.allSettled.
 */
export async function notifyManagersOfPendingRequest(
  params: NotifyManagersPendingParams,
): Promise<void> {
  const managers = await UserModel.find({
    role: { $in: ["ADMIN", "CASHIER"] },
    status: "ACTIVE",
    isDeleted: false,
    _id: { $ne: toObjectId(params.requesterId, "requesterId") },
  })
    .select("name email role")
    .lean();

  const seenEmails = new Set<string>();
  const uniqueManagers = managers.filter((m) => {
    const email = m.email?.trim().toLowerCase();
    if (!email || seenEmails.has(email)) return false;
    seenEmails.add(email);
    return true;
  });

  if (uniqueManagers.length === 0) return;

  await Promise.allSettled(
    uniqueManagers.map((manager) =>
      safeSendEmail({
        to: manager.email,
        ...buildPendingApprovalRequestEmail({
          kind: params.kind,
          recipientName: manager.name,
          recipientRole: manager.role as "ADMIN" | "CASHIER",
          requesterName: params.requesterName,
          requesterRole: params.requesterRole,
          amount: params.amount,
          date: params.date,
          month: params.month,
          returnType: params.returnType,
          paymentAccountName: params.paymentAccountName,
          paymentMethod: params.paymentMethod,
          recipientAccount: params.recipientAccount,
          trxId: params.trxId,
          noteOrReason: params.noteOrReason,
          appBaseUrl: params.appBaseUrl,
        }),
      }),
    ),
  );
}
