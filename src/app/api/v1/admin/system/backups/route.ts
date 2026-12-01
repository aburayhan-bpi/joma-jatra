import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import {
  createSystemBackup,
  listSystemBackups,
} from "@/server/modules/system/system.service";
import { createSystemBackupSchema } from "@/server/modules/system/system.validation";
import { parsePaginationQuery } from "@/server/shared/pagination";

export const GET = withErrorHandler(async (req) => {
  await requireAuth(req, ["ADMIN"]);
  const pagination = parsePaginationQuery(req);
  const { searchParams } = new URL(req.url);
  const trigger = searchParams.get("trigger") || undefined;
  const onlyDeleted =
    searchParams.get("onlyDeleted") === "true" ||
    searchParams.get("trash") === "1";

  const { items, meta } = await listSystemBackups({
    pagination,
    trigger,
    onlyDeleted,
  });

  return sendResponse({
    statusCode: 200,
    message: "System backups fetched successfully",
    meta,
    data: items,
  });
});

export const POST = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN"]);
  const body = createSystemBackupSchema.parse(await req.json());
  const data = await createSystemBackup(
    actor,
    { ...body, trigger: "MANUAL" },
    req.nextUrl.origin,
  );

  return sendResponse({
    statusCode: 201,
    message: "System backup snapshot created successfully",
    data,
  });
});
