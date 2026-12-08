import { DEFAULT_SITE_CONFIG } from "@/lib/site-config";
import type { ISiteConfig } from "@/types/global";
import nodemailer from "nodemailer";
import { serverEnv } from "../core/env";
import { getSiteConfigCachedOrDirect } from "../modules/system/site-config.service";

export interface EmailAttachment {
  filename: string;
  content: Buffer | string;
  contentType?: string;
}

export interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
}

let cachedTransporter: nodemailer.Transporter | null = null;
let cachedTransportKey = "";

function getTransporter(): nodemailer.Transporter {
  const key = `${serverEnv.smtpHost}:${serverEnv.smtpPort}:${serverEnv.smtpUser}`;
  if (cachedTransporter && cachedTransportKey === key) {
    return cachedTransporter;
  }

  cachedTransporter = nodemailer.createTransport({
    host: serverEnv.smtpHost,
    port: serverEnv.smtpPort,
    secure: serverEnv.smtpPort === 465,
    auth: {
      user: serverEnv.smtpUser,
      pass: serverEnv.smtpPass,
    },
  });
  cachedTransportKey = key;
  return cachedTransporter;
}

/**
 * Sends transactional email via SMTP when configured.
 * In development without SMTP credentials, logs a clear fallback notice so auth flows remain testable.
 */
function escapeEmailHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Applies dynamic Site Configuration branding (site name & uploaded logo URL)
 * to pre-rendered transactional email templates without breaking URLs or HTML escaping.
 */
export function applySiteBrandingToEmail(
  options: Pick<SendEmailOptions, "subject" | "html" | "text">,
  siteConfig: Pick<ISiteConfig, "siteName" | "logoUrl">,
): { subject: string; html: string; text?: string } {
  const siteName = siteConfig.siteName?.trim() || DEFAULT_SITE_CONFIG.siteName;
  const logoUrl = siteConfig.logoUrl?.trim() || DEFAULT_SITE_CONFIG.logoUrl;

  let subject = options.subject;
  let html = options.html;
  let text = options.text;

  if (siteName !== DEFAULT_SITE_CONFIG.siteName) {
    subject = subject.replace(/\bJomaJatra\b/g, siteName);
    if (typeof text === "string") {
      text = text.replace(/\bJomaJatra\b/g, siteName);
    }
    html = html.replace(/\bJomaJatra\b/g, escapeEmailHtml(siteName));
  }

  if (logoUrl && logoUrl !== "/joma-jatra.png") {
    const safeLogoHtml = escapeEmailHtml(logoUrl);
    if (/^https?:\/\//i.test(logoUrl)) {
      html = html.replace(
        /https?:\/\/[^"'\s<>]+\/joma-jatra\.png(?=["'\s])/g,
        safeLogoHtml,
      );
    } else if (logoUrl.startsWith("/")) {
      html = html.replace(/\/joma-jatra\.png(?=["'\s])/g, safeLogoHtml);
    }
  }

  return { subject, html, text };
}

export async function sendEmail(options: SendEmailOptions): Promise<boolean> {
  let siteConfig: ISiteConfig = DEFAULT_SITE_CONFIG;
  try {
    siteConfig = await getSiteConfigCachedOrDirect();
  } catch {
    // Non-fatal fallback so emails still send if DB lookup fails unexpectedly
  }

  const branded = applySiteBrandingToEmail(options, siteConfig);
  const replyTo = siteConfig.supportEmail?.trim() || serverEnv.smtpUser;
  const siteName = siteConfig.siteName?.trim() || DEFAULT_SITE_CONFIG.siteName;
  const fromHeader =
    siteName !== DEFAULT_SITE_CONFIG.siteName &&
    /\bJomaJatra\b/.test(serverEnv.smtpFrom)
      ? serverEnv.smtpFrom.replace(/\bJomaJatra\b/g, siteName.replace(/"/g, ""))
      : serverEnv.smtpFrom;

  if (!serverEnv.smtpHost || !serverEnv.smtpUser || !serverEnv.smtpPass) {
    if (process.env.NODE_ENV !== "production") {
      console.info(
        `[EMAIL_DEV_FALLBACK] To: ${options.to} | Reply-To: ${replyTo || "none"} | Subject: ${branded.subject}\n${branded.text || ""}`,
      );
    } else {
      console.error(
        `[EMAIL_UNCONFIGURED] SMTP credentials missing; skipped "${branded.subject}" to ${options.to}`,
      );
    }
    return false;
  }

  const transporter = getTransporter();

  await transporter.sendMail({
    from: fromHeader,
    replyTo,
    to: options.to,
    subject: branded.subject,
    html: branded.html,
    text: branded.text,
    attachments: options.attachments,
  });

  return true;
}

/**
 * Non-fatal wrapper for notification emails (receipts, welcome, role updates).
 * Ensures a temporary SMTP/network glitch never rolls back or fails a financial API call.
 */
export async function safeSendEmail(options: SendEmailOptions): Promise<boolean> {
  try {
    return await sendEmail(options);
  } catch (err) {
    console.error(
      `[EMAIL_ERROR] Failed sending "${options.subject}" to ${options.to}:`,
      err,
    );
    return false;
  }
}
