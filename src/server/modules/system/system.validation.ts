import { z } from "zod";

export const updateBackupPolicySchema = z.object({
  autoBackupEnabled: z.boolean().optional(),
  retentionCount: z.number().int().min(3).max(30).optional(),
  emailBackupOnAuto: z.boolean().optional(),
  backupRecipientEmail: z
    .union([
      z.literal(""),
      z.string().trim().email("Please enter a valid backup recipient email"),
    ])
    .optional(),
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
