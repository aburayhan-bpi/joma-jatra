import {
  AUTO_NOTIFICATION_EVENT_KEYS,
  NOTIFICATION_AUDIENCES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_STYLES,
} from "@/types/backend";
import { z } from "zod";
import { safeImageUrlSchema } from "../../shared/validation-helpers";

const safeAppUrlSchema = z
  .string()
  .trim()
  .max(300)
  .refine(
    (v) =>
      v === "" ||
      (v.startsWith("/") && !v.startsWith("//")) ||
      v.startsWith("https://"),
    "Destination URL must be an internal path (e.g. /dashboard) or https URL",
  );

const notificationActionSchema = z.object({
  title: z.string().trim().min(1).max(32),
  url: safeAppUrlSchema.default("/dashboard"),
});

export const subscribePushSchema = z.object({
  endpoint: z.string().trim().url("Invalid push endpoint URL").max(1500),
  keys: z.object({
    p256dh: z.string().trim().min(10).max(500),
    auth: z.string().trim().min(6).max(200),
  }),
  deviceLabel: z.string().trim().max(120).optional().default("Browser Device"),
  platform: z.enum(["desktop", "mobile"]).optional().default("desktop"),
});

export const unsubscribePushSchema = z.object({
  endpoint: z.string().trim().optional(),
  subscriptionId: z.string().trim().optional(),
});

export const updateNotificationPrefsSchema = z.object({
  allowApprovals: z.boolean().optional(),
  allowTransactions: z.boolean().optional(),
  allowCharges: z.boolean().optional(),
  allowMilestones: z.boolean().optional(),
  allowAnnouncements: z.boolean().optional(),
});

export const createNotificationCampaignSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, "Title must be at least 2 characters")
      .max(140, "Title cannot exceed 140 characters"),
    body: z
      .string()
      .trim()
      .min(2, "Message body must be at least 2 characters")
      .max(1000, "Message body cannot exceed 1000 characters"),
    style: z.enum(NOTIFICATION_STYLES).optional().default("ANNOUNCEMENT"),
    badgeText: z.string().trim().max(40).optional().default(""),
    iconEmoji: z.string().trim().max(16).optional().default(""),
    imageUrl: safeImageUrlSchema.optional().default(""),
    clickUrl: safeAppUrlSchema.optional().default("/dashboard"),
    actions: z.array(notificationActionSchema).max(2).optional().default([]),
    audience: z.enum(NOTIFICATION_AUDIENCES).optional().default("ALL_ACTIVE"),
    targetUserIds: z.array(z.string().trim()).optional().default([]),
    channel: z.enum(NOTIFICATION_CHANNELS).optional().default("BOTH"),
    requireInteraction: z.boolean().optional().default(false),
    silent: z.boolean().optional().default(false),
  })
  .refine(
    (data) =>
      data.audience !== "CUSTOM_USERS" || data.targetUserIds.length > 0,
    {
      message: "Please select at least one recipient member",
      path: ["targetUserIds"],
    },
  );

export const updateNotificationCampaignSchema = z
  .object({
    title: z.string().trim().min(2).max(140).optional(),
    body: z.string().trim().min(2).max(1000).optional(),
    style: z.enum(NOTIFICATION_STYLES).optional(),
    badgeText: z.string().trim().max(40).optional(),
    iconEmoji: z.string().trim().max(16).optional(),
    imageUrl: safeImageUrlSchema.optional(),
    clickUrl: safeAppUrlSchema.optional(),
    actions: z.array(notificationActionSchema).max(2).optional(),
    audience: z.enum(NOTIFICATION_AUDIENCES).optional(),
    targetUserIds: z.array(z.string().trim()).optional(),
    channel: z.enum(NOTIFICATION_CHANNELS).optional(),
    requireInteraction: z.boolean().optional(),
    silent: z.boolean().optional(),
    resendMode: z
      .enum(["NONE", "ALL", "FAILED_ONLY", "SINGLE_USER"])
      .optional()
      .default("NONE"),
    targetUserId: z.string().trim().optional(),
  })
  .refine(
    (data) =>
      data.audience !== "CUSTOM_USERS" ||
      (data.targetUserIds && data.targetUserIds.length > 0),
    {
      message: "Please select at least one recipient member",
      path: ["targetUserIds"],
    },
  )
  .refine(
    (data) =>
      data.resendMode !== "SINGLE_USER" || Boolean(data.targetUserId),
    {
      message: "targetUserId is required when resending to a single member",
      path: ["targetUserId"],
    },
  );

export const notificationAckSchema = z.object({
  campaignId: z.string().trim().min(1),
  userId: z.string().trim().min(1),
  ackToken: z.string().trim().min(16),
  event: z.enum(["SHOWN", "CLICKED"]),
});

export const updateAutoRulesSchema = z.object({
  rules: z
    .array(
      z.object({
        key: z.enum(AUTO_NOTIFICATION_EVENT_KEYS),
        enabled: z.boolean(),
        titleTemplate: z.string().trim().min(2).max(140),
        bodyTemplate: z.string().trim().min(2).max(400),
      }),
    )
    .min(1),
});
