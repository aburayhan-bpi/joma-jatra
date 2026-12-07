import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { batchApproveDeposits } from "@/server/modules/deposits/deposit.service";
import { batchReviewDepositsSchema } from "@/server/modules/deposits/deposit.validation";

/**
 * POST /api/v1/deposits/batch-review
 * Approves multiple selected PENDING deposits in one action while preserving
 * per-item custody policy, audit logs, and email/push notifications.
 */
export const POST = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN", "CASHIER"]);
  const body = batchReviewDepositsSchema.parse(await req.json());
  const data = await batchApproveDeposits(actor, body.ids);

  const message =
    data.skippedCount > 0
      ? `Approved ${data.approvedCount} deposit(s); skipped ${data.skippedCount}`
      : `Approved ${data.approvedCount} deposit(s) successfully`;

  return sendResponse({
    statusCode: 200,
    message,
    data,
  });
});
