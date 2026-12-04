import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { updateSiteConfig } from "@/server/modules/system/site-config.service";
import { updateSiteConfigSchema } from "@/server/modules/system/system.validation";

export const PATCH = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN"]);
  const body = updateSiteConfigSchema.parse(await req.json());
  const data = await updateSiteConfig(actor, body);

  return sendResponse({
    statusCode: 200,
    message: "Site configuration updated successfully",
    data,
  });
});
