import crypto from "node:crypto";
import zlib from "node:zlib";
import {
  formatBackupRecipientEmails,
  parseBackupRecipientEmails,
  resolveBackupRecipients,
} from "@/lib/backup-recipients";
import { BackupTrigger } from "@/types/backend";
import {
  ISystemBackupCounts,
  ISystemBackupPolicy,
  ISystemHealthSummary,
} from "@/types/global";
import mongoose from "mongoose";
import { badRequest, notFound, unauthorized } from "../../core/app-error";
import {
  AuthUser,
  signAccessToken,
  signRefreshToken,
} from "../../core/auth-guard";
import { connectDB } from "../../core/db";
import { serverEnv } from "../../core/env";
import { safeSendEmail } from "../../shared/email";
import { buildBackupSnapshotEmail } from "../../shared/email-templates";
import { toObjectId } from "../../shared/normalize";
import {
  buildPaginationMeta,
  buildSearchFilter,
  PaginationQuery,
} from "../../shared/pagination";
import { ActivityLogModel } from "../activity-logs/activity-log.model";
import { logActivity } from "../activity-logs/activity-log.service";
import { AccountChargeModel } from "../charges/account-charge.model";
import { ChargeAllocationModel } from "../charges/charge-allocation.model";
import { DepositModel } from "../deposits/deposit.model";
import { UserModel } from "../members/user.model";
import { MonthlyTargetModel } from "../monthly-targets/monthly-target.model";
import { PaymentAccountModel } from "../payment-accounts/payment-account.model";
import { DepositReturnModel } from "../returns/deposit-return.model";
import { AccountTransferModel } from "../transfers/account-transfer.model";
import {
  BACKUP_COLLECTION_KEYS,
  BackupCollectionKey,
  buildBackupEnvelope,
  parseAndValidateBackupEnvelope,
  RawBackupCollections,
} from "./backup-codec";
import { SystemBackupModel } from "./system-backup.model";
import { SystemSettingsModel } from "./system-settings.model";
import { invalidateSiteConfigCache } from "./site-config.service";
import { resolveRuntimeTopology } from "./runtime-topology";

const COLLECTION_MODELS: Record<
  BackupCollectionKey,
  mongoose.Model<any> // eslint-disable-line @typescript-eslint/no-explicit-any
> = {
  users: UserModel,
  paymentAccounts: PaymentAccountModel,
  deposits: DepositModel,
  depositReturns: DepositReturnModel,
  accountTransfers: AccountTransferModel,
  accountCharges: AccountChargeModel,
  chargeAllocations: ChargeAllocationModel,
  monthlyTargets: MonthlyTargetModel,
  activityLogs: ActivityLogModel,
};

