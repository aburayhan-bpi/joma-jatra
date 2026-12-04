import {
  EMAIL_DELIVERY_STATUSES,
  EmailDeliveryStatus,
  NOTIFICATION_AUDIENCES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_STYLES,
  NotificationAudience,
  NotificationChannel,
  NotificationStyle,
  PUSH_DELIVERY_STATUSES,
  PushDeliveryStatus,
  USER_ROLES,
  UserRole,
} from "@/types/backend";
import mongoose, { Document, Model, Schema } from "mongoose";

export interface INotificationRecipientSubdoc {
  userId: mongoose.Types.ObjectId;
  name: string;
  email: string;
  role: UserRole;
  pushStatus: PushDeliveryStatus;
  emailStatus: EmailDeliveryStatus;
  devicesTargeted: number;
  pushAcceptedCount: number;
  pushShownAt?: Date | null;
  clickedAt?: Date | null;
  emailSentAt?: Date | null;
  lastError?: string | null;
}

export interface INotificationCampaignDocument extends Document {
  title: string;
  body: string;
  style: NotificationStyle;
  badgeText: string;
  iconEmoji: string;
  imageUrl: string;
  clickUrl: string;
  actions: Array<{ title: string; url: string }>;
  audience: NotificationAudience;
  targetUserIds: mongoose.Types.ObjectId[];
  channel: NotificationChannel;
  requireInteraction: boolean;
  silent: boolean;
  sentBy: mongoose.Types.ObjectId;
  sentByRole: UserRole;
  dispatchCount: number;
  lastSentAt?: Date | null;
  recipients: INotificationRecipientSubdoc[];
  isDeleted: boolean;
  deletedAt?: Date | null;
  deletedBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const recipientSchema = new Schema<INotificationRecipientSubdoc>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    role: { type: String, enum: USER_ROLES, required: true },
    pushStatus: {
      type: String,
      enum: PUSH_DELIVERY_STATUSES,
      default: "SKIPPED",
    },
    emailStatus: {
      type: String,
      enum: EMAIL_DELIVERY_STATUSES,
      default: "SKIPPED",
    },
    devicesTargeted: { type: Number, default: 0 },
    pushAcceptedCount: { type: Number, default: 0 },
    pushShownAt: { type: Date, default: null },
    clickedAt: { type: Date, default: null },
    emailSentAt: { type: Date, default: null },
    lastError: { type: String, trim: true, default: null },
  },
  { _id: false },
);

const notificationCampaignSchema = new Schema<INotificationCampaignDocument>(
  {
    title: { type: String, required: true, trim: true, maxlength: 140 },
    body: { type: String, required: true, trim: true, maxlength: 1000 },
    style: {
      type: String,
      enum: NOTIFICATION_STYLES,
      default: "ANNOUNCEMENT",
    },
    badgeText: { type: String, trim: true, maxlength: 40, default: "" },
    iconEmoji: { type: String, trim: true, maxlength: 16, default: "" },
    imageUrl: { type: String, trim: true, maxlength: 1000, default: "" },
    clickUrl: { type: String, trim: true, maxlength: 300, default: "/dashboard" },
    actions: {
      type: [
        {
          _id: false,
          title: { type: String, required: true, trim: true, maxlength: 32 },
          url: { type: String, required: true, trim: true, maxlength: 300 },
        },
      ],
      default: [],
    },
    audience: {
      type: String,
      enum: NOTIFICATION_AUDIENCES,
      default: "ALL_ACTIVE",
    },
    targetUserIds: {
      type: [{ type: Schema.Types.ObjectId, ref: "User" }],
      default: [],
    },
    channel: {
      type: String,
      enum: NOTIFICATION_CHANNELS,
      default: "BOTH",
    },
    requireInteraction: { type: Boolean, default: false },
    silent: { type: Boolean, default: false },
    sentBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    sentByRole: { type: String, enum: USER_ROLES, required: true },
    dispatchCount: { type: Number, default: 1 },
    lastSentAt: { type: Date, default: Date.now, index: true },
    recipients: { type: [recipientSchema], default: [] },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date, default: null },
    deletedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

notificationCampaignSchema.index({ isDeleted: 1, lastSentAt: -1 });
notificationCampaignSchema.index({ "recipients.userId": 1, isDeleted: 1, lastSentAt: -1 });

export const NotificationCampaignModel: Model<INotificationCampaignDocument> =
  mongoose.models.NotificationCampaign ||
  mongoose.model<INotificationCampaignDocument>(
    "NotificationCampaign",
    notificationCampaignSchema,
  );
