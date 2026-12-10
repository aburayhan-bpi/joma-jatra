import { buildReceiptVerifyPath } from "@/lib/receipt";

/**
 * Purpose-built, distinct transactional email templates for JomaJatra.
 * Features the hosted JomaJatra logo (https://joma-jatra.vercel.app/joma-jatra.png),
 * Plus Jakarta Sans typography, and 5 distinct layouts tailored by email purpose:
 * 1. Password Reset OTP     — Ultra-minimal security code card
 * 2. Welcome New Member     — Personal group invite + credentials + quick-start
 * 3. Approved Money Receipt — Official payment receipt / payout voucher with dashed divider & hero amount
 * 4. Rejected Notice        — Action-required issue notice with horizontal summary & reviewer note
 * 5. Role / Admin Transfer  — Governance notice with visual role transition & capabilities
 */

export interface EmailTemplatePayload {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatTakaText(amount: number): string {
  return `৳ ${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function formatBdtPlain(amount: number): string {
  return `BDT ${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

function formatShortDate(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Dhaka",
  });
}

function formatMonthText(yearMonth: string): string {
  if (!/^\d{4}-\d{2}$/.test(yearMonth)) return yearMonth;
  const [y, m] = yearMonth.split("-");
  const date = new Date(Number(y), Number(m) - 1, 1);
  return date.toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

function formatMethodName(method?: string | null): string {
  switch (method) {
    case "CASH":
      return "Cash";
    case "BKASH":
      return "bKash";
    case "NAGAD":
      return "Nagad";
    case "ROCKET":
      return "Rocket";
    case "UPAY":
      return "Upay";
    case "CELLFIN":
      return "CellFin";
    case "BANK_TRANSFER":
      return "Bank Transfer";
    default:
      return method || "—";
  }
}

// Prevents Gmail/Apple Mail from auto-turning plain emails into bright blue underlined links
function formatPlainEmailHtml(email: string): string {
  return escapeHtml(email)
    .replace("@", "&#8203;@")
    .replace(/\./g, "&#8203;.");
}

export function makeReceiptRef(
  prefix: string,
  date: Date | string,
  trxId?: string | null,
): string {
  if (trxId) return `${prefix}-${trxId.slice(-6).toUpperCase()}`;
  const d = typeof date === "string" ? new Date(date) : date;
  // Format date parts explicitly in Asia/Dhaka so receipt refs never shift by 1 day on UTC servers
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const year = parts.find((p) => p.type === "year")?.value ?? "0000";
  const month = parts.find((p) => p.type === "month")?.value ?? "00";
  const day = parts.find((p) => p.type === "day")?.value ?? "00";
  return `${prefix}-${year}${month}${day}`;
}

const DEFAULT_APP_URL = "https://joma-jatra.vercel.app";
const FONT_LINK =
  '<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />';
const FONT_STACK =
  "'Plus Jakarta Sans','Inter','Helvetica Neue',Arial,sans-serif";
const MONO_STACK = "'JetBrains Mono',SFMono-Regular,Menlo,Consolas,monospace";

function isLocalOrigin(url: string): boolean {
  return /^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?(\/|$)/i.test(
    url,
  );
}

/**
 * Dynamically resolves the public website base URL for emails (links & logo).
 * Priority: live non-local request origin -> APP_URL -> NEXT_PUBLIC_APP_URL ->
 * Vercel production/deployment URL -> fallback production URL.
 * Always skips localhost so Gmail images and member login links never break.
 */
export function getAppBaseUrl(requestOrigin?: string): string {
  const prodDomainUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim().replace(/\/+$/, "")}`
    : undefined;
  const deploymentUrl = process.env.VERCEL_URL
    ? `https://${process.env.VERCEL_URL.trim().replace(/\/+$/, "")}`
    : undefined;

  // Vercel Cron invokes routes via internal deployment-hash URLs (*.vercel.app), which
  // are gated by Vercel Deployment Protection and return 401 to Gmail's image proxy.
  const isProtectedDeploymentOrigin = (cleaned: string): boolean => {
    if (deploymentUrl && cleaned.toLowerCase() === deploymentUrl.toLowerCase()) {
      return Boolean(
        prodDomainUrl &&
          prodDomainUrl.toLowerCase() !== deploymentUrl.toLowerCase(),
      );
    }
    if (
      prodDomainUrl &&
      cleaned.toLowerCase() !== prodDomainUrl.toLowerCase() &&
      /^https?:\/\/.+-[a-z0-9]{8,}(?:-[a-z0-9-]+)?\.vercel\.app$/i.test(
        cleaned,
      )
    ) {
      return true;
    }
    return false;
  };

  const candidates = [
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    requestOrigin,
    prodDomainUrl,
    deploymentUrl,
  ];

  for (const raw of candidates) {
    const cleaned = raw?.trim().replace(/\/+$/, "");
    if (
      cleaned &&
      /^https?:\/\//i.test(cleaned) &&
      !isLocalOrigin(cleaned) &&
      !isProtectedDeploymentOrigin(cleaned)
    ) {
      return cleaned;
    }
  }

  return DEFAULT_APP_URL;
}

function renderLogoImg(height = 34, baseUrl?: string): string {
  const logoUrl = `${getAppBaseUrl(baseUrl)}/joma-jatra.png`;
  return `<img src="${escapeHtml(logoUrl)}" alt="JomaJatra" height="${height}" style="display:block;height:${height}px;width:auto;border:0;outline:none;text-decoration:none;" />`;
}

function renderReceiptVerificationRow(
  receiptNo: string,
  verificationSig?: string | null,
  appBaseUrl?: string,
): string {
  const verifyHref = `${getAppBaseUrl(appBaseUrl)}${buildReceiptVerifyPath(
    receiptNo,
    verificationSig,
  )}`;
  const cleanSig = verificationSig?.trim().toUpperCase();

  return `
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px;background:#ffffff;border:1px dashed #cbd5e1;border-radius:4px;">
                <tr>
                  <td style="padding:10px 14px;font-size:11px;color:#475569;line-height:1.5;">
                    <strong style="color:#072a1f;">Tamper-Proof Verification</strong>
                    ${
                      cleanSig
                        ? `<div style="font-family:${MONO_STACK};font-size:11px;color:#334155;margin-top:2px;">Seal: <strong>${escapeHtml(cleanSig)}</strong></div>`
                        : ""
                    }
                  </td>
                  <td align="right" valign="middle" style="padding:10px 14px;white-space:nowrap;">
                    <a href="${escapeHtml(verifyHref)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:6px 12px;background:#046c4e;color:#ffffff;font-size:11px;font-weight:600;text-decoration:none;border-radius:4px;">Verify Online &rarr;</a>
                  </td>
                </tr>
              </table>`;
}

/* ==========================================================================
   1. PASSWORD RESET OTP — Ultra-Minimal Security Email (460px)
   ========================================================================== */

export function buildPasswordResetOtpEmail(params: {
  name: string;
  otp: string;
  expiresInMinutes?: number;
}): EmailTemplatePayload {
  const mins = params.expiresInMinutes ?? 10;
  const spacedOtp = params.otp.split("").join(" ");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  ${FONT_LINK}
</head>
<body style="margin:0;padding:0;background:#f4f6f5;font-family:${FONT_STACK};color:#0f172a;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6f5;padding:36px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:460px;background:#ffffff;border:1px solid #dde6e1;border-radius:4px;">
          <tr>
            <td style="padding:28px 30px;">
              <div style="margin-bottom:20px;">
                ${renderLogoImg(32)}
              </div>

              <h1 style="margin:0 0 8px 0;font-size:19px;font-weight:700;color:#072a1f;letter-spacing:-0.2px;line-height:1.3;">
                Your verification code
              </h1>
              <p style="margin:0 0 22px 0;font-size:14px;line-height:1.6;color:#475569;">
                Hi ${escapeHtml(params.name)}, enter the 6-digit code below to reset your password. It expires in <strong style="color:#072a1f;">${mins} minutes</strong>.
              </p>

              <!-- Minimal crisp OTP code strip -->
              <div style="padding:18px 20px;background:#f6faf7;border:1px solid #c6dad0;border-radius:4px;text-align:center;">
                <span style="font-family:${MONO_STACK};font-size:30px;font-weight:700;color:#046c4e;letter-spacing:4px;">
                  ${escapeHtml(spacedOtp)}
                </span>
              </div>

              <p style="margin:22px 0 0 0;font-size:12px;line-height:1.6;color:#64748b;">
                Didn&apos;t request a password reset? You can safely ignore this email — your current password will not change.
              </p>
            </td>
          </tr>
        </table>
        <div style="max-width:460px;margin-top:12px;font-size:11px;color:#94a3b8;text-align:center;">
          JomaJatra Security &bull; Never share this code with anyone
        </div>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: `${params.otp} is your JomaJatra verification code`,
    text: `Hi ${params.name},\n\nYour JomaJatra verification code is: ${params.otp}\nThis code expires in ${mins} minutes.\n\nIf you didn't request this, you can safely ignore this email.`,
    html,
  };
}

/* ==========================================================================
   2. WELCOME NEW MEMBER — Personal Group Invitation + Credentials Card
   ========================================================================== */

