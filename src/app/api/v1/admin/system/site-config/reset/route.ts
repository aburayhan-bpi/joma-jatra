import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { resetSiteConfig } from "@/server/modules/system/site-config.service";

export const POST = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN"]);
  const data = await resetSiteConfig(actor);

  return sendResponse({
    statusCode: 200,
    message: "Site configuration reset to defaults",
    data,
  });
});
