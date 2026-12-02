import { sendResponse } from "@/server/core/api-response";
import { requireAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { updateGroupMission } from "@/server/modules/dashboard/dashboard.service";
import { z } from "zod";

export const updateGroupMissionSchema = z.object({
  title: z.string().trim().max(80, "Mission title must be at most 80 characters").default(""),
  targetAmount: z
    .number()
    .min(0, "Target amount cannot be negative")
    .max(100000000, "Target amount exceeds allowed limit"),
  deadline: z
    .union([z.coerce.date(), z.literal(""), z.null()])
    .optional()
    .transform((val) => (val instanceof Date ? val : null)),
});

/**
 * PATCH /api/v1/dashboard/mission
 * Admin/Cashier sets or clears the shared Group Mission milestone (title, target, optional deadline).
 */
export const PATCH = withErrorHandler(async (req) => {
  const actor = await requireAuth(req, ["ADMIN", "CASHIER"]);
  const body = updateGroupMissionSchema.parse(await req.json());
  const data = await updateGroupMission(actor, body);

  return sendResponse({
    statusCode: 200,
    message: data
      ? "Shared group mission updated successfully"
      : "Shared group mission cleared",
    data,
  });
});