export function buildWelcomeMemberEmail(params: {
  name: string;
  email: string;
  temporaryPassword: string;
  role: string;
  addedByName: string;
  joinedAt: Date | string;
  appBaseUrl?: string;
}): EmailTemplatePayload {
  const resolvedBaseUrl = getAppBaseUrl(params.appBaseUrl);
  const loginUrl = `${resolvedBaseUrl}/login`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  ${FONT_LINK}
</head>
<body style="margin:0;padding:0;background:#f2f6f3;font-family:${FONT_STACK};color:#072a1f;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f6f3;padding:32px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#ffffff;border:1px solid #d7e5dd;border-top:3px solid #046c4e;border-radius:5px;overflow:hidden;">
          <!-- Clean White Logo Header -->
          <tr>
            <td style="padding:20px 28px;border-bottom:1px solid #e6efe9;background:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>${renderLogoImg(36, resolvedBaseUrl)}</td>
                  <td align="right" valign="middle" style="font-size:11px;font-weight:600;color:#557066;text-transform:uppercase;letter-spacing:0.6px;">
                    Member Invitation
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Invitation Message -->
          <tr>
            <td style="padding:26px 28px;">
              <h1 style="margin:0 0 10px 0;font-size:20px;font-weight:700;color:#072a1f;letter-spacing:-0.2px;line-height:1.3;">
                Welcome aboard, ${escapeHtml(params.name)}
              </h1>
              <p style="margin:0 0 20px 0;font-size:14px;line-height:1.65;color:#335247;">
                <strong style="color:#072a1f;">${escapeHtml(params.addedByName)}</strong> added you to the JomaJatra group savings ledger as <strong style="color:#046c4e;">${escapeHtml(params.role)}</strong> (joined ${escapeHtml(formatShortDate(params.joinedAt))}).
              </p>

              <!-- Compact Credentials Box (no blue auto-links) -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6faf7;border:1px solid #cfe0d7;border-radius:4px;margin-bottom:22px;">
                <tr>
                  <td style="padding:14px 16px;border-bottom:1px solid #e1ece6;">
                    <div style="font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.7px;color:#557066;">Sign-in Email</div>
                    <div style="font-family:${MONO_STACK};font-size:14px;font-weight:600;color:#072a1f;margin-top:4px;text-decoration:none;">
                      ${formatPlainEmailHtml(params.email)}
                    </div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:14px 16px;">
                    <div style="font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.7px;color:#557066;">Temporary Password</div>
                    <div style="font-family:${MONO_STACK};font-size:16px;font-weight:700;color:#046c4e;margin-top:4px;letter-spacing:0.5px;">
                      ${escapeHtml(params.temporaryPassword)}
                    </div>
                  </td>
                </tr>
              </table>

              <!-- Primary CTA -->
              <div style="margin-bottom:24px;">
                <a href="${escapeHtml(loginUrl)}" style="display:inline-block;padding:11px 22px;background:#046c4e;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:4px;">
                  Sign In to Dashboard &rarr;
                </a>
              </div>

              <!-- Quick 3-step onboarding checklist -->
              <div style="border-top:1px solid #e6efe9;padding-top:18px;">
                <div style="font-size:12px;font-weight:700;color:#072a1f;margin-bottom:8px;">Quick first steps</div>
                <p style="margin:0 0 6px 0;font-size:13px;line-height:1.55;color:#476359;">
                  1. Open <strong>My Profile</strong> and change your temporary password right away.
                </p>
                <p style="margin:0 0 6px 0;font-size:13px;line-height:1.55;color:#476359;">
                  2. Check <strong>Accounts &amp; Transfers</strong> to copy official group bKash / Nagad / Bank numbers.
                </p>
                <p style="margin:0;font-size:13px;line-height:1.55;color:#476359;">
                  3. Submit deposits with proof screenshots and view your live statement anytime.
                </p>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: `Welcome to JomaJatra, ${params.name} — Your Login Credentials`,
    text: `Welcome aboard, ${params.name}!\n\n${params.addedByName} added you to JomaJatra as ${params.role}.\n\nSign-in Email: ${params.email}\nTemporary Password: ${params.temporaryPassword}\nLogin: ${loginUrl}\n\nPlease change your temporary password from My Profile right after signing in.`,
    html,
  };
}

/* ==========================================================================
   3. DEPOSIT RECEIPT (APPROVED = Official Payment Receipt | REJECTED = Action Notice)
   ========================================================================== */

export function buildDepositReceiptEmail(params: {
  memberName: string;
  status: "APPROVED" | "REJECTED";
  amount: number;
  month: string;
  depositDate: Date | string;
  paymentMethod: string;
  paymentAccountName: string;
  trxId?: string | null;
  receiptNo?: string | null;
  verificationSig?: string | null;
  appBaseUrl?: string;
  reviewedByName: string;
  rejectionReason?: string | null;
  newNetBalance?: number;
}): EmailTemplatePayload {
  const methodLabel = formatMethodName(params.paymentMethod);
  const monthLabel = formatMonthText(params.month);
  const dateLabel = formatShortDate(params.depositDate);

  // ---- VARIANT A: OFFICIAL DEPOSIT RECEIPT (Invoice / Voucher Layout) ----
  if (params.status === "APPROVED") {
    const receiptNo =
      params.receiptNo?.trim() ||
      makeReceiptRef("DEP", params.depositDate, params.trxId);

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  ${FONT_LINK}
</head>
<body style="margin:0;padding:0;background:#eef3f0;font-family:${FONT_STACK};color:#072a1f;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef3f0;padding:30px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #cfdcd4;border-top:4px solid #046c4e;border-radius:4px;overflow:hidden;">
          <!-- Crisp Light Letterhead with Full-Color Logo & Receipt Number -->
          <tr>
            <td style="padding:20px 26px;border-bottom:1px solid #e6efe9;background:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    ${renderLogoImg(36)}
                  </td>
                  <td align="right" valign="middle">
                    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#046c4e;">Deposit Receipt</div>
                    <div style="font-family:${MONO_STACK};font-size:13px;font-weight:700;color:#072a1f;margin-top:2px;">${escapeHtml(receiptNo)}</div>
                    <div style="font-size:11px;color:#557066;margin-top:1px;">${escapeHtml(dateLabel)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Hero Amount Stamp -->
          <tr>
            <td style="padding:26px 26px 20px 26px;text-align:center;background:#fafdfb;">
              <div style="display:inline-block;padding:3px 10px;background:#e9f4ef;border:1px solid #b9dacb;border-radius:2px;font-size:10px;font-weight:700;letter-spacing:1.1px;text-transform:uppercase;color:#046c4e;margin-bottom:10px;">
                Paid &bull; Verified Deposit
              </div>
              <div style="font-family:${MONO_STACK};font-size:34px;font-weight:700;color:#072a1f;letter-spacing:-0.5px;line-height:1.15;">
                ${escapeHtml(formatTakaText(params.amount))}
              </div>
              <div style="font-size:13px;color:#557066;margin-top:6px;">
                Received from <strong style="color:#072a1f;">${escapeHtml(params.memberName)}</strong> for <strong style="color:#072a1f;">${escapeHtml(monthLabel)}</strong>
              </div>
            </td>
          </tr>

          <!-- Dashed Paper Receipt Divider -->
          <tr>
            <td style="padding:0 26px;background:#ffffff;">
              <div style="border-top:1px dashed #c4d5cb;height:1px;"></div>
            </td>
          </tr>

          <!-- Itemized Receipt Lines -->
          <tr>
            <td style="padding:20px 26px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;">
                <tr>
                  <td style="padding:7px 0;color:#557066;">Deposited Into</td>
                  <td style="padding:7px 0;text-align:right;font-weight:600;color:#072a1f;">${escapeHtml(params.paymentAccountName)}</td>
                </tr>
                <tr>
                  <td style="padding:7px 0;color:#557066;">Payment Method</td>
                  <td style="padding:7px 0;text-align:right;font-weight:600;color:#072a1f;">${escapeHtml(methodLabel)}</td>
                </tr>
                <tr>
                  <td style="padding:7px 0;color:#557066;">Transaction ID</td>
                  <td style="padding:7px 0;text-align:right;font-family:${MONO_STACK};font-weight:600;color:#072a1f;">${escapeHtml(params.trxId || "Cash / N/A")}</td>
                </tr>
                <tr>
                  <td style="padding:7px 0;color:#557066;">Savings Period</td>
                  <td style="padding:7px 0;text-align:right;font-weight:600;color:#072a1f;">${escapeHtml(monthLabel)}</td>
                </tr>
                <tr>
                  <td style="padding:7px 0;color:#557066;">Verified By</td>
                  <td style="padding:7px 0;text-align:right;font-weight:600;color:#072a1f;">${escapeHtml(params.reviewedByName)}</td>
                </tr>
              </table>

              ${
                params.newNetBalance !== undefined
                  ? `
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background:#f4faf7;border:1px solid #cde2d6;border-radius:4px;">
                <tr>
                  <td style="padding:12px 14px;font-size:12px;font-weight:600;color:#335247;">
                    Your Updated Net Savings Balance
                  </td>
                  <td style="padding:12px 14px;text-align:right;font-family:${MONO_STACK};font-size:16px;font-weight:700;color:#046c4e;">
                    ${escapeHtml(formatTakaText(params.newNetBalance))}
                  </td>
                </tr>
              </table>`
                  : ""
              }
              ${renderReceiptVerificationRow(receiptNo, params.verificationSig, params.appBaseUrl)}
            </td>
          </tr>

          <!-- Minimal Receipt Footer -->
          <tr>
            <td style="padding:14px 26px;background:#fafcfb;border-top:1px solid #e6efe9;font-size:11px;color:#738c82;">
              Keep this receipt for your records &bull; Full statement &amp; proof image available in JomaJatra Audit Trail.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

    const verifyOnlineUrl = `${getAppBaseUrl(params.appBaseUrl)}${buildReceiptVerifyPath(receiptNo, params.verificationSig)}`;
    return {
      subject: `Receipt ${receiptNo} — Deposit of ${formatBdtPlain(params.amount)} Confirmed`,
      text: `JomaJatra Deposit Receipt (${receiptNo})\nDate: ${dateLabel}\n\nMember: ${params.memberName}\nAmount: ${formatBdtPlain(params.amount)}\nMonth: ${monthLabel}\nAccount: ${params.paymentAccountName} (${methodLabel})\nTrxID: ${params.trxId || "N/A"}\nVerified By: ${params.reviewedByName}${params.newNetBalance !== undefined ? `\nUpdated Net Balance: ${formatBdtPlain(params.newNetBalance)}` : ""}${params.verificationSig ? `\nSecurity Seal: ${params.verificationSig}` : ""}\nVerify Online: ${verifyOnlineUrl}`,
      html,
    };
  }

  // ---- VARIANT B: DEPOSIT REJECTED (Action-Required Issue Notice) ----
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  ${FONT_LINK}
</head>
<body style="margin:0;padding:0;background:#f5f5f4;font-family:${FONT_STACK};color:#1c1917;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f4;padding:30px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#ffffff;border:1px solid #e5e5e4;border-top:3px solid #dc2626;border-radius:4px;overflow:hidden;">
          <tr>
            <td style="padding:18px 28px;border-bottom:1px solid #f0efef;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>${renderLogoImg(32)}</td>
                  <td align="right" valign="middle" style="font-size:11px;font-weight:700;color:#b91c1c;text-transform:uppercase;letter-spacing:0.8px;">
                    Action Needed
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;">
              <h1 style="margin:0 0 8px 0;font-size:19px;font-weight:700;color:#0f172a;letter-spacing:-0.2px;line-height:1.3;">
                Your deposit could not be verified
              </h1>
              <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#475569;">
                Hi ${escapeHtml(params.memberName)}, <strong>${escapeHtml(params.reviewedByName)}</strong> reviewed your deposit request for ${escapeHtml(monthLabel)} and marked it as rejected.
              </p>

              <!-- 3-Column Horizontal Transaction Snapshot -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:4px;background:#fafafa;margin-bottom:18px;">
                <tr>
                  <td style="padding:12px 14px;width:33%;border-right:1px solid #e5e7eb;">
                    <div style="font-size:10px;font-weight:600;text-transform:uppercase;color:#6b7280;">Amount</div>
                    <div style="font-family:${MONO_STACK};font-size:14px;font-weight:700;color:#111827;margin-top:3px;">${escapeHtml(formatTakaText(params.amount))}</div>
                  </td>
                  <td style="padding:12px 14px;width:33%;border-right:1px solid #e5e7eb;">
                    <div style="font-size:10px;font-weight:600;text-transform:uppercase;color:#6b7280;">Method</div>
                    <div style="font-size:13px;font-weight:600;color:#111827;margin-top:3px;">${escapeHtml(methodLabel)}</div>
                  </td>
                  <td style="padding:12px 14px;width:34%;">
                    <div style="font-size:10px;font-weight:600;text-transform:uppercase;color:#6b7280;">TrxID</div>
                    <div style="font-family:${MONO_STACK};font-size:12px;font-weight:600;color:#111827;margin-top:3px;word-break:break-all;">${escapeHtml(params.trxId || "N/A")}</div>
                  </td>
                </tr>
              </table>

              <!-- Reviewer's Note with crisp red left bar -->
              <div style="padding:14px 16px;background:#fef2f2;border-left:4px solid #dc2626;border-radius:0 4px 4px 0;margin-bottom:20px;">
                <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#991b1b;margin-bottom:4px;">
                  Reviewer&apos;s Reason
                </div>
                <div style="font-size:13px;line-height:1.6;color:#7f1d1d;">
                  ${escapeHtml(params.rejectionReason || "Payment could not be matched.")}
                </div>
              </div>

              <div style="font-size:13px;line-height:1.6;color:#475569;">
                <strong style="color:#0f172a;">What to do next:</strong> Double-check your payment screenshot and TrxID, then submit a corrected deposit entry from your JomaJatra dashboard (or reach out to ${escapeHtml(params.reviewedByName)}).
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: `Action Needed — Deposit of ${formatBdtPlain(params.amount)} Was Not Verified`,
    text: `Hi ${params.memberName},\n\nYour deposit request of ${formatBdtPlain(params.amount)} (${monthLabel}, ${methodLabel}, TrxID: ${params.trxId || "N/A"}) was rejected by ${params.reviewedByName}.\n\nReason: ${params.rejectionReason || "Payment could not be matched."}\n\nPlease verify the details and resubmit from your dashboard.`,
    html,
  };
}

