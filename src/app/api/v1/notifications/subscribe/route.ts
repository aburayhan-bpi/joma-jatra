import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import {
  removePushSubscription,
  upsertPushSubscription,
} from "@/server/modules/notifications/notification.service";
import {
  subscribePushSchema,
  unsubscribePushSchema,
} from "@/server/modules/notifications/notification.validation";

export const POST = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN", "CASHIER", "MEMBER"]);
  const body = subscribePushSchema.parse(await req.json());
  const data = await upsertPushSubscription(
    actor,
    body,
    req.headers.get("user-agent") || "",
  );

  return sendResponse({
    statusCode: 201,
    message: "Push notifications enabled for this device",
    data,
  });
});

export const DELETE = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN", "CASHIER", "MEMBER"]);
  const { searchParams } = new URL(req.url);
  let rawBody: Record<string, unknown> = {};
  try {
    rawBody = (await req.json()) as Record<string, unknown>;
  } catch {
    rawBody = {};
  }

  const parsed = unsubscribePushSchema.parse({
    endpoint:
      (typeof rawBody.endpoint === "string" ? rawBody.endpoint : undefined) ||
      searchParams.get("endpoint") ||
      undefined,
    subscriptionId:
      (typeof rawBody.subscriptionId === "string"
        ? rawBody.subscriptionId
        : undefined) ||
      searchParams.get("subscriptionId") ||
      undefined,
  });

  const data = await removePushSubscription(actor, parsed);

  return sendResponse({
    statusCode: 200,
    message: "Push subscription removed",
    data,
  });
});
