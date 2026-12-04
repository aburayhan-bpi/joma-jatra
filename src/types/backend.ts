/**
 * Centralized JomaJatra Backend Types & Enums
 * Pure Money Management MVP domain constants shared across models, validations, and APIs.
 */

/* ==========================================================================
   USER & RBAC MODULE
   ========================================================================== */

export const USER_ROLES = ["ADMIN", "CASHIER", "MEMBER"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const USER_STATUSES = ["ACTIVE", "INACTIVE"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export const DEFAULT_USER_ROLE: UserRole = "MEMBER";
export const DEFAULT_USER_STATUS: UserStatus = "ACTIVE";

export const MEMBER_DEACTIVATE_ACTIONS = [
  "SETTLE_AND_CLOSE",
  "DEACTIVATE_ONLY",
  "DONATE_AND_CLOSE",
] as const;
export type MemberDeactivateAction = (typeof MEMBER_DEACTIVATE_ACTIONS)[number];

/* ==========================================================================
   PAYMENT ACCOUNTS & LEGAL BD METHODS
   ========================================================================== */

export const PAYMENT_METHODS = [
  "CASH",
  "BKASH",
  "NAGAD",
  "ROCKET",
  "UPAY",
  "CELLFIN",
  "BANK_TRANSFER",
] as const;
export type PaymentMethodType = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_ACCOUNT_TYPES = [
  "CASH",
  "PERSONAL",
  "AGENT",
  "BANK",
] as const;
export type PaymentAccountType = (typeof PAYMENT_ACCOUNT_TYPES)[number];

/* ==========================================================================
   DEPOSITS & RETURNS MODULE
   ========================================================================== */

export const TRANSACTION_STATUSES = [
  "PENDING",
  "APPROVED",
  "REJECTED",
] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export const ENTRY_SOURCES = [
  "MEMBER_REQUEST",
  "ADMIN_MANUAL",
  "CASHIER_MANUAL",
] as const;
export type EntrySource = (typeof ENTRY_SOURCES)[number];

export const RETURN_TYPES = [
  "PARTIAL",
  "FULL_SETTLEMENT",
  "DONATED_WAIVER",
] as const;
export type ReturnType = (typeof RETURN_TYPES)[number];

/* ==========================================================================
   AUDIT / ACTIVITY LOG MODULE
   ========================================================================== */

export const ACTIVITY_ACTIONS = [
  "CREATED",
  "UPDATED",
  "APPROVED",
  "REJECTED",
  "DEACTIVATED",
  "SETTLED",
  "RESTORED",
  "DELETED",
  "ROLE_CHANGED",
  "LOGIN",
  "PASSWORD_CHANGED",
] as const;
export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

export const ACTIVITY_ENTITIES = [
  "USER",
  "PAYMENT_ACCOUNT",
  "MONTHLY_TARGET",
  "DEPOSIT",
  "RETURN",
  "TRANSFER",
  "CHARGE",
  "AUTH",
  "SYSTEM",
  "NOTIFICATION",
] as const;
export type ActivityEntity = (typeof ACTIVITY_ENTITIES)[number];

export const BACKUP_TRIGGERS = [
  "MANUAL",
  "AUTO_CRON",
  "PRE_RESTORE",
  "IMPORTED",
] as const;
export type BackupTrigger = (typeof BACKUP_TRIGGERS)[number];

/* ==========================================================================
   CHARGES & FEE ALLOCATION MODULE
   ========================================================================== */

export const TRANSFER_FEE_BEARER_TYPES = [
  "SHARED_PRO_RATA",
  "SPECIFIC_MEMBER",
] as const;
export type TransferFeeBearerType = (typeof TRANSFER_FEE_BEARER_TYPES)[number];

export const CHARGE_ALLOCATION_MODES = [
  "PRO_RATA_ACTIVE",
  "DIRECT_MEMBER",
] as const;
export type ChargeAllocationMode = (typeof CHARGE_ALLOCATION_MODES)[number];

export const CHARGE_ALLOCATION_SOURCES = [
  "ACCOUNT_CHARGE",
  "TRANSFER_FEE",
] as const;
export type ChargeAllocationSource = (typeof CHARGE_ALLOCATION_SOURCES)[number];

/* ==========================================================================
   PUSH & MULTI-CHANNEL NOTIFICATION MODULE
   ========================================================================== */

export const NOTIFICATION_STYLES = [
  "ANNOUNCEMENT",
  "CELEBRATION",
  "NUDGE",
  "URGENT",
] as const;
export type NotificationStyle = (typeof NOTIFICATION_STYLES)[number];

export const NOTIFICATION_AUDIENCES = [
  "ALL_ACTIVE",
  "UNPAID_THIS_MONTH",
  "MANAGERS",
  "MEMBERS_ONLY",
  "CUSTOM_USERS",
] as const;
export type NotificationAudience = (typeof NOTIFICATION_AUDIENCES)[number];

export const NOTIFICATION_CHANNELS = ["PUSH", "EMAIL", "BOTH"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const PUSH_DELIVERY_STATUSES = [
  "DISPATCHED",
  "SHOWN",
  "CLICKED",
  "NO_DEVICE",
  "FAILED",
  "SKIPPED",
] as const;
export type PushDeliveryStatus = (typeof PUSH_DELIVERY_STATUSES)[number];

export const EMAIL_DELIVERY_STATUSES = ["SENT", "FAILED", "SKIPPED"] as const;
export type EmailDeliveryStatus = (typeof EMAIL_DELIVERY_STATUSES)[number];

export const AUTO_NOTIFICATION_EVENT_KEYS = [
  "DEPOSIT_SUBMITTED",
  "DEPOSIT_REVIEWED",
  "RETURN_REQUESTED",
  "RETURN_REVIEWED",
  "ACCOUNT_CHARGE",
  "GROUP_MISSION",
  "SECURITY_ALERT",
] as const;
export type AutoNotificationEventKey =
  (typeof AUTO_NOTIFICATION_EVENT_KEYS)[number];

/* ==========================================================================
   SITE CONFIGURATION MODULE
   ========================================================================== */

export const ANNOUNCEMENT_TONES = ["INFO", "WARNING", "URGENT"] as const;
export type AnnouncementTone = (typeof ANNOUNCEMENT_TONES)[number];