/* ==========================================================================
   4. RETURN / SETTLEMENT RECEIPT (APPROVED = Payout Voucher | REJECTED = Notice)
   ========================================================================== */

export function buildReturnReceiptEmail(params: {
  memberName: string;
  status: "APPROVED" | "REJECTED";
  amount: number;
  payoutFee?: number;
  returnType: string;
  returnDate: Date | string;
  paymentAccountName?: string | null;
  paymentMethod?: string | null;
  recipientAccount?: string | null;
  trxId?: string | null;
  receiptNo?: string | null;
  verificationSig?: string | null;
  appBaseUrl?: string;
  reviewedByName: string;
  rejectionReason?: string | null;
  newNetBalance?: number;
}): EmailTemplatePayload {
  const isDonation = params.returnType === "DONATED_WAIVER";
  const fee = !isDonation && params.payoutFee && params.payoutFee > 0 ? params.payoutFee : 0;
  const netDisbursed = Math.max(0, params.amount - fee);
  const readableType = params.returnType.replace(/_/g, " ");
  const dateLabel = formatShortDate(params.returnDate);
  const methodLabel = formatMethodName(params.paymentMethod);

  // ---- VARIANT A: OFFICIAL PAYOUT VOUCHER / SETTLEMENT RECEIPT ----
  if (params.status === "APPROVED") {
    const voucherNo =
      params.receiptNo?.trim() ||
      makeReceiptRef(
        isDonation ? "WAV" : "PAY",
        params.returnDate,
        params.trxId,
      );

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  ${FONT_LINK}
</head>
<body style="margin:0;padding:0;background:#eef2f5;font-family:${FONT_STACK};color:#0f172a;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f5;padding:30px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #d1dce5;border-top:4px solid #1e3a4c;border-radius:4px;overflow:hidden;">
          <!-- Crisp Light Voucher Header with Full-Color Logo -->
          <tr>
            <td style="padding:20px 26px;border-bottom:1px solid #e2e8f0;background:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    ${renderLogoImg(36)}
                  </td>
                  <td align="right" valign="middle">
                    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#1e3a4c;">${isDonation ? "Waiver Voucher" : "Payout Voucher"}</div>
                    <div style="font-family:${MONO_STACK};font-size:13px;font-weight:700;color:#0f172a;margin-top:2px;">${escapeHtml(voucherNo)}</div>
                    <div style="font-size:11px;color:#64748b;margin-top:1px;">${escapeHtml(dateLabel)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Hero Payout Amount -->
          <tr>
            <td style="padding:26px 26px 20px 26px;text-align:center;background:#f8fafc;">
              <div style="display:inline-block;padding:3px 10px;background:#fcf4e6;border:1px solid #e8cfa0;border-radius:2px;font-size:10px;font-weight:700;letter-spacing:1.1px;text-transform:uppercase;color:#a15c07;margin-bottom:10px;">
                ${isDonation ? "Waived to Group Fund" : `Disbursed &bull; ${escapeHtml(readableType)}`}
              </div>
              <div style="font-family:${MONO_STACK};font-size:34px;font-weight:700;color:#0f172a;letter-spacing:-0.5px;line-height:1.15;">
                ${escapeHtml(formatTakaText(isDonation ? params.amount : netDisbursed))}
              </div>
              <div style="font-size:13px;color:#475569;margin-top:6px;">
                ${
                  isDonation
                    ? `Waived by <strong style="color:#0f172a;">${escapeHtml(params.memberName)}</strong> to the group fund`
                    : fee > 0
                      ? `Paid net to <strong style="color:#0f172a;">${escapeHtml(params.memberName)}</strong> (${escapeHtml(formatTakaText(params.amount))} settled &minus; ${escapeHtml(formatTakaText(fee))} fee)`
                      : `Paid out to <strong style="color:#0f172a;">${escapeHtml(params.memberName)}</strong>`
                }
              </div>
            </td>
          </tr>

          <!-- Dashed Voucher Divider -->
          <tr>
            <td style="padding:0 26px;">
              <div style="border-top:1px dashed #cbd5e1;height:1px;"></div>
            </td>
          </tr>

          <!-- Voucher Line Items -->
          <tr>
            <td style="padding:20px 26px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;">
                <tr>
                  <td style="padding:7px 0;color:#64748b;">Settlement Type</td>
                  <td style="padding:7px 0;text-align:right;font-weight:600;color:#0f172a;">${escapeHtml(readableType)}</td>
                </tr>
                ${
                  fee > 0
                    ? `
                <tr>
                  <td style="padding:7px 0;color:#64748b;">Gross Settled</td>
                  <td style="padding:7px 0;text-align:right;font-family:${MONO_STACK};font-weight:600;color:#0f172a;">${escapeHtml(formatTakaText(params.amount))}</td>
                </tr>
                <tr>
                  <td style="padding:7px 0;color:#64748b;">Payout Fee (Deducted)</td>
                  <td style="padding:7px 0;text-align:right;font-family:${MONO_STACK};font-weight:600;color:#a15c07;">&minus;${escapeHtml(formatTakaText(fee))}</td>
                </tr>
                <tr>
                  <td style="padding:7px 0;color:#64748b;">Net Disbursed</td>
                  <td style="padding:7px 0;text-align:right;font-family:${MONO_STACK};font-weight:700;color:#046c4e;">${escapeHtml(formatTakaText(netDisbursed))}</td>
                </tr>`
                    : ""
                }
                ${
                  !isDonation && params.paymentAccountName
                    ? `
                <tr>
                  <td style="padding:7px 0;color:#64748b;">Paid From</td>
                  <td style="padding:7px 0;text-align:right;font-weight:600;color:#0f172a;">${escapeHtml(params.paymentAccountName)} (${escapeHtml(methodLabel)})</td>
                </tr>`
                    : ""
                }
                ${
                  !isDonation && params.recipientAccount
                    ? `
                <tr>
                  <td style="padding:7px 0;color:#64748b;">Sent To</td>
                  <td style="padding:7px 0;text-align:right;font-family:${MONO_STACK};font-weight:600;color:#0f172a;">${escapeHtml(params.recipientAccount)}</td>
                </tr>`
                    : ""
                }
                ${
                  !isDonation
                    ? `
                <tr>
                  <td style="padding:7px 0;color:#64748b;">Payout TrxID</td>
                  <td style="padding:7px 0;text-align:right;font-family:${MONO_STACK};font-weight:600;color:#0f172a;">${escapeHtml(params.trxId || "Cash / N/A")}</td>
                </tr>`
                    : ""
                }
                <tr>
                  <td style="padding:7px 0;color:#64748b;">Processed By</td>
                  <td style="padding:7px 0;text-align:right;font-weight:600;color:#0f172a;">${escapeHtml(params.reviewedByName)}</td>
                </tr>
              </table>

              ${
                params.newNetBalance !== undefined
                  ? `
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background:#f8fafc;border:1px solid #d1dce5;border-radius:4px;">
                <tr>
                  <td style="padding:12px 14px;font-size:12px;font-weight:600;color:#334155;">
                    Remaining Member Net Balance
                  </td>
                  <td style="padding:12px 14px;text-align:right;font-family:${MONO_STACK};font-size:16px;font-weight:700;color:#046c4e;">
                    ${escapeHtml(formatTakaText(params.newNetBalance))}
                  </td>
                </tr>
              </table>`
                  : ""
              }
              ${renderReceiptVerificationRow(voucherNo, params.verificationSig, params.appBaseUrl)}
            </td>
          </tr>

          <tr>
            <td style="padding:14px 26px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
              Official JomaJatra payout voucher &bull; Archived in your Member Audit Trail.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

    const verifyOnlineUrl = `${getAppBaseUrl(params.appBaseUrl)}${buildReceiptVerifyPath(voucherNo, params.verificationSig)}`;
    return {
      subject: `Voucher ${voucherNo} — ${isDonation ? "Balance Waiver" : "Return Payout"} of ${formatBdtPlain(isDonation ? params.amount : netDisbursed)}`,
      text: `JomaJatra Payout Voucher (${voucherNo})\nDate: ${dateLabel}\n\nMember: ${params.memberName}\nType: ${readableType}\n${fee > 0 ? `Gross Settled: ${formatBdtPlain(params.amount)}\nPayout Fee (Deducted): ${formatBdtPlain(fee)}\nNet Disbursed: ${formatBdtPlain(netDisbursed)}` : `Amount: ${formatBdtPlain(params.amount)}`}${params.paymentAccountName ? `\nPaid From: ${params.paymentAccountName} (${methodLabel})` : ""}${params.recipientAccount ? `\nSent To: ${params.recipientAccount}` : ""}${params.trxId ? `\nTrxID: ${params.trxId}` : ""}\nProcessed By: ${params.reviewedByName}${params.newNetBalance !== undefined ? `\nRemaining Net Balance: ${formatBdtPlain(params.newNetBalance)}` : ""}${params.verificationSig ? `\nSecurity Seal: ${params.verificationSig}` : ""}\nVerify Online: ${verifyOnlineUrl}`,
      html,
    };
  }

  // ---- VARIANT B: RETURN REQUEST REJECTED ----
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  ${FONT_LINK}
</head>
<body style="margin:0;padding:0;background:#f5f5f4;font-family:${FONT_STACK};color:#1c1917;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f4;padding:30px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#ffffff;border:1px solid #e5e5e4;border-top:3px solid #dc2626;border-radius:4px;overflow:hidden;">
          <tr>
            <td style="padding:18px 28px;border-bottom:1px solid #f0efef;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>${renderLogoImg(32)}</td>
                  <td align="right" valign="middle" style="font-size:11px;font-weight:700;color:#b91c1c;text-transform:uppercase;letter-spacing:0.8px;">
                    Return Declined
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;">
              <h1 style="margin:0 0 8px 0;font-size:19px;font-weight:700;color:#0f172a;letter-spacing:-0.2px;line-height:1.3;">
                Your return request was not approved
              </h1>
              <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#475569;">
                Hi ${escapeHtml(params.memberName)}, <strong>${escapeHtml(params.reviewedByName)}</strong> declined your ${escapeHtml(readableType.toLowerCase())} request on ${escapeHtml(dateLabel)}. Your savings balance was not deducted.
              </p>

              <!-- Compact Horizontal Summary -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:4px;background:#fafafa;margin-bottom:18px;">
                <tr>
                  <td style="padding:12px 14px;width:40%;border-right:1px solid #e5e7eb;">
                    <div style="font-size:10px;font-weight:600;text-transform:uppercase;color:#6b7280;">Requested Amount</div>
                    <div style="font-family:${MONO_STACK};font-size:14px;font-weight:700;color:#111827;margin-top:3px;">${escapeHtml(formatTakaText(params.amount))}</div>
                  </td>
                  <td style="padding:12px 14px;width:60%;">
                    <div style="font-size:10px;font-weight:600;text-transform:uppercase;color:#6b7280;">Recipient Account</div>
                    <div style="font-family:${MONO_STACK};font-size:12px;font-weight:600;color:#111827;margin-top:3px;">${escapeHtml(params.recipientAccount || "Not specified")}</div>
                  </td>
                </tr>
              </table>

              <div style="padding:14px 16px;background:#fef2f2;border-left:4px solid #dc2626;border-radius:0 4px 4px 0;margin-bottom:18px;">
                <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:#991b1b;margin-bottom:4px;">
                  Reviewer&apos;s Note
                </div>
                <div style="font-size:13px;line-height:1.6;color:#7f1d1d;">
                  ${escapeHtml(params.rejectionReason || "Declined by reviewer.")}
                </div>
              </div>

              <div style="font-size:13px;line-height:1.6;color:#475569;">
                You can submit a corrected return request anytime from <strong>Returns &amp; Settlements</strong>.
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: `Return Declined — Request for ${formatBdtPlain(params.amount)}`,
    text: `Hi ${params.memberName},\n\nYour return request of ${formatBdtPlain(params.amount)} was declined by ${params.reviewedByName}. No money was deducted from your balance.\n\nReason: ${params.rejectionReason || "Declined by reviewer."}`,
    html,
  };
}

