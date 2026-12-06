import { sendResponse } from "@/server/core/api-response";
import { tryOptionalAuth } from "@/server/core/auth-guard";
import { withErrorHandler } from "@/server/core/route-handler";
import { enforceRateLimit } from "@/server/shared/rate-limit";
import { verifyPublicProof } from "@/server/shared/verification.service";

export const dynamic = "force-dynamic";

export const GET = withErrorHandler(async (req) => {
  enforceRateLimit(req, {
    namespace: "public:verify",
    max: 30,
    windowMs: 60_000,
    message:
      "Too many verification requests from your network. Please wait a minute and try again.",
  });

  const { searchParams } = new URL(req.url);
  const ref = searchParams.get("ref");
  const sig = searchParams.get("sig");
  const stmt = searchParams.get("stmt");

  const viewer = await tryOptionalAuth(req);
  const result = await verifyPublicProof({
    ref,
    sig,
    stmt,
    isAuthenticated: Boolean(viewer),
  });

  const message = result.verified
    ? result.kind === "STATEMENT"
      ? "Official statement snapshot verified successfully"
      : result.verdict === "VERIFIED_SEALED"
        ? "Receipt verified with valid cryptographic seal"
        : "Receipt matched an approved ledger record"
    : result.verdict === "TAMPERED_SEAL"
      ? "Cryptographic seal mismatch — possible alteration detected"
      : "No approved ledger record matched this reference";

  const response = sendResponse({
    statusCode: 200,
    message,
    data: result,
  });
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
});
