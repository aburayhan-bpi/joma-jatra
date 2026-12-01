import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { restoreSystemBackupRecord } from "@/server/modules/system/system.service";

export const PATCH = withErrorHandler<{ id: string }>(async (req, context) => {
  const actor = await requireAuth(req, ["ADMIN"]);
  const { id } = await context.params;
  const data = await restoreSystemBackupRecord(actor, id);

  return sendResponse({
    statusCode: 200,
    message: "Backup snapshot restored from trash",
    data,
  });
});