/* ==========================================================================
   5. ROLE CHANGED / ADMIN TRANSFER — Governance Transition Notice
   ========================================================================== */

function getRoleCapabilities(role: string): string[] {
  if (role === "ADMIN") {
    return [
      "Add, edit, close, settle, and restore group members",
      "Appoint or remove Cashiers, or transfer Admin ownership",
      "Approve all deposit & return requests and restore Trash items",
      "Manage payment accounts, monthly targets, transfers, and charges",
    ];
  }
  if (role === "CASHIER") {
    return [
      "Approve or reject other members' deposit and return requests",
      "Manage payment accounts, monthly group targets, transfers, and charges",
      "Own deposit & return entries still require Admin verification for transparency",
    ];
  }
  return [
    "View transparent group fund summary, monthly savings sheet, and activity logs",
    "Submit flexible deposits with proof screenshots and request returns",
    "Download Excel and PDF personal statements anytime",
  ];
}

export function buildRoleChangedEmail(params: {
  memberName: string;
  previousRole: string;
  newRole: string;
  changedByName: string;
  isAdminTransfer?: boolean;
}): EmailTemplatePayload {
  const capabilities = getRoleCapabilities(params.newRole);
  const bulletHtml = capabilities
    .map(
      (item) =>
        `<li style="margin:0 0 6px 0;font-size:13px;line-height:1.55;color:#334155;">${escapeHtml(item)}</li>`,
    )
    .join("");

  const intro = params.isAdminTransfer
    ? params.newRole === "ADMIN"
      ? `${params.changedByName} transferred sole Admin ownership of JomaJatra to your account.`
      : `Admin ownership has been transferred as requested, and your account is now ${params.newRole}.`
    : `${params.changedByName} updated your group role on JomaJatra.`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  ${FONT_LINK}
</head>
<body style="margin:0;padding:0;background:#f3f5f7;font-family:${FONT_STACK};color:#0f172a;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5f7;padding:30px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#ffffff;border:1px solid #dbe2e8;border-top:3px solid #285a84;border-radius:4px;overflow:hidden;">
          <tr>
            <td style="padding:18px 28px;border-bottom:1px solid #e6ecf0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>${renderLogoImg(32)}</td>
                  <td align="right" valign="middle" style="font-size:11px;font-weight:700;color:#285a84;text-transform:uppercase;letter-spacing:0.7px;">
                    ${params.isAdminTransfer ? "Admin Transfer" : "Role Update"}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 28px;">
              <h1 style="margin:0 0 8px 0;font-size:19px;font-weight:700;color:#0f172a;letter-spacing:-0.2px;line-height:1.3;">
                Hi ${escapeHtml(params.memberName)}, your role is now ${escapeHtml(params.newRole)}
              </h1>
              <p style="margin:0 0 20px 0;font-size:14px;line-height:1.6;color:#475569;">
                ${escapeHtml(intro)}
              </p>

              <!-- Visual Role Transition Strip (OLD -> NEW) -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #d5e0e8;border-radius:4px;margin-bottom:20px;">
                <tr>
                  <td align="center" style="padding:16px 12px;width:42%;">
                    <div style="font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.6px;color:#64748b;">Previous Role</div>
                    <div style="font-size:15px;font-weight:700;color:#475569;margin-top:4px;">${escapeHtml(params.previousRole)}</div>
                  </td>
                  <td align="center" style="padding:16px 4px;width:16%;font-size:18px;font-weight:700;color:#046c4e;">
                    &rarr;
                  </td>
                  <td align="center" style="padding:16px 12px;width:42%;">
                    <div style="font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.6px;color:#64748b;">Current Role</div>
                    <div style="font-size:15px;font-weight:700;color:#046c4e;margin-top:4px;">${escapeHtml(params.newRole)}</div>
                  </td>
                </tr>
              </table>

              <!-- Permissions List -->
              <div style="font-size:12px;font-weight:700;color:#0f172a;margin-bottom:8px;">
                What you can do as ${escapeHtml(params.newRole)}:
              </div>
              <ul style="margin:0 0 18px 0;padding-left:18px;">
                ${bulletHtml}
              </ul>

              <div style="border-top:1px solid #e2e8f0;padding-top:12px;font-size:11px;color:#64748b;">
                Updated by ${escapeHtml(params.changedByName)} on ${escapeHtml(formatShortDate(new Date()))} &bull; Logged in JomaJatra Activity Log.
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: params.isAdminTransfer
      ? `JomaJatra — Admin Ownership Transferred (Now ${params.newRole})`
      : `JomaJatra — Your Role Changed (${params.previousRole} -> ${params.newRole})`,
    text: `Hi ${params.memberName},\n\n${intro}\nRole change: ${params.previousRole} -> ${params.newRole}\nUpdated by: ${params.changedByName}\n\nWhat you can do as ${params.newRole}:\n- ${capabilities.join("\n- ")}`,
    html,
  };
}