function maskMongoHost(uri: string): string {
  try {
    const parsed = new URL(uri.replace(/^mongodb\+srv:\/\//i, "https://").replace(/^mongodb:\/\//i, "http://"));
    return parsed.hostname ? `***@${parsed.hostname}` : "Connected cluster";
  } catch {
    return "Connected MongoDB cluster";
  }
}

async function readLiveCounts(): Promise<ISystemBackupCounts> {
  const [
    users,
    paymentAccounts,
    deposits,
    depositReturns,
    accountTransfers,
    accountCharges,
    chargeAllocations,
    monthlyTargets,
    activityLogs,
  ] = await Promise.all([
    UserModel.countDocuments({}),
    PaymentAccountModel.countDocuments({}),
    DepositModel.countDocuments({}),
    DepositReturnModel.countDocuments({}),
    AccountTransferModel.countDocuments({}),
    AccountChargeModel.countDocuments({}),
    ChargeAllocationModel.countDocuments({}),
    MonthlyTargetModel.countDocuments({}),
    ActivityLogModel.countDocuments({}),
  ]);

  return {
    users,
    paymentAccounts,
    deposits,
    depositReturns,
    accountTransfers,
    accountCharges,
    chargeAllocations,
    monthlyTargets,
    activityLogs,
  };
}

async function readLiveRawCollections(): Promise<RawBackupCollections> {
  const entries = await Promise.all(
    BACKUP_COLLECTION_KEYS.map(async (key) => {
      const docs = (await COLLECTION_MODELS[key].collection
        .find({})
        .toArray()) as Record<string, unknown>[];
      return [key, docs] as const;
    }),
  );

  return Object.fromEntries(entries) as RawBackupCollections;
}

async function getOrInitPolicyDoc() {
  const existing = await SystemSettingsModel.findOne({ key: "backup_policy" });
  if (existing) return existing;
  return SystemSettingsModel.create({ key: "backup_policy" });
}

function serializePolicy(
  doc: Awaited<ReturnType<typeof getOrInitPolicyDoc>>,
): ISystemBackupPolicy {
  return {
    autoBackupEnabled: doc.autoBackupEnabled,
    retentionCount: doc.retentionCount,
    emailBackupOnAuto: doc.emailBackupOnAuto,
    backupRecipientEmail: formatBackupRecipientEmails(
      parseBackupRecipientEmails(doc.backupRecipientEmail),
    ),
    lastAutoBackupAt: doc.lastAutoBackupAt?.toISOString() ?? null,
    lastAutoBackupStatus: doc.lastAutoBackupStatus ?? null,
    lastAutoBackupMessage: doc.lastAutoBackupMessage ?? null,
  };
}

async function verifyAdminPassword(actorId: string, password: string) {
  const adminDoc = await UserModel.findById(actorId).select("+password");
  if (!adminDoc || adminDoc.isDeleted || adminDoc.status !== "ACTIVE") {
    throw unauthorized("Active Admin account not found");
  }
  const matches = await adminDoc.comparePassword(password);
  if (!matches) {
    throw badRequest("Incorrect Admin login password. Action cancelled.");
  }
  return adminDoc;
}

async function pruneAutoSnapshots(retentionCount: number) {
  const stale = await SystemBackupModel.find({
    trigger: { $in: ["AUTO_CRON", "PRE_RESTORE"] },
    isDeleted: false,
  })
    .sort({ createdAt: -1 })
    .skip(retentionCount)
    .select("_id")
    .lean();

  if (stale.length > 0) {
    await SystemBackupModel.deleteMany({
      _id: { $in: stale.map((item) => item._id) },
    });
  }
}

/**
 * Returns read-only live database health metrics, collection counts, storage usage,
 * masked host info (zero secret exposure), and current Auto-Backup policy.
 */
export async function getSystemOverview(requestHeaders?: Headers | null) {
  await connectDB();

  const db = mongoose.connection.db;
  const start = Date.now();
  let connected = false;
  if (db) {
    await db.admin().ping();
    connected = true;
  }
  const latencyMs = Date.now() - start;

  let helloDoc: Record<string, unknown> | null = null;
  if (db) {
    try {
      helloDoc = (await db.admin().command({ hello: 1 })) as Record<
        string,
        unknown
      >;
    } catch {
      // Non-fatal: topology still resolves gracefully from host + runtime env
    }
  }

  let storage: ISystemHealthSummary["storage"] = {
    dataSizeBytes: null,
    storageSizeBytes: null,
    indexSizeBytes: null,
  };
  if (db) {
    try {
      const stats = await db.stats();
      storage = {
        dataSizeBytes:
          typeof stats.dataSize === "number" ? stats.dataSize : null,
        storageSizeBytes:
          typeof stats.storageSize === "number" ? stats.storageSize : null,
        indexSizeBytes:
          typeof stats.indexSize === "number" ? stats.indexSize : null,
      };
    } catch {
      // Non-fatal: some Atlas shared tiers limit dbStats permissions
    }
  }

  const [collections, policyDoc] = await Promise.all([
    readLiveCounts(),
    getOrInitPolicyDoc(),
  ]);

  const maskedHost = maskMongoHost(serverEnv.mongodbUri);
  const topology = resolveRuntimeTopology({
    headers: requestHeaders,
    helloDoc,
    maskedHost,
  });

  const health: ISystemHealthSummary = {
    connected,
    latencyMs,
    dbName: db?.databaseName || "jomajatra",
    maskedHost,
    collections,
    storage,
    cronConfigured: Boolean(process.env.CRON_SECRET?.trim()),
    smtpConfigured: Boolean(
      serverEnv.smtpHost && serverEnv.smtpUser && serverEnv.smtpPass,
    ),
    checkedAt: new Date().toISOString(),
    topology,
  };

  return {
    health,
    policy: serializePolicy(policyDoc),
  };
}

export async function updateSystemBackupPolicy(
  actor: AuthUser,
  input: {
    autoBackupEnabled?: boolean;
    retentionCount?: number;
    emailBackupOnAuto?: boolean;
    backupRecipientEmail?: string;
  },
) {
  await connectDB();
  const policyDoc = await getOrInitPolicyDoc();

  const before = serializePolicy(policyDoc);

  if (input.autoBackupEnabled !== undefined) {
    policyDoc.autoBackupEnabled = input.autoBackupEnabled;
  }
  if (input.retentionCount !== undefined) {
    policyDoc.retentionCount = input.retentionCount;
  }
  if (input.emailBackupOnAuto !== undefined) {
    policyDoc.emailBackupOnAuto = input.emailBackupOnAuto;
  }
  if (input.backupRecipientEmail !== undefined) {
    policyDoc.backupRecipientEmail = formatBackupRecipientEmails(
      parseBackupRecipientEmails(input.backupRecipientEmail),
    );
  }
  policyDoc.updatedBy = toObjectId(actor.id, "actorId");
  await policyDoc.save();

  const after = serializePolicy(policyDoc);

  await logActivity({
    entityType: "SYSTEM",
    entityId: policyDoc._id,
    action: "UPDATED",
    summary: `${actor.name} updated system auto-backup policy (Auto: ${after.autoBackupEnabled ? "ON" : "OFF"}, Retention: ${after.retentionCount}, Email Copy: ${after.emailBackupOnAuto ? "ON" : "OFF"})`,
    changes: {
      before: before as unknown as Record<string, unknown>,
      after: after as unknown as Record<string, unknown>,
    },
    performedBy: actor.id,
  });

  return after;
}

export async function listSystemBackups({
  pagination,
  trigger,
  onlyDeleted = false,
}: {
  pagination: PaginationQuery;
  trigger?: string;
  onlyDeleted?: boolean;
}) {
  await connectDB();

  const filter: Record<string, unknown> = {
    isDeleted: onlyDeleted,
    ...buildSearchFilter(pagination.search, [
      "title",
      "note",
      "trigger",
      "checksumSha256",
    ]),
  };
  if (trigger) {
    filter.trigger = trigger;
  }

  const [items, total] = await Promise.all([
    SystemBackupModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .populate("createdBy", "name email role")
      .lean(),
    SystemBackupModel.countDocuments(filter),
  ]);

  return {
    items: items.map((doc) => ({ ...doc, id: doc._id.toString() })),
    meta: buildPaginationMeta(total, pagination.page, pagination.limit),
  };
}

function buildExportFilename(
  includeCredentials: boolean,
  isEncrypted: boolean,
  compressed: boolean,
) {
  const datePart = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const scope = includeCredentials ? "full" : "audit";
  const ext = compressed
    ? ".json.gz"
    : isEncrypted
      ? ".jjbackup.json"
      : ".ejson.json";
  return `jomajatra-${scope}-backup-${datePart}${ext}`;
}

/**
 * Captures and stores a gzipped EJSON snapshot in MongoDB (and optionally emails
 * an off-site gzipped copy to Admin).
 */
export async function createSystemBackup(
  actor: AuthUser | null,
  input: {
    trigger?: BackupTrigger;
    title?: string;
    note?: string;
    sendEmailCopy?: boolean;
  },
  appBaseUrl?: string,
) {
  await connectDB();

  const trigger: BackupTrigger = input.trigger || "MANUAL";
  const [rawCollections, rawSystemSettings] = await Promise.all([
    readLiveRawCollections(),
    SystemSettingsModel.collection.findOne({ key: "backup_policy" }),
  ]);
  const { envelope, checksumSha256, counts } = buildBackupEnvelope({
    rawCollections,
    systemSettings: rawSystemSettings as Record<string, unknown> | null,
    exportedBy: actor
      ? { id: actor.id, name: actor.name }
      : { name: "Automated Daily Cron" },
    includeCredentials: true,
    note: input.note || "",
  });

  const jsonText = JSON.stringify(envelope, null, 2);
  const jsonBuf = Buffer.from(jsonText, "utf8");
  const compressedData = zlib.gzipSync(jsonBuf);

  const dateStamp = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date());

  const defaultTitle =
    trigger === "AUTO_CRON"
      ? `Auto Daily Backup — ${dateStamp}`
      : trigger === "PRE_RESTORE"
        ? `Pre-Restore Safety Snapshot — ${dateStamp}`
        : `Manual Snapshot — ${dateStamp}`;

  const created = await SystemBackupModel.create({
    title: input.title || defaultTitle,
    trigger,
    format: envelope.format,
    schemaVersion: envelope.schemaVersion,
    includeCredentials: true,
    checksumSha256,
    compressedData,
    uncompressedBytes: jsonBuf.length,
    compressedBytes: compressedData.length,
    counts,
    note: input.note || "",
    createdBy: actor ? toObjectId(actor.id, "actorId") : null,
  });

  const policyDoc = await getOrInitPolicyDoc();
  await pruneAutoSnapshots(policyDoc.retentionCount);

  if (actor) {
    await logActivity({
      entityType: "SYSTEM",
      entityId: created._id,
      action: "CREATED",
      summary: `${actor.name} created ${trigger.toLowerCase()} system backup "${created.title}" (${counts.deposits} deposits, ${counts.users} users)`,
      performedBy: actor.id,
    });
  }

  if (input.sendEmailCopy) {
    const activeAdmin = await UserModel.findOne({
      role: "ADMIN",
      status: "ACTIVE",
      isDeleted: false,
    })
      .select("name email")
      .lean();
    const recipients = resolveBackupRecipients(
      policyDoc.backupRecipientEmail,
      activeAdmin?.email,
    );

    if (recipients.length > 0) {
      const filename = buildExportFilename(true, false, true);
      const triggerLabel =
        trigger === "AUTO_CRON" ? "Scheduled Daily Cron" : "Manual Snapshot";

      // Deliver independently so one mailbox glitch does not block secondary backup inboxes
      await Promise.allSettled(
        recipients.map((targetEmail) => {
          const isPrimaryAdmin =
            Boolean(activeAdmin?.email) &&
            targetEmail === activeAdmin!.email.trim().toLowerCase();

          return safeSendEmail({
            to: targetEmail,
            ...buildBackupSnapshotEmail({
              recipientName: isPrimaryAdmin
                ? activeAdmin?.name || "Admin"
                : "Admin",
              triggerLabel,
              filename,
              checksumSha256,
              compressedBytes: compressedData.length,
              counts,
              capturedAt: created.createdAt,
              appBaseUrl,
            }),
            attachments: [
              {
                filename,
                content: compressedData,
                contentType: "application/gzip",
              },
            ],
          });
        }),
      );
    }
  }

  const saved = await SystemBackupModel.findById(created._id)
    .populate("createdBy", "name email role")
    .lean();
  return saved ? { ...saved, id: saved._id.toString() } : null;
}

/**
 * Exports either the live DB or a saved snapshot as EJSON (optionally AES-256-GCM
 * passphrase-encrypted or gzip-compressed). Requires Admin password when exporting credentials.
 */
export async function exportSystemBackupFile(
  actor: AuthUser,
  input: {
    mode: "live" | "saved";
    backupId?: string;
    includeCredentials: boolean;
    adminPassword?: string;
    passphrase?: string;
    compressed: boolean;
  },
) {
  await connectDB();

  if (input.includeCredentials) {
    await verifyAdminPassword(actor.id, input.adminPassword || "");
  }

  let rawCollections: RawBackupCollections;
  let rawSystemSettings: Record<string, unknown> | null = null;
  let note = "";
  let exportedAt: string | undefined;

  if (input.mode === "saved") {
    const snapshot = await SystemBackupModel.findOne({
      _id: toObjectId(input.backupId!, "backupId"),
      isDeleted: false,
    }).select("+compressedData");
    if (!snapshot) {
      throw notFound("Backup snapshot not found");
    }

    const decompressed = zlib.gunzipSync(snapshot.compressedData).toString("utf8");
    const parsed = parseAndValidateBackupEnvelope(decompressed);
    rawCollections = parsed.collections;
    rawSystemSettings = parsed.systemSettings;
    note = snapshot.note || snapshot.title;
    exportedAt = parsed.exportedAt;
  } else {
    const [collectionsData, settingsData] = await Promise.all([
      readLiveRawCollections(),
      SystemSettingsModel.collection.findOne({ key: "backup_policy" }),
    ]);
    rawCollections = collectionsData;
    rawSystemSettings = settingsData as Record<string, unknown> | null;
  }

  const { envelope, checksumSha256, counts } = buildBackupEnvelope({
    rawCollections,
    systemSettings: rawSystemSettings,
    exportedBy: { id: actor.id, name: actor.name },
    includeCredentials: input.includeCredentials,
    note,
    passphrase: input.passphrase,
    exportedAt,
  });

  const isEncrypted = Boolean(input.passphrase && input.passphrase.trim());
  const jsonText = JSON.stringify(envelope, null, 2);
  const filename = buildExportFilename(
    input.includeCredentials,
    isEncrypted,
    input.compressed,
  );

  await logActivity({
    entityType: "SYSTEM",
    action: "CREATED",
    summary: `${actor.name} exported ${input.mode === "saved" ? "saved snapshot" : "live database"} (${input.includeCredentials ? "full recovery" : "sanitized audit"}${isEncrypted ? ", passphrase-encrypted" : ""})`,
    performedBy: actor.id,
  });

  if (input.compressed) {
    const gz = zlib.gzipSync(Buffer.from(jsonText, "utf8"));
    return {
      filename,
      mimeType: "application/gzip",
      encoding: "base64" as const,
      content: gz.toString("base64"),
      checksumSha256,
      isEncrypted,
      includeCredentials: input.includeCredentials,
      counts,
    };
  }

  return {
    filename,
    mimeType: "application/json",
    encoding: "utf8" as const,
    content: jsonText,
    checksumSha256,
    isEncrypted,
    includeCredentials: input.includeCredentials,
    counts,
  };
}

async function resolveRestoreSourceText(input: {
  source: "file" | "snapshot";
  rawContent?: string;
  backupId?: string;
}): Promise<string> {
  if (input.source === "file") {
    return input.rawContent || "";
  }

  const snapshot = await SystemBackupModel.findOne({
    _id: toObjectId(input.backupId!, "backupId"),
    isDeleted: false,
  }).select("+compressedData");
  if (!snapshot) {
    throw notFound("Saved backup snapshot not found");
  }

  return zlib.gunzipSync(snapshot.compressedData).toString("utf8");
}

/**
 * Dry-Run validation & diff preview before any database mutation happens.
 */
export async function previewSystemRestore(
  input: {
    source: "file" | "snapshot";
    rawContent?: string;
    backupId?: string;
    passphrase?: string;
  },
) {
  await connectDB();

  const rawText = await resolveRestoreSourceText(input);
  const parsed = parseAndValidateBackupEnvelope(rawText, input.passphrase);
  const currentCounts = await readLiveCounts();

  return {
    canRestore: parsed.blockingErrors.length === 0,
    format: parsed.format,
    schemaVersion: parsed.schemaVersion,
    exportedAt: parsed.exportedAt,
    exportedBy: parsed.exportedBy,
    includeCredentials: parsed.includeCredentials,
    wasEncrypted: parsed.wasEncrypted,
    checksumSha256: parsed.checksumSha256,
    backupCounts: parsed.counts,
    currentCounts,
    warnings: parsed.warnings,
    blockingErrors: parsed.blockingErrors,
  };
}

/**
 * Atomically restores all 9 business collections inside a MongoDB transaction after
 * verifying Admin password, SHA-256 checksum, and saving a Pre-Restore safety snapshot.
 */
export async function executeSystemRestore(
  actor: AuthUser,
  input: {
    source: "file" | "snapshot";
    rawContent?: string;
    backupId?: string;
    passphrase?: string;
    adminPassword: string;
    confirmText: string;
    createPreRestoreBackup: boolean;
  },
) {
  await connectDB();

  if (input.confirmText !== "RESTORE") {
    throw badRequest('Please type "RESTORE" to confirm database restore');
  }

  const verifiedAdmin = await verifyAdminPassword(actor.id, input.adminPassword);

  const rawText = await resolveRestoreSourceText(input);
  const parsed = parseAndValidateBackupEnvelope(rawText, input.passphrase);
  if (parsed.blockingErrors.length > 0) {
    throw badRequest(parsed.blockingErrors[0]);
  }

  let preRestoreBackupId: string | null = null;
  if (input.createPreRestoreBackup) {
    const preSnap = await createSystemBackup(actor, {
      trigger: "PRE_RESTORE",
      note: "Automatic safety snapshot created before database restore",
      sendEmailCopy: false,
    });
    preRestoreBackupId = preSnap?.id || null;
  }

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      for (const key of BACKUP_COLLECTION_KEYS) {
        const model = COLLECTION_MODELS[key];
        await model.collection.deleteMany({}, { session });
        const docs = parsed.collections[key];
        if (docs.length > 0) {
          await model.collection.insertMany(docs, { session, ordered: true });
        }
      }
      if (parsed.systemSettings) {
        const restoredSettings: Record<string, unknown> = {
          ...parsed.systemSettings,
        };
        delete restoredSettings._id;
        delete restoredSettings.__v;
        await SystemSettingsModel.collection.updateOne(
          { key: "backup_policy" },
          { $set: { ...restoredSettings, key: "backup_policy" } },
          { session, upsert: true },
        );
      }
    });
  } finally {
    await session.endSession();
  }

  // Ensure the currently acting Admin stays signed in cleanly if present in restored users
  const restoredCurrentAdmin = await UserModel.findOne({
    $or: [{ _id: verifiedAdmin._id }, { email: verifiedAdmin.email }],
    role: "ADMIN",
    status: "ACTIVE",
    isDeleted: false,
  });

  if (restoredCurrentAdmin) {
    await logActivity({
      entityType: "SYSTEM",
      action: "RESTORED",
      summary: `${actor.name} restored database from ${input.source === "snapshot" ? "saved snapshot" : "uploaded backup"} (${parsed.counts.deposits} deposits, ${parsed.counts.users} users) [checksum ${parsed.checksumSha256.slice(0, 10)}]`,
      performedBy: restoredCurrentAdmin._id,
    });
  }

  let accessToken: string | undefined;
  let refreshToken: string | undefined;
  if (restoredCurrentAdmin) {
    const payload = {
      userId: restoredCurrentAdmin._id.toString(),
      email: restoredCurrentAdmin.email,
      role: restoredCurrentAdmin.role,
      tokenVersion: restoredCurrentAdmin.tokenVersion ?? 0,
    };
    accessToken = signAccessToken(payload);
    refreshToken = signRefreshToken(payload);
  }

  invalidateSiteConfigCache();

  return {
    restored: true,
    preRestoreBackupId,
    restoredCounts: parsed.counts,
    checksumSha256: parsed.checksumSha256,
    accessToken,
    refreshToken,
  };
}

