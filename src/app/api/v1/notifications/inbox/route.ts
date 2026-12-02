import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { listMyNotificationInbox } from "@/server/modules/notifications/notification.service";
import { parsePaginationQuery } from "@/server/shared/pagination";

export const GET = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN", "CASHIER", "MEMBER"]);
  const pagination = parsePaginationQuery(req);
  const { items, meta } = await listMyNotificationInbox(actor, pagination);

  return sendResponse({
    statusCode: 200,
    message: "Notification inbox fetched successfully",
    meta,
    data: items,
  });
});