/* ==========================================================================
   6. CHARGE / FEE ALLOCATION NOTICE — Transparent Pro-Rata or Direct Debit
   ========================================================================== */

export function buildChargeAllocationEmail(params: {
  memberName: string;
  sourceType: "ACCOUNT_CHARGE" | "TRANSFER_FEE";
  allocationMode: "PRO_RATA_ACTIVE" | "DIRECT_MEMBER";
  title: string;
  chargeDate: Date | string;
  totalChargeAmount: number;
  allocatedAmount: number;
  sharePercent: number;
  memberBalanceSnapshot: number;
  eligibleTotalSnapshot: number;
  recordedByName: string;
  newNetBalance: number;
}): EmailTemplatePayload {
  const dateLabel = formatShortDate(params.chargeDate);
  const isDirect = params.allocationMode === "DIRECT_MEMBER";
  const badgeText = isDirect
    ? "Dedicated Transfer Fee"
    : params.sourceType === "TRANSFER_FEE"
      ? "Shared Transfer Fee (Pro-Rata)"
      : "Shared Account Charge (Pro-Rata)";

  const ruleExplanation = isDirect
    ? "Applied directly to your balance for moving funds for your payout/settlement."
    : `Split pro-rata by balance (${formatTakaText(params.memberBalanceSnapshot)} / ${formatTakaText(params.eligibleTotalSnapshot)} active total = ${params.sharePercent.toFixed(2)}%).`;

  const receiptRef = makeReceiptRef("CHG", params.chargeDate);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  ${FONT_LINK}
</head>
<body style="margin:0;padding:0;background:#eef2f5;font-family:${FONT_STACK};color:#0f172a;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f5;padding:30px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #d1dce5;border-top:4px solid #a15c07;border-radius:4px;overflow:hidden;">
          <tr>
            <td style="padding:20px 26px;border-bottom:1px solid #e2e8f0;background:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>${renderLogoImg(36)}</td>
                  <td align="right" valign="middle">
                    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#a15c07;">Charge Notice</div>
                    <div style="font-family:${MONO_STACK};font-size:13px;font-weight:700;color:#0f172a;margin-top:2px;">${escapeHtml(receiptRef)}</div>
                    <div style="font-size:11px;color:#64748b;margin-top:1px;">${escapeHtml(dateLabel)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:26px 26px 20px 26px;text-align:center;background:#f8fafc;">
              <div style="display:inline-block;padding:3px 10px;background:#fcf4e6;border:1px solid #e8cfa0;border-radius:2px;font-size:10px;font-weight:700;letter-spacing:1.1px;text-transform:uppercase;color:#a15c07;margin-bottom:10px;">
                ${escapeHtml(badgeText)}
              </div>
              <div style="font-family:${MONO_STACK};font-size:32px;font-weight:700;color:#0f172a;letter-spacing:-0.5px;line-height:1.15;">
                &minus;${escapeHtml(formatTakaText(params.allocatedAmount))}
              </div>
              <div style="font-size:13px;color:#475569;margin-top:6px;">
                Deducted from <strong style="color:#0f172a;">${escapeHtml(params.memberName)}</strong>&apos;s balance
              </div>
            </td>
          </tr>

          <tr>
            <td style="padding:0 26px;">
              <div style="border-top:1px dashed #cbd5e1;height:1px;"></div>
            </td>
          </tr>

          <tr>
            <td style="padding:20px 26px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;">
                <tr>
                  <td style="padding:7px 0;color:#64748b;">Charge Details</td>
                  <td style="padding:7px 0;text-align:right;font-weight:600;color:#0f172a;">${escapeHtml(params.title)}</td>
                </tr>
                <tr>
                  <td style="padding:7px 0;color:#64748b;">Total Group Fee</td>
                  <td style="padding:7px 0;text-align:right;font-family:${MONO_STACK};font-weight:600;color:#0f172a;">${escapeHtml(formatTakaText(params.totalChargeAmount))}</td>
                </tr>
                <tr>
                  <td style="padding:7px 0;color:#64748b;">Your Share (${params.sharePercent.toFixed(2)}%)</td>
                  <td style="padding:7px 0;text-align:right;font-family:${MONO_STACK};font-weight:700;color:#a15c07;">&minus;${escapeHtml(formatTakaText(params.allocatedAmount))}</td>
                </tr>
                <tr>
                  <td style="padding:7px 0;color:#64748b;">Recorded By</td>
                  <td style="padding:7px 0;text-align:right;font-weight:600;color:#0f172a;">${escapeHtml(params.recordedByName)}</td>
                </tr>
              </table>

              <div style="margin-top:12px;padding:10px 12px;background:#f8fafc;border-left:3px solid #285a84;font-size:12px;color:#334155;line-height:1.5;">
                ${escapeHtml(ruleExplanation)}
              </div>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background:#f8fafc;border:1px solid #d1dce5;border-radius:4px;">
                <tr>
                  <td style="padding:12px 14px;font-size:12px;font-weight:600;color:#334155;">
                    Updated Member Net Balance
                  </td>
                  <td style="padding:12px 14px;text-align:right;font-family:${MONO_STACK};font-size:16px;font-weight:700;color:#046c4e;">
                    ${escapeHtml(formatTakaText(params.newNetBalance))}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:14px 26px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
              JomaJatra Transparent Charge Ledger &bull; Archived in your Member Audit Trail.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: `Charge Share ${formatBdtPlain(params.allocatedAmount)} — ${params.title}`,
    text: `JomaJatra Charge Notice (${receiptRef})\nDate: ${dateLabel}\n\nMember: ${params.memberName}\nCharge: ${params.title}\nTotal Fee: ${formatBdtPlain(params.totalChargeAmount)}\nYour Share (${params.sharePercent.toFixed(2)}%): -${formatBdtPlain(params.allocatedAmount)}\nRule: ${ruleExplanation}\nRecorded By: ${params.recordedByName}\nUpdated Net Balance: ${formatBdtPlain(params.newNetBalance)}`,
    html,
  };
}

/* ==========================================================================
   7. PENDING DEPOSIT / RETURN APPROVAL ALERT (For Active Cashiers & Admin)
   ========================================================================== */

