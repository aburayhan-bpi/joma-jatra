import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import {
  createAndSendCampaign,
  listNotificationCampaigns,
} from "@/server/modules/notifications/notification.service";
import { createNotificationCampaignSchema } from "@/server/modules/notifications/notification.validation";
import { parsePaginationQuery } from "@/server/shared/pagination";

export const GET = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN", "CASHIER"]);
  const pagination = parsePaginationQuery(req);
  const { searchParams } = new URL(req.url);

  const style = searchParams.get("style") || undefined;
  const audience = searchParams.get("audience") || undefined;
  const onlyDeleted =
    searchParams.get("onlyDeleted") === "true" ||
    searchParams.get("trash") === "1";

  const { items, meta } = await listNotificationCampaigns({
    actor,
    pagination,
    style,
    audience,
    onlyDeleted,
  });

  return sendResponse({
    statusCode: 200,
    message: "Notification history fetched successfully",
    meta,
    data: items,
  });
});

export const POST = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN", "CASHIER"]);
  const body = createNotificationCampaignSchema.parse(await req.json());
  const data = await createAndSendCampaign(actor, body, req.nextUrl.origin);

  return sendResponse({
    statusCode: 201,
    message: "Notification dispatched successfully",
    data,
  });
});
