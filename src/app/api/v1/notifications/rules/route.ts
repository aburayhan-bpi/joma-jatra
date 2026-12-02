import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import {
  getAutoNotificationRules,
  updateAutoNotificationRules,
} from "@/server/modules/notifications/notification.service";
import { updateAutoRulesSchema } from "@/server/modules/notifications/notification.validation";

export const GET = withErrorHandler(async (req) => {
  await requireAuth(req, ["ADMIN", "CASHIER"]);
  const data = await getAutoNotificationRules();

  return sendResponse({
    statusCode: 200,
    message: "Auto-notification rules fetched successfully",
    data,
  });
});

export const PATCH = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN"]);
  const body = updateAutoRulesSchema.parse(await req.json());
  const data = await updateAutoNotificationRules(actor, body.rules);

  return sendResponse({
    statusCode: 200,
    message: "Auto-notification rules updated successfully",
    data,
  });
});
