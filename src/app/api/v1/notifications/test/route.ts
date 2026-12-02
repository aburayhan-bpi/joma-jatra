import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { sendTestPushToSelf } from "@/server/modules/notifications/notification.service";

export const POST = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN", "CASHIER", "MEMBER"]);
  const data = await sendTestPushToSelf(actor);

  return sendResponse({
    statusCode: 200,
    message: "Test push notification sent",
    data,
  });
});
