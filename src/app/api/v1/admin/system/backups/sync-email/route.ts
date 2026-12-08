import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { syncSavedBackupsToEmails } from "@/server/modules/system/system.service";
import { syncBackupsEmailSchema } from "@/server/modules/system/system.validation";

export const POST = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN"]);
  const body = syncBackupsEmailSchema.parse(
    await req.json().catch(() => ({})),
  );
  const data = await syncSavedBackupsToEmails(actor, body, req.nextUrl.origin);

  const deliveredCount = data.recipients.length - data.failedRecipients.length;
  return sendResponse({
    statusCode: 200,
    message:
      data.failedRecipients.length > 0
        ? `Synced ${data.snapshotCount} snapshot(s) to ${deliveredCount}/${data.recipients.length} email(s)`
        : `Synced ${data.snapshotCount} saved snapshot(s) to ${data.recipients.length} email(s)`,
    data,
  });
});
