import { sendResponse } from "@/server/core/api-response";
import { withErrorHandler } from "@/server/core/route-handler";
import { getSiteConfigCachedOrDirect } from "@/server/modules/system/site-config.service";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async () => {
  const data = await getSiteConfigCachedOrDirect();

  return sendResponse({
    statusCode: 200,
    message: "Site configuration fetched successfully",
    data,
  });
});