export async function softDeleteSystemBackup(actor: AuthUser, id: string) {
  await connectDB();

  const record = await SystemBackupModel.findOne({
    _id: toObjectId(id, "backupId"),
    isDeleted: false,
  });
  if (!record) {
    throw notFound("Backup snapshot not found");
  }

  record.isDeleted = true;
  record.deletedAt = new Date();
  record.deletedBy = toObjectId(actor.id, "actorId");
  await record.save();

  await logActivity({
    entityType: "SYSTEM",
    entityId: record._id,
    action: "DELETED",
    summary: `${actor.name} moved backup snapshot "${record.title}" to Trash`,
    performedBy: actor.id,
  });

  return { id: record._id.toString(), isDeleted: true };
}

export async function restoreSystemBackupRecord(actor: AuthUser, id: string) {
  await connectDB();

  const record = await SystemBackupModel.findOne({
    _id: toObjectId(id, "backupId"),
    isDeleted: true,
  });
  if (!record) {
    throw notFound("Deleted backup snapshot not found");
  }

  record.isDeleted = false;
  record.deletedAt = null;
  record.deletedBy = null;
  await record.save();

  await logActivity({
    entityType: "SYSTEM",
    entityId: record._id,
    action: "RESTORED",
    summary: `${actor.name} restored backup snapshot "${record.title}" from Trash`,
    performedBy: actor.id,
  });

  const restored = await SystemBackupModel.findById(record._id)
    .populate("createdBy", "name email role")
    .lean();
  return restored ? { ...restored, id: restored._id.toString() } : null;
}

