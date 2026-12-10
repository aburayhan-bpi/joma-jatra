import { sendResponse } from "@/server/core/api-response";
import { unauthorized } from "@/server/core/app-error";
import {
  getRequestOrigin,
  withErrorHandler,
} from "@/server/core/route-handler";
import {
  runAutomatedCronBackup,
  verifyCronSecretHeader,
} from "@/server/modules/system/system.service";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async (req) => {
  const authHeader = req.headers.get("authorization");
  if (!verifyCronSecretHeader(authHeader)) {
    throw unauthorized("Invalid or missing cron authorization secret");
  }

  const data = await runAutomatedCronBackup(getRequestOrigin(req));
  return sendResponse({
    statusCode: 200,
    message: data.executed
      ? "Scheduled automated backup completed successfully"
      : "Scheduled automated backup skipped",
    data,
  });
});
