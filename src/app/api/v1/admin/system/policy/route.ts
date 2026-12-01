import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { updateSystemBackupPolicy } from "@/server/modules/system/system.service";
import { updateBackupPolicySchema } from "@/server/modules/system/system.validation";

export const PATCH = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN"]);
  const body = updateBackupPolicySchema.parse(await req.json());
  const data = await updateSystemBackupPolicy(actor, body);

  return sendResponse({
    statusCode: 200,
    message: "Auto-backup policy updated successfully",
    data,
  });
});
