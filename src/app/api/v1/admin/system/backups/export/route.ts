import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { exportSystemBackupFile } from "@/server/modules/system/system.service";
import { exportSystemBackupSchema } from "@/server/modules/system/system.validation";

export const POST = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN"]);
  const body = exportSystemBackupSchema.parse(await req.json());
  const data = await exportSystemBackupFile(actor, body);

  return sendResponse({
    statusCode: 200,
    message: "System backup exported successfully",
    data,
  });
});