export function buildPendingApprovalRequestEmail(params: {
  kind: "DEPOSIT" | "RETURN";
  recipientName: string;
  recipientRole: "ADMIN" | "CASHIER";
  requesterName: string;
  requesterRole: string;
  amount: number;
  date: Date | string;
  month?: string;
  returnType?: string;
  paymentAccountName?: string | null;
  paymentMethod?: string | null;
  recipientAccount?: string | null;
  trxId?: string | null;
  noteOrReason?: string | null;
  appBaseUrl?: string;
}): EmailTemplatePayload {
  const isDeposit = params.kind === "DEPOSIT";
  const baseUrl = getAppBaseUrl(params.appBaseUrl);
  const reviewPath = isDeposit
    ? "/dashboard/deposits?status=PENDING"
    : "/dashboard/returns?status=PENDING";
  const reviewUrl = `${baseUrl}${reviewPath}`;
  const dateLabel = formatShortDate(params.date);
  const methodLabel = formatMethodName(params.paymentMethod);
  const accentColor = isDeposit ? "#046c4e" : "#1e3a4c";
  const badgeBg = isDeposit ? "#e9f4ef" : "#fcf4e6";
  const badgeBorder = isDeposit ? "#b7decb" : "#e8cfa0";
  const badgeTextColor = isDeposit ? "#046c4e" : "#a15c07";
  const typeLabel = isDeposit ? "Deposit Request" : "Return Request";
  const isSelfCashierRequest = params.requesterRole === "CASHIER";
  const isAdminRequest = params.requesterRole === "ADMIN";

  const roleGuidance = isSelfCashierRequest
    ? "Note: This request was submitted by a Cashier for themselves and cannot be self-approved."
    : isAdminRequest
      ? isDeposit
        ? "Note: This deposit was submitted by an Admin for themselves and cannot be self-approved while an active Cashier is present."
        : params.recipientRole === "CASHIER"
          ? "Action Required: An Admin submitted this return request for Cashier disbursement. Please approve and mark paid once funds are sent."
          : "Logged as pending Cashier payout disbursement."
      : params.recipientRole === "CASHIER"
        ? "Please verify the payment details and approve or reject this request from the dashboard."
        : "Sent to active Cashiers and Admin so pending requests can be verified or disbursed without delay.";

  const detailRows: Array<{ label: string; value: string; mono?: boolean }> = [
    {
      label: "Requested By",
      value: `${params.requesterName} (${params.requesterRole})`,
    },
    { label: "Request Date", value: dateLabel },
  ];

  if (isDeposit && params.month) {
    detailRows.push({
      label: "Savings Month",
      value: formatMonthText(params.month),
    });
  }
  if (!isDeposit && params.returnType) {
    detailRows.push({
      label: "Return Type",
      value: params.returnType.replace(/_/g, " "),
    });
  }
  if (params.paymentAccountName || params.paymentMethod) {
    detailRows.push({
      label: isDeposit ? "Sent To Account" : "Preferred Method",
      value: params.paymentAccountName
        ? `${params.paymentAccountName} (${methodLabel})`
        : methodLabel,
    });
  }
  if (!isDeposit && params.recipientAccount) {
    detailRows.push({
      label: "Payout Account",
      value: params.recipientAccount,
      mono: true,
    });
  }
  if (params.trxId) {
    detailRows.push({
      label: "Transaction ID",
      value: params.trxId,
      mono: true,
    });
  }
  if (params.noteOrReason) {
    detailRows.push({
      label: isDeposit ? "Member Note" : "Reason",
      value: params.noteOrReason,
    });
  }

  const rowsHtml = detailRows
    .map(
      (row) => `
                <tr>
                  <td style="padding:7px 0;color:#64748b;">${escapeHtml(row.label)}</td>
                  <td style="padding:7px 0;text-align:right;${row.mono ? `font-family:${MONO_STACK};` : ""}font-weight:600;color:#0f172a;word-break:break-word;">${escapeHtml(row.value)}</td>
                </tr>`,
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  ${FONT_LINK}
</head>
<body style="margin:0;padding:0;background:#eef2f5;font-family:${FONT_STACK};color:#0f172a;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f5;padding:30px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #d1dce5;border-top:4px solid ${accentColor};border-radius:4px;overflow:hidden;">
          <tr>
            <td style="padding:20px 26px;border-bottom:1px solid #e2e8f0;background:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>${renderLogoImg(36, params.appBaseUrl)}</td>
                  <td align="right" valign="middle">
                    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#a15c07;">Approval Needed</div>
                    <div style="font-size:12px;font-weight:600;color:#0f172a;margin-top:2px;">${escapeHtml(typeLabel)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:26px 26px 20px 26px;text-align:center;background:#f8fafc;">
              <div style="display:inline-block;padding:3px 10px;background:${badgeBg};border:1px solid ${badgeBorder};border-radius:2px;font-size:10px;font-weight:700;letter-spacing:1.1px;text-transform:uppercase;color:${badgeTextColor};margin-bottom:10px;">
                Pending Verification &bull; ${escapeHtml(typeLabel)}
              </div>
              <div style="font-family:${MONO_STACK};font-size:32px;font-weight:700;color:#0f172a;letter-spacing:-0.5px;line-height:1.15;">
                ${escapeHtml(formatTakaText(params.amount))}
              </div>
              <div style="font-size:13px;color:#475569;margin-top:6px;">
                Submitted by <strong style="color:#0f172a;">${escapeHtml(params.requesterName)}</strong> &bull; Awaiting manager review
              </div>
            </td>
          </tr>

          <tr>
            <td style="padding:0 26px;">
              <div style="border-top:1px dashed #cbd5e1;height:1px;"></div>
            </td>
          </tr>

          <tr>
            <td style="padding:20px 26px;">
              <p style="margin:0 0 12px 0;font-size:13px;color:#334155;">
                Hi ${escapeHtml(params.recipientName)}, a new ${isDeposit ? "deposit" : "return"} request is waiting for approval:
              </p>
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:13px;">
                ${rowsHtml}
              </table>

              <div style="margin-top:14px;padding:10px 12px;background:#f8fafc;border-left:3px solid ${accentColor};font-size:12px;color:#334155;line-height:1.5;">
                ${escapeHtml(roleGuidance)}
              </div>

              <div style="margin-top:18px;text-align:center;">
                <a href="${escapeHtml(reviewUrl)}" style="display:inline-block;padding:11px 22px;background:${accentColor};color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:4px;">
                  Review ${isDeposit ? "Deposit" : "Return"} Request &rarr;
                </a>
              </div>
            </td>
          </tr>

          <tr>
            <td style="padding:14px 26px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
              JomaJatra Approval Alert &bull; Once reviewed, the member will receive an automated confirmation email.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const plainDetails = detailRows
    .map((row) => `${row.label}: ${row.value}`)
    .join("\n");

  return {
    subject: `Approval Needed: ${params.requesterName} requested ${formatBdtPlain(params.amount)} (${typeLabel})`,
    text: `Hi ${params.recipientName},\n\nA new ${typeLabel} requires manager approval:\nAmount: ${formatBdtPlain(params.amount)}\n${plainDetails}\n\n${roleGuidance}\n\nReview here: ${reviewUrl}`,
    html,
  };
}

/* ==========================================================================
   8. ADMIN PASSWORD RESET NOTICE (Sent when Admin assigns a new password)
   ========================================================================== */

export function buildAdminPasswordResetEmail(params: {
  memberName: string;
  email: string;
  newPassword: string;
  mustChangePassword: boolean;
  resetByName: string;
  appBaseUrl?: string;
}): EmailTemplatePayload {
  const resolvedBaseUrl = getAppBaseUrl(params.appBaseUrl);
  const loginUrl = `${resolvedBaseUrl}/login`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  ${FONT_LINK}
</head>
<body style="margin:0;padding:0;background:#f2f6f3;font-family:${FONT_STACK};color:#072a1f;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f6f3;padding:32px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #d7e5dd;border-top:3px solid #046c4e;border-radius:5px;overflow:hidden;">
          <tr>
            <td style="padding:20px 26px;border-bottom:1px solid #e6efe9;background:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>${renderLogoImg(34, resolvedBaseUrl)}</td>
                  <td align="right" valign="middle" style="font-size:11px;font-weight:600;color:#557066;text-transform:uppercase;letter-spacing:0.6px;">
                    Password Reset
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 26px;">
              <h1 style="margin:0 0 8px 0;font-size:19px;font-weight:700;color:#072a1f;">
                Your password was updated by Admin
              </h1>
              <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#335247;">
                Hi ${escapeHtml(params.memberName)}, <strong style="color:#072a1f;">${escapeHtml(params.resetByName)}</strong> has set a new password for your JomaJatra account. All previous active sessions have been signed out for security.
              </p>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6faf7;border:1px solid #cfe0d7;border-radius:4px;margin-bottom:20px;">
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid #e1ece6;">
                    <div style="font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.7px;color:#557066;">Sign-in Email</div>
                    <div style="font-family:${MONO_STACK};font-size:13px;font-weight:600;color:#072a1f;margin-top:3px;">${formatPlainEmailHtml(params.email)}</div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;">
                    <div style="font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.7px;color:#557066;">${params.mustChangePassword ? "Temporary Password" : "New Password"}</div>
                    <div style="font-family:${MONO_STACK};font-size:16px;font-weight:700;color:#046c4e;margin-top:3px;letter-spacing:0.4px;">${escapeHtml(params.newPassword)}</div>
                  </td>
                </tr>
              </table>

              <div style="margin-bottom:18px;">
                <a href="${escapeHtml(loginUrl)}" style="display:inline-block;padding:11px 22px;background:#046c4e;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:4px;">
                  Sign In Now &rarr;
                </a>
              </div>

              <p style="margin:0;font-size:12px;line-height:1.55;color:#64748b;">
                ${params.mustChangePassword ? "After signing in, please open My Profile and set your own private password right away." : "For your security, keep your password private and avoid sharing it in group chats."}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: "JomaJatra — Your Login Password Has Been Updated",
    text: `Hi ${params.memberName},\n\n${params.resetByName} updated your JomaJatra password.\nSign-in Email: ${params.email}\n${params.mustChangePassword ? "Temporary Password" : "New Password"}: ${params.newPassword}\n\nSign in here: ${loginUrl}`,
    html,
  };
}

/* ==========================================================================
   9. AUTOMATED / OFF-SITE DATABASE BACKUP SNAPSHOT EMAIL
   ========================================================================== */

export function buildBackupSnapshotEmail(params: {
  recipientName: string;
  triggerLabel: string;
  filename: string;
  checksumSha256: string;
  compressedBytes: number;
  counts: {
    users: number;
    paymentAccounts: number;
    deposits: number;
    depositReturns: number;
  };
  capturedAt: Date | string;
  encrypted?: boolean;
  appBaseUrl?: string;
}): EmailTemplatePayload {
  const resolvedBaseUrl = getAppBaseUrl(params.appBaseUrl);
  const systemUrl = `${resolvedBaseUrl}/dashboard/system`;
  const kb = Math.max(1, Math.round(params.compressedBytes / 1024));
  const dateLabel = formatShortDate(params.capturedAt);
  const lockBadgeHtml = params.encrypted
    ? `<div style="margin-bottom:14px;padding:9px 12px;border-radius:4px;background:#ecfdf5;border:1px solid #a7f3d0;font-size:12px;color:#065f46;">
        <strong>AES-256-GCM Password Locked:</strong> Your configured backup lock password is required in <em>Restore &amp; Preview</em> to unlock this file.
      </div>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  ${FONT_LINK}
</head>
<body style="margin:0;padding:0;background:#eef2f5;font-family:${FONT_STACK};color:#0f172a;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f5;padding:30px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #d1dce5;border-top:4px solid #046c4e;border-radius:4px;overflow:hidden;">
          <tr>
            <td style="padding:20px 26px;border-bottom:1px solid #e2e8f0;background:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>${renderLogoImg(34, resolvedBaseUrl)}</td>
                  <td align="right" valign="middle">
                    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#046c4e;">Off-Site Backup</div>
                    <div style="font-size:12px;font-weight:600;color:#0f172a;margin-top:2px;">${escapeHtml(dateLabel)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 26px;">
              <h1 style="margin:0 0 8px 0;font-size:18px;font-weight:700;color:#0f172a;">
                JomaJatra Database Snapshot Attached
              </h1>
              <p style="margin:0 0 16px 0;font-size:13px;line-height:1.6;color:#475569;">
                Hi ${escapeHtml(params.recipientName)}, attached is a verified BSON EJSON off-site database snapshot (<strong style="color:#0f172a;">${escapeHtml(params.triggerLabel)}</strong>, ${kb} KB gzip). Keep this file secure — restore from <em>System &amp; Backups</em> whenever needed.
              </p>
              ${lockBadgeHtml}
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:4px;font-size:12px;margin-bottom:18px;">
                <tr>
                  <td style="padding:8px 12px;color:#64748b;">File</td>
                  <td style="padding:8px 12px;text-align:right;font-family:${MONO_STACK};font-weight:600;color:#0f172a;">${escapeHtml(params.filename)}</td>
                </tr>
                <tr>
                  <td style="padding:8px 12px;border-top:1px solid #e2e8f0;color:#64748b;">Protection</td>
                  <td style="padding:8px 12px;border-top:1px solid #e2e8f0;text-align:right;font-weight:600;color:${params.encrypted ? "#046c4e" : "#475569"};">${params.encrypted ? "AES-256-GCM Encrypted" : "Gzipped EJSON (Unencrypted)"}</td>
                </tr>
                <tr>
                  <td style="padding:8px 12px;border-top:1px solid #e2e8f0;color:#64748b;">Records Included</td>
                  <td style="padding:8px 12px;border-top:1px solid #e2e8f0;text-align:right;font-weight:600;color:#0f172a;">${params.counts.users} members &bull; ${params.counts.paymentAccounts} accounts &bull; ${params.counts.deposits} deposits &bull; ${params.counts.depositReturns} returns</td>
                </tr>
                <tr>
                  <td style="padding:8px 12px;border-top:1px solid #e2e8f0;color:#64748b;">SHA-256 Checksum</td>
                  <td style="padding:8px 12px;border-top:1px solid #e2e8f0;text-align:right;font-family:${MONO_STACK};font-size:11px;color:#334155;word-break:break-all;">${escapeHtml(params.checksumSha256)}</td>
                </tr>
              </table>
              <div style="text-align:center;">
                <a href="${escapeHtml(systemUrl)}" style="display:inline-block;padding:10px 20px;background:#046c4e;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:4px;">
                  Open System &amp; Backups &rarr;
                </a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: `JomaJatra Backup Snapshot (${dateLabel}) — ${params.triggerLabel}${params.encrypted ? " [Locked]" : ""}`,
    text: `Hi ${params.recipientName},\n\nAttached is your JomaJatra EJSON backup snapshot (${params.filename}, ${kb} KB).\nProtection: ${params.encrypted ? "AES-256-GCM Encrypted (Backup lock password required to restore)" : "Unencrypted gzipped EJSON"}\nSHA-256: ${params.checksumSha256}\nMembers: ${params.counts.users}, Accounts: ${params.counts.paymentAccounts}, Deposits: ${params.counts.deposits}, Returns: ${params.counts.depositReturns}\n\nManage backups: ${systemUrl}`,
    html,
  };
}

export function buildBackupArchiveSyncEmail(params: {
  recipientName: string;
  encrypted: boolean;
  totalBytes: number;
  batchIndex?: number;
  totalBatches?: number;
  items: Array<{
    capturedAt: Date | string;
    title: string;
    filename: string;
    sizeBytes: number;
  }>;
  appBaseUrl?: string;
}): EmailTemplatePayload {
  const resolvedBaseUrl = getAppBaseUrl(params.appBaseUrl);
  const systemUrl = `${resolvedBaseUrl}/dashboard/system`;
  const totalKb = Math.max(1, Math.round(params.totalBytes / 1024));
  const firstDate = params.items[0]
    ? formatShortDate(params.items[0].capturedAt)
    : "—";
  const lastDate = params.items[params.items.length - 1]
    ? formatShortDate(params.items[params.items.length - 1].capturedAt)
    : "—";
  const batchSuffix =
    params.totalBatches && params.totalBatches > 1 && params.batchIndex
      ? ` (Part ${params.batchIndex}/${params.totalBatches})`
      : "";

  const rowsHtml = params.items
    .map((item, idx) => {
      const kb = Math.max(1, Math.round(item.sizeBytes / 1024));
      return `<tr style="background:${idx % 2 === 0 ? "#ffffff" : "#f8fafc"};">
        <td style="padding:8px 10px;border-top:1px solid #e2e8f0;font-size:12px;color:#0f172a;white-space:nowrap;">${escapeHtml(formatShortDate(item.capturedAt))}</td>
        <td style="padding:8px 10px;border-top:1px solid #e2e8f0;font-size:12px;color:#0f172a;font-weight:600;">${escapeHtml(item.title)}</td>
        <td style="padding:8px 10px;border-top:1px solid #e2e8f0;font-family:${MONO_STACK};font-size:11px;color:#334155;">${escapeHtml(item.filename)}</td>
        <td style="padding:8px 10px;border-top:1px solid #e2e8f0;font-size:11px;color:#475569;text-align:right;white-space:nowrap;">${kb} KB</td>
      </tr>`;
    })
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  ${FONT_LINK}
</head>
<body style="margin:0;padding:0;background:#eef2f5;font-family:${FONT_STACK};color:#0f172a;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f5;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border:1px solid #d1dce5;border-top:4px solid #046c4e;border-radius:4px;overflow:hidden;">
          <tr>
            <td style="padding:18px 24px;border-bottom:1px solid #e2e8f0;background:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>${renderLogoImg(34, resolvedBaseUrl)}</td>
                  <td align="right" valign="middle">
                    <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#046c4e;">Historical Backup Sync${escapeHtml(batchSuffix)}</div>
                    <div style="font-size:12px;font-weight:600;color:#0f172a;margin-top:2px;">${escapeHtml(firstDate)} &rarr; ${escapeHtml(lastDate)}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:22px 24px;">
              <h1 style="margin:0 0 8px 0;font-size:18px;font-weight:700;color:#0f172a;">
                JomaJatra Saved Snapshots Sync (${params.items.length} Files)
              </h1>
              <p style="margin:0 0 14px 0;font-size:13px;line-height:1.6;color:#475569;">
                Hi ${escapeHtml(params.recipientName)}, attached are <strong style="color:#0f172a;">${params.items.length}</strong> database snapshots (${totalKb} KB total) synced from <em>System &amp; Backups</em>.
              </p>
              ${
                params.encrypted
                  ? `<div style="margin-bottom:14px;padding:9px 12px;border-radius:4px;background:#ecfdf5;border:1px solid #a7f3d0;font-size:12px;color:#065f46;">
                      <strong>AES-256-GCM Password Locked:</strong> Every file in this archive requires your backup lock password to restore.
                    </div>`
                  : ""
              }
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:4px;border-collapse:collapse;margin-bottom:18px;">
                <thead>
                  <tr style="background:#f1f5f9;">
                    <th align="left" style="padding:8px 10px;font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;">Date</th>
                    <th align="left" style="padding:8px 10px;font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;">Snapshot</th>
                    <th align="left" style="padding:8px 10px;font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;">File</th>
                    <th align="right" style="padding:8px 10px;font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;">Size</th>
                  </tr>
                </thead>
                <tbody>${rowsHtml}</tbody>
              </table>
              <div style="text-align:center;">
                <a href="${escapeHtml(systemUrl)}" style="display:inline-block;padding:10px 20px;background:#046c4e;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:4px;">
                  Open System &amp; Backups &rarr;
                </a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: `JomaJatra Saved Backups Sync (${firstDate} to ${lastDate}) — ${params.items.length} Files${params.encrypted ? " [Locked]" : ""}${batchSuffix}`,
    text: `Hi ${params.recipientName},\n\nAttached are ${params.items.length} JomaJatra backup snapshots (${totalKb} KB total).\nProtection: ${params.encrypted ? "AES-256-GCM Encrypted (Backup lock password required to restore)" : "Unencrypted gzipped EJSON"}\n\n${params.items.map((item) => `- ${formatShortDate(item.capturedAt)} | ${item.title} | ${item.filename}`).join("\n")}\n\nManage backups: ${systemUrl}`,
    html,
  };
}

/* ==========================================================================
   10. MEMBER SIGN-IN EMAIL CHANGE SECURITY NOTICE
   ========================================================================== */

export function buildMemberEmailChangedEmail(params: {
  memberName: string;
  oldEmail: string;
  newEmail: string;
  changedByName: string;
  recipientType: "OLD" | "NEW";
  appBaseUrl?: string;
}): EmailTemplatePayload {
  const resolvedBaseUrl = getAppBaseUrl(params.appBaseUrl);
  const loginUrl = `${resolvedBaseUrl}/login`;
  const isOldNotice = params.recipientType === "OLD";

  const heading = isOldNotice
    ? "Security Notice: Sign-In Email Changed"
    : "Your JomaJatra Sign-In Email Was Updated";

  const intro = isOldNotice
    ? `Hi ${escapeHtml(params.memberName)}, <strong style="color:#072a1f;">${escapeHtml(params.changedByName)}</strong> changed the sign-in email for your JomaJatra account. All previous active sessions were signed out for your security.`
    : `Hi ${escapeHtml(params.memberName)}, <strong style="color:#072a1f;">${escapeHtml(params.changedByName)}</strong> updated your JomaJatra sign-in email to this address. Use this new email for future logins and password resets.`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  ${FONT_LINK}
</head>
<body style="margin:0;padding:0;background:#f2f6f3;font-family:${FONT_STACK};color:#072a1f;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f6f3;padding:32px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #d7e5dd;border-top:3px solid ${isOldNotice ? "#b45309" : "#046c4e"};border-radius:5px;overflow:hidden;">
          <tr>
            <td style="padding:20px 26px;border-bottom:1px solid #e6efe9;background:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>${renderLogoImg(34, resolvedBaseUrl)}</td>
                  <td align="right" valign="middle" style="font-size:11px;font-weight:600;color:#557066;text-transform:uppercase;letter-spacing:0.6px;">
                    ${isOldNotice ? "Security Alert" : "Email Updated"}
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 26px;">
              <h1 style="margin:0 0 8px 0;font-size:19px;font-weight:700;color:#072a1f;">
                ${heading}
              </h1>
              <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#335247;">
                ${intro}
              </p>

              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6faf7;border:1px solid #cfe0d7;border-radius:4px;margin-bottom:20px;">
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid #e1ece6;">
                    <div style="font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.7px;color:#557066;">Previous Email</div>
                    <div style="font-family:${MONO_STACK};font-size:13px;color:#557066;margin-top:3px;">${formatPlainEmailHtml(params.oldEmail)}</div>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;">
                    <div style="font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.7px;color:#557066;">New Sign-In Email</div>
                    <div style="font-family:${MONO_STACK};font-size:14px;font-weight:700;color:#046c4e;margin-top:3px;">${formatPlainEmailHtml(params.newEmail)}</div>
                  </td>
                </tr>
              </table>

              <div style="margin-bottom:18px;">
                <a href="${escapeHtml(loginUrl)}" style="display:inline-block;padding:11px 22px;background:#046c4e;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:4px;">
                  Sign In Now &rarr;
                </a>
              </div>

              <p style="margin:0;font-size:12px;line-height:1.55;color:#64748b;">
                ${isOldNotice ? "If you did not expect this email change, please contact your group Admin immediately." : "Your financial ledger history and account balance remain unchanged."}
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: isOldNotice
      ? "JomaJatra Security Alert — Sign-In Email Changed"
      : "JomaJatra — Your Sign-In Email Has Been Updated",
    text: `Hi ${params.memberName},\n\n${params.changedByName} updated your JomaJatra sign-in email.\nPrevious Email: ${params.oldEmail}\nNew Sign-In Email: ${params.newEmail}\n\nSign in here: ${loginUrl}`,
    html,
  };
}

/* ==========================================================================
   11. CUSTOM BROADCAST NOTIFICATION EMAIL (Admin / Cashier Studio)
   ========================================================================== */

export function buildCustomNotificationEmail(params: {
  recipientName: string;
  title: string;
  body: string;
  style: "ANNOUNCEMENT" | "CELEBRATION" | "NUDGE" | "URGENT";
  badgeText?: string;
  iconEmoji?: string;
  imageUrl?: string;
  clickUrl?: string;
  actions?: Array<{ title: string; url: string }>;
  senderName: string;
  appBaseUrl?: string;
}): EmailTemplatePayload {
  const resolvedBaseUrl = getAppBaseUrl(params.appBaseUrl);
  const toAbsUrl = (raw?: string) => {
    const val = raw?.trim() || "/dashboard";
    return val.startsWith("http") ? val : `${resolvedBaseUrl}${val.startsWith("/") ? "" : "/"}${val}`;
  };

  const accentMap = {
    ANNOUNCEMENT: { border: "#046c4e", pillBg: "#e9f4ef", pillText: "#046c4e", defaultBadge: "Announcement" },
    CELEBRATION: { border: "#059669", pillBg: "#ecfdf5", pillText: "#065f46", defaultBadge: "Celebration" },
    NUDGE: { border: "#d97706", pillBg: "#fffbeb", pillText: "#92400e", defaultBadge: "Friendly Reminder" },
    URGENT: { border: "#dc2626", pillBg: "#fef2f2", pillText: "#991b1b", defaultBadge: "Urgent Notice" },
  }[params.style];

  const badgeLabel = params.badgeText?.trim() || accentMap.defaultBadge;
  const primaryUrl = toAbsUrl(params.clickUrl);
  const bodyHtml = escapeHtml(params.body).replace(/\r?\n/g, "<br />");

  const imageBlock = params.imageUrl?.trim()
    ? `<tr><td style="padding:0 26px 18px 26px;"><img src="${escapeHtml(toAbsUrl(params.imageUrl.trim()))}" alt="Notification banner" style="display:block;width:100%;height:auto;max-height:360px;object-fit:contain;background:#f8fafc;border-radius:4px;border:1px solid #e2e8f0;" /></td></tr>`
    : "";

  const ctaButtons = (params.actions || [])
    .filter((a) => a.title?.trim())
    .slice(0, 2)
    .map(
      (a, idx) =>
        `<a href="${escapeHtml(toAbsUrl(a.url))}" style="display:inline-block;margin:0 8px 8px 0;padding:10px 18px;background:${idx === 0 ? accentMap.border : "#f8fafc"};color:${idx === 0 ? "#ffffff" : "#072a1f"};border:1px solid ${idx === 0 ? accentMap.border : "#cbd5e1"};font-size:13px;font-weight:600;text-decoration:none;border-radius:4px;">${escapeHtml(a.title.trim())}</a>`,
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${escapeHtml(params.title)} — JomaJatra</title>
  ${FONT_LINK}
</head>
<body style="margin:0;padding:0;background:#f2f6f3;font-family:${FONT_STACK};color:#072a1f;-webkit-font-smoothing:antialiased;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f6f3;padding:32px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #d7e5dd;border-top:4px solid ${accentMap.border};border-radius:5px;overflow:hidden;">
          <tr>
            <td style="padding:18px 26px;border-bottom:1px solid #e6efe9;background:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td>${renderLogoImg(34, resolvedBaseUrl)}</td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:4px 10px;background:${accentMap.pillBg};color:${accentMap.pillText};border-radius:99px;font-size:11px;font-weight:700;letter-spacing:0.4px;">
                      ${escapeHtml(badgeLabel)}
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px 26px 14px 26px;">
              <p style="margin:0 0 8px 0;font-size:12px;color:#557066;">Hi ${escapeHtml(params.recipientName)},</p>
              <h1 style="margin:0 0 12px 0;font-size:20px;font-weight:700;color:#072a1f;line-height:1.3;">
                ${params.iconEmoji ? `${escapeHtml(params.iconEmoji)} ` : ""}${escapeHtml(params.title)}
              </h1>
              <p style="margin:0;font-size:14px;line-height:1.65;color:#335247;">
                ${bodyHtml}
              </p>
            </td>
          </tr>
          ${imageBlock}
          <tr>
            <td style="padding:4px 26px 24px 26px;">
              ${ctaButtons || `<a href="${escapeHtml(primaryUrl)}" style="display:inline-block;padding:10px 20px;background:${accentMap.border};color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;border-radius:4px;">Open JomaJatra &rarr;</a>`}
              <p style="margin:14px 0 0 0;font-size:11px;color:#64748b;">
                Sent by ${escapeHtml(params.senderName)} to active JomaJatra group members.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: `${params.title} — JomaJatra (${badgeLabel})`,
    text: `Hi ${params.recipientName},\n\n${params.title}\n\n${params.body}\n\nOpen JomaJatra: ${primaryUrl}\n\nSent by ${params.senderName} to active JomaJatra group members.`,
    html,
  };
}
