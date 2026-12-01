import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { executeSystemRestore } from "@/server/modules/system/system.service";
import { executeRestoreSchema } from "@/server/modules/system/system.validation";

export const POST = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN"]);
  const body = executeRestoreSchema.parse(await req.json());
  const data = await executeSystemRestore(actor, body);

  const response = sendResponse({
    statusCode: 200,
    message: "Database restored atomically from verified backup",
    data,
  });

  if (data.accessToken && data.refreshToken) {
    const isProd = process.env.NODE_ENV === "production";
    response.cookies.set("accessToken", data.accessToken, {
      httpOnly: false,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24,
    });
    response.cookies.set("refreshToken", data.refreshToken, {
      httpOnly: true,
      secure: isProd,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
    });
  }

  return response;
});