/**
 * Executed by the Vercel Cron endpoint (/api/v1/cron/backup) on schedule.
 */
export async function runAutomatedCronBackup(appBaseUrl?: string) {
  await connectDB();
  const policyDoc = await getOrInitPolicyDoc();

  if (!policyDoc.autoBackupEnabled) {
    return {
      executed: false,
      reason: "Auto-backup is currently paused in System & Backups policy.",
    };
  }

  try {
    const snap = await createSystemBackup(
      null,
      {
        trigger: "AUTO_CRON",
        note: "Scheduled daily automated backup",
        sendEmailCopy: policyDoc.emailBackupOnAuto,
      },
      appBaseUrl,
    );

    policyDoc.lastAutoBackupAt = new Date();
    policyDoc.lastAutoBackupStatus = "SUCCESS";
    policyDoc.lastAutoBackupMessage = snap
      ? `Saved "${snap.title}" (${snap.counts.deposits} deposits, ${snap.counts.users} members)`
      : "Backup completed";
    await policyDoc.save();

    return {
      executed: true,
      backupId: snap?.id || null,
      checksumSha256: snap?.checksumSha256 || null,
    };
  } catch (err) {
    policyDoc.lastAutoBackupAt = new Date();
    policyDoc.lastAutoBackupStatus = "FAILED";
    policyDoc.lastAutoBackupMessage =
      err instanceof Error ? err.message : "Automated backup failed";
    await policyDoc.save();
    throw err;
  }
}

export function verifyCronSecretHeader(authHeader: string | null): boolean {
  const configuredSecret = process.env.CRON_SECRET?.trim();
  if (!configuredSecret) {
    return false;
  }
  const expected = `Bearer ${configuredSecret}`;
  if (!authHeader || authHeader.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(
    Buffer.from(authHeader, "utf8"),
    Buffer.from(expected, "utf8"),
  );
}
