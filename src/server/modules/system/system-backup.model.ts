import { BACKUP_TRIGGERS, BackupTrigger } from "@/types/backend";
import { ISystemBackupCounts } from "@/types/global";
import mongoose, { Document, Model, Schema } from "mongoose";

export interface ISystemBackupDocument extends Document {
  title: string;
  trigger: BackupTrigger;
  format: string;
  schemaVersion: number;
  includeCredentials: boolean;
  checksumSha256: string;
  compressedData: Buffer;
  uncompressedBytes: number;
  compressedBytes: number;
  counts: ISystemBackupCounts;
  note?: string;
  createdBy?: mongoose.Types.ObjectId | null;
  isDeleted: boolean;
  deletedAt?: Date | null;
  deletedBy?: mongoose.Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const countsSchema = new Schema<ISystemBackupCounts>(
  {
    users: { type: Number, default: 0 },
    paymentAccounts: { type: Number, default: 0 },
    deposits: { type: Number, default: 0 },
    depositReturns: { type: Number, default: 0 },
    accountTransfers: { type: Number, default: 0 },
    accountCharges: { type: Number, default: 0 },
    chargeAllocations: { type: Number, default: 0 },
    monthlyTargets: { type: Number, default: 0 },
    activityLogs: { type: Number, default: 0 },
  },
  { _id: false },
);

const systemBackupSchema = new Schema<ISystemBackupDocument>(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    trigger: {
      type: String,
      enum: BACKUP_TRIGGERS,
      default: "MANUAL",
    },
    format: {
      type: String,
      default: "jomajatra-ejson-v1",
      trim: true,
    },
    schemaVersion: {
      type: Number,
      default: 1,
    },
    includeCredentials: {
      type: Boolean,
      default: true,
    },
    checksumSha256: {
      type: String,
      required: true,
      trim: true,
    },
    compressedData: {
      type: Buffer,
      required: true,
      select: false,
    },
    uncompressedBytes: {
      type: Number,
      required: true,
      min: 0,
    },
    compressedBytes: {
      type: Number,
      required: true,
      min: 0,
    },
    counts: {
      type: countsSchema,
      required: true,
    },
    note: {
      type: String,
      trim: true,
      default: "",
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
    deletedBy: {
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

systemBackupSchema.index({ isDeleted: 1, createdAt: -1 });
systemBackupSchema.index({ trigger: 1, isDeleted: 1, createdAt: -1 });

export const SystemBackupModel: Model<ISystemBackupDocument> =
  mongoose.models.SystemBackup ||
  mongoose.model<ISystemBackupDocument>("SystemBackup", systemBackupSchema);
