import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { resetMemberPasswordByAdmin } from "@/server/modules/members/member.service";
import { resetMemberPasswordSchema } from "@/server/modules/members/member.validation";

export const PATCH = withErrorHandler<{ id: string }>(async (req, context) => {
  const actor = await requireAuth(req, ["ADMIN"]);
  const { id } = await context.params;
  const body = resetMemberPasswordSchema.parse(await req.json());
  const data = await resetMemberPasswordByAdmin(
    actor,
    id,
    body,
    req.nextUrl.origin,
  );

  const response = sendResponse({
    statusCode: 200,
    message: "Member password updated successfully",
    data,
  });

  if (data.selfUpdated && data.accessToken && data.refreshToken) {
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
