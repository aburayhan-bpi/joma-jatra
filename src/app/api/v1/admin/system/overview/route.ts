import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { getSystemOverview } from "@/server/modules/system/system.service";

export const GET = withErrorHandler(async (req) => {
  await requireAuth(req, ["ADMIN"]);
  const data = await getSystemOverview(req.headers);

  return sendResponse({
    statusCode: 200,
    message: "System health and backup policy fetched successfully",
    data,
  });
});
