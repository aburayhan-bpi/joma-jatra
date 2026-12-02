import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import {
  getNotificationCampaignDetails,
  softDeleteCampaign,
  updateAndMaybeResendCampaign,
} from "@/server/modules/notifications/notification.service";
import { updateNotificationCampaignSchema } from "@/server/modules/notifications/notification.validation";

export const GET = withErrorHandler<{ id: string }>(async (req, context) => {
  const actor = await requireAuth(req, ["ADMIN", "CASHIER"]);
  const { id } = await context.params;
  const data = await getNotificationCampaignDetails(id, actor);

  return sendResponse({
    statusCode: 200,
    message: "Notification delivery report fetched successfully",
    data,
  });
});

export const PATCH = withErrorHandler<{ id: string }>(async (req, context) => {
  const actor = await requireAuth(req, ["ADMIN", "CASHIER"]);
  const { id } = await context.params;
  const body = updateNotificationCampaignSchema.parse(await req.json());
  const data = await updateAndMaybeResendCampaign(
    actor,
    id,
    body,
    req.nextUrl.origin,
  );

  return sendResponse({
    statusCode: 200,
    message:
      body.resendMode && body.resendMode !== "NONE"
        ? "Notification updated and resent successfully"
        : "Notification updated successfully",
    data,
  });
});

export const DELETE = withErrorHandler<{ id: string }>(async (req, context) => {
  const actor = await requireAuth(req, ["ADMIN", "CASHIER"]);
  const { id } = await context.params;
  const data = await softDeleteCampaign(actor, id);

  return sendResponse({
    statusCode: 200,
    message: "Notification moved to trash",
    data,
  });
});
