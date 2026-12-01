import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { previewSystemRestore } from "@/server/modules/system/system.service";
import { previewRestoreSchema } from "@/server/modules/system/system.validation";

export const POST = withErrorHandler(async (req) => {
  await requireAuth(req, ["ADMIN"]);
  const body = previewRestoreSchema.parse(await req.json());
  const data = await previewSystemRestore(body);

  return sendResponse({
    statusCode: 200,
    message: "Backup file verified and dry-run preview generated",
    data,
  });
});
