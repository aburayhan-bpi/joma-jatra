import { sendResponse, setAuthCookies } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import {
  getMemberDetails,
  updateMember,
} from "@/server/modules/members/member.service";
import { updateMemberSchema } from "@/server/modules/members/member.validation";

export const GET = withErrorHandler<{ id: string }>(async (req, context) => {
  await requireAuth(req, ["ADMIN", "CASHIER", "MEMBER"]);
  const { id } = await context.params;
  const data = await getMemberDetails(id);

  return sendResponse({
    statusCode: 200,
    message: "Member details fetched successfully",
    data,
  });
});

export const PATCH = withErrorHandler<{ id: string }>(async (req, context) => {
  const actor = await requireAuth(req, ["ADMIN"]);
  const { id } = await context.params;
  const body = updateMemberSchema.parse(await req.json());
  const data = await updateMember(actor, id, body, req.nextUrl.origin);

  const response = sendResponse({
    statusCode: 200,
    message: "Member updated successfully",
    data,
  });

  if (
    "selfUpdated" in data &&
    data.selfUpdated &&
    data.accessToken &&
    data.refreshToken
  ) {
    setAuthCookies(response, data.accessToken, data.refreshToken);
  }

  return response;
});
