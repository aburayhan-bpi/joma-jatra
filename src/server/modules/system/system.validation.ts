import {
  formatBackupRecipientEmails,
  MAX_BACKUP_RECIPIENT_EMAILS,
  parseBackupRecipientEmails,
} from "@/lib/backup-recipients";
import { isSafeBrandImageUrl } from "@/lib/site-config";
import { ANNOUNCEMENT_TONES } from "@/types/backend";
import { z } from "zod";

export const updateBackupPolicySchema = z.object({
  autoBackupEnabled: z.boolean().optional(),
  retentionCount: z.number().int().min(3).max(30).optional(),
  emailBackupOnAuto: z.boolean().optional(),
  backupRecipientEmail: z
    .string()
    .transform((raw) => raw.trim())
    .superRefine((raw, ctx) => {
      if (!raw) return;
      const emails = parseBackupRecipientEmails(raw);
      if (emails.length > MAX_BACKUP_RECIPIENT_EMAILS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `You can configure up to ${MAX_BACKUP_RECIPIENT_EMAILS} backup recipient emails`,
        });
        return;
      }
      const invalidEmail = emails.find(
        (email) => !z.string().email().safeParse(email).success,
      );
      if (invalidEmail) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Please enter a valid backup recipient email (${invalidEmail})`,
        });
      }
    })
    .transform((raw) =>
      raw ? formatBackupRecipientEmails(parseBackupRecipientEmails(raw)) : "",
    )
    .optional(),
  emailBackupEncryptionEnabled: z.boolean().optional(),
  emailBackupPassphrase: z
    .string()
    .max(128, "Backup lock password must not exceed 128 characters")
    .refine((val) => val === "" || val.length >= 6, {
      message: "Backup lock password must be at least 6 characters",
    })
    .optional(),
});

export const syncBackupsEmailSchema = z.object({
  onlyExtraEmails: z.boolean().optional().default(false),
});

export const createSystemBackupSchema = z.object({
  title: z.string().trim().min(2).max(140).optional(),
  note: z.string().trim().max(300).optional().default(""),
  sendEmailCopy: z.boolean().optional().default(false),
});

export const exportSystemBackupSchema = z
  .object({
    mode: z.enum(["live", "saved"]).default("live"),
    backupId: z.string().trim().optional(),
    includeCredentials: z.boolean().optional().default(true),
    adminPassword: z.string().optional(),
    passphrase: z.string().optional(),
    compressed: z.boolean().optional().default(false),
  })
  .superRefine((data, ctx) => {
    if (data.mode === "saved" && !data.backupId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["backupId"],
        message: "Please specify which saved snapshot to export",
      });
    }
    if (data.includeCredentials && !data.adminPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["adminPassword"],
        message:
          "Admin password is required to export a full recovery backup containing login credentials",
      });
    }
    if (data.passphrase && data.passphrase.length < 6) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["passphrase"],
        message: "Encryption passphrase must be at least 6 characters",
      });
    }
  });

export const previewRestoreSchema = z
  .object({
    source: z.enum(["file", "snapshot"]),
    rawContent: z.string().optional(),
    backupId: z.string().trim().optional(),
    passphrase: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.source === "file" && !data.rawContent?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rawContent"],
        message: "Please select or upload a valid backup file",
      });
    }
    if (data.source === "snapshot" && !data.backupId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["backupId"],
        message: "Please select a saved snapshot to preview",
      });
    }
  });

export const executeRestoreSchema = z
  .object({
    source: z.enum(["file", "snapshot"]),
    rawContent: z.string().optional(),
    backupId: z.string().trim().optional(),
    passphrase: z.string().optional(),
    adminPassword: z.string().min(1, "Admin password is required to restore"),
    confirmText: z.string().trim(),
    createPreRestoreBackup: z.boolean().optional().default(true),
  })
  .superRefine((data, ctx) => {
    if (data.confirmText !== "RESTORE") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["confirmText"],
        message: 'Please type "RESTORE" exactly to confirm database restore',
      });
    }
    if (data.source === "file" && !data.rawContent?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rawContent"],
        message: "Please select a valid backup file",
      });
    }
    if (data.source === "snapshot" && !data.backupId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["backupId"],
        message: "Please select a saved snapshot to restore",
      });
    }
  });

const brandImageUrlSchema = z
  .string()
  .trim()
  .max(1000, "Image URL is too long")
  .refine((val) => isSafeBrandImageUrl(val), {
    message: "Please provide a valid internal path (/...) or http(s) image URL",
  });

export const updateSiteConfigSchema = z
  .object({
    siteName: z.string().trim().min(2, "Site name must be at least 2 characters").max(50).optional(),
    shortName: z.string().trim().min(2, "Short name must be at least 2 characters").max(25).optional(),
    tagline: z.string().trim().min(2, "Tagline must be at least 2 characters").max(140).optional(),
    headerSubtitle: z.string().trim().min(2).max(60).optional(),
    logoUrl: brandImageUrlSchema.optional(),
    iconLogoUrl: brandImageUrlSchema.optional(),
    supportEmail: z
      .union([
        z.literal(""),
        z
          .string()
          .trim()
          .max(120, "Support email must not exceed 120 characters")
          .email("Please enter a valid support email"),
      ])
      .optional(),
    earlyBirdCutoffDay: z.number().int().min(1).max(15).optional(),
    quickDepositAmounts: z
      .array(z.number().positive("Amounts must be positive").max(10000000))
      .min(1, "Keep at least 1 quick amount preset")
      .max(8, "Maximum 8 quick amount presets allowed")
      .optional(),
    announcementEnabled: z.boolean().optional(),
    announcementTone: z.enum(ANNOUNCEMENT_TONES).optional(),
    announcementText: z.string().trim().max(220).optional(),
    auditFreezeEnabled: z.boolean().optional(),
    auditFreezeReason: z.string().trim().max(200).optional(),
  })
  .superRefine((data, ctx) => {
    if (
      data.announcementEnabled &&
      data.announcementText !== undefined &&
      !data.announcementText.trim()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["announcementText"],
        message: "Please enter an announcement message before enabling the banner",
      });
    }
  });
