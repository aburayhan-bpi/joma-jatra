import { sendResponse, setAuthCookies } from "@/server/core/api-response";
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
    setAuthCookies(response, data.accessToken, data.refreshToken);
  }

  return response;
});
