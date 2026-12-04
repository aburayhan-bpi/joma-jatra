import mongoose, { Document, Model, Schema } from "mongoose";

export interface IPushSubscriptionDocument extends Document {
  userId: mongoose.Types.ObjectId;
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  deviceLabel: string;
  platform: "desktop" | "mobile";
  userAgent: string;
  isActive: boolean;
  lastSuccessAt?: Date | null;
  lastError?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const pushSubscriptionSchema = new Schema<IPushSubscriptionDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    endpoint: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    deviceLabel: {
      type: String,
      trim: true,
      default: "Browser Device",
      maxlength: 120,
    },
    platform: {
      type: String,
      enum: ["desktop", "mobile"],
      default: "desktop",
    },
    userAgent: {
      type: String,
      trim: true,
      default: "",
      maxlength: 300,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    lastSuccessAt: {
      type: Date,
      default: null,
    },
    lastError: {
      type: String,
      trim: true,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

pushSubscriptionSchema.index({ userId: 1, isActive: 1 });

export const PushSubscriptionModel: Model<IPushSubscriptionDocument> =
  mongoose.models.PushSubscription ||
  mongoose.model<IPushSubscriptionDocument>(
    "PushSubscription",
    pushSubscriptionSchema,
  );
