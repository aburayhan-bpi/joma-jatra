import { ANNOUNCEMENT_TONES } from "@/types/backend";
import { ISiteConfig } from "@/types/global";
import mongoose, { Document, Model, Schema } from "mongoose";

export interface ISystemSettingsDocument extends Document {
  key: string;
  autoBackupEnabled: boolean;
  retentionCount: number;
  emailBackupOnAuto: boolean;
  backupRecipientEmail: string;
  emailBackupEncryptionEnabled: boolean;
  emailBackupPassphraseEnc?: string;
  lastAutoBackupAt?: Date | null;
  lastAutoBackupStatus?: "SUCCESS" | "FAILED" | null;
  lastAutoBackupMessage?: string | null;
  groupMissionTitle?: string;
  groupMissionTargetAmount?: number;
  groupMissionDeadline?: Date | null;
  autoNotificationRules?: Array<{
    key: string;
    enabled: boolean;
    titleTemplate: string;
    bodyTemplate: string;
  }>;
  siteConfig?: Partial<ISiteConfig>;
  updatedBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const siteConfigSchema = new Schema<ISiteConfig>(
  {
    siteName: { type: String, trim: true, maxlength: 50 },
    shortName: { type: String, trim: true, maxlength: 25 },
    tagline: { type: String, trim: true, maxlength: 140 },
    headerSubtitle: { type: String, trim: true, maxlength: 60 },
    logoUrl: { type: String, trim: true, maxlength: 1000 },
    iconLogoUrl: { type: String, trim: true, maxlength: 1000 },
    supportEmail: { type: String, trim: true, lowercase: true, maxlength: 120 },
    earlyBirdCutoffDay: { type: Number, min: 1, max: 15 },
    quickDepositAmounts: { type: [Number], default: undefined },
    announcementEnabled: { type: Boolean },
    announcementTone: { type: String, enum: ANNOUNCEMENT_TONES },
    announcementText: { type: String, trim: true, maxlength: 220 },
    auditFreezeEnabled: { type: Boolean },
    auditFreezeReason: { type: String, trim: true, maxlength: 200 },
  },
  { _id: false },
);

const systemSettingsSchema = new Schema<ISystemSettingsDocument>(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: "backup_policy",
    },
    autoBackupEnabled: {
      type: Boolean,
      default: true,
    },
    retentionCount: {
      type: Number,
      default: 14,
      min: 3,
      max: 30,
    },
    emailBackupOnAuto: {
      type: Boolean,
      default: false,
    },
    backupRecipientEmail: {
      type: String,
      trim: true,
      lowercase: true,
      default: "",
    },
    emailBackupEncryptionEnabled: {
      type: Boolean,
      default: false,
    },
    emailBackupPassphraseEnc: {
      type: String,
      default: "",
      select: false,
    },
    lastAutoBackupAt: {
      type: Date,
      default: null,
    },
    lastAutoBackupStatus: {
      type: String,
      enum: ["SUCCESS", "FAILED", null],
      default: null,
    },
    lastAutoBackupMessage: {
      type: String,
      trim: true,
      default: null,
    },
    groupMissionTitle: {
      type: String,
      trim: true,
      maxlength: 80,
      default: "",
    },
    groupMissionTargetAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    groupMissionDeadline: {
      type: Date,
      default: null,
    },
    autoNotificationRules: {
      type: [
        {
          _id: false,
          key: { type: String, required: true },
          enabled: { type: Boolean, default: true },
          titleTemplate: { type: String, required: true, trim: true },
          bodyTemplate: { type: String, required: true, trim: true },
        },
      ],
      default: [],
    },
    siteConfig: {
      type: siteConfigSchema,
      default: undefined,
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

// Refresh cached Mongoose model during Next.js dev hot-reload if schema gained new fields
if (
  mongoose.models.SystemSettings &&
  (!mongoose.models.SystemSettings.schema.path("groupMissionTitle") ||
    !mongoose.models.SystemSettings.schema.path("autoNotificationRules") ||
    !mongoose.models.SystemSettings.schema.path("siteConfig.siteName") ||
    !mongoose.models.SystemSettings.schema.path("emailBackupEncryptionEnabled"))
) {
  mongoose.deleteModel("SystemSettings");
}

export const SystemSettingsModel: Model<ISystemSettingsDocument> =
  mongoose.models.SystemSettings ||
  mongoose.model<ISystemSettingsDocument>("SystemSettings", systemSettingsSchema);
