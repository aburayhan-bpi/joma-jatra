import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { getNotificationConfig } from "@/server/modules/notifications/notification.service";

export const GET = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN", "CASHIER", "MEMBER"]);
  const data = await getNotificationConfig(actor);

  return sendResponse({
    statusCode: 200,
    message: "Notification configuration fetched successfully",
    data,
  });
});
