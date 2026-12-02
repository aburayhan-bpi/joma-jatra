import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { updateMyNotificationPrefs } from "@/server/modules/notifications/notification.service";
import { updateNotificationPrefsSchema } from "@/server/modules/notifications/notification.validation";

export const PATCH = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN", "CASHIER", "MEMBER"]);
  const body = updateNotificationPrefsSchema.parse(await req.json());
  const data = await updateMyNotificationPrefs(actor, body);

  return sendResponse({
    statusCode: 200,
    message: "Notification preferences updated",
    data,
  });
});
