import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { softDeleteSystemBackup } from "@/server/modules/system/system.service";

export const DELETE = withErrorHandler<{ id: string }>(async (req, context) => {
  const actor = await requireAuth(req, ["ADMIN"]);
  const { id } = await context.params;
  const data = await softDeleteSystemBackup(actor, id);

  return sendResponse({
    statusCode: 200,
    message: "Backup snapshot moved to trash",
    data,
  });
});
