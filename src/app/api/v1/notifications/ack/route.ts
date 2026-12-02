import { sendResponse } from "@/server/core/api-response";
import { withErrorHandler } from "@/server/core/route-handler";
import { acknowledgePushDelivery } from "@/server/modules/notifications/notification.service";
import { notificationAckSchema } from "@/server/modules/notifications/notification.validation";

/**
 * POST /api/v1/notifications/ack
 * Service Worker acknowledgement endpoint secured by per-user HMAC signature.
 */
export const POST = withErrorHandler(async (req) => {
  const body = notificationAckSchema.parse(await req.json());
  const data = await acknowledgePushDelivery(body);

  return sendResponse({
    statusCode: 200,
    message: "Delivery acknowledgement recorded",
    data,
  });
});
