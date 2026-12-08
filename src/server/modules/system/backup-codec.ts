import crypto from "node:crypto";
import zlib from "node:zlib";
import { ISystemBackupCounts } from "@/types/global";
import mongoose from "mongoose";
import { badRequest } from "../../core/app-error";

export const BACKUP_FORMAT = "jomajatra-ejson-v1" as const;
export const BACKUP_SCHEMA_VERSION = 1 as const;

export const BACKUP_COLLECTION_KEYS = [
  "users",
  "paymentAccounts",
  "deposits",
  "depositReturns",
  "accountTransfers",
  "accountCharges",
  "chargeAllocations",
  "monthlyTargets",
  "activityLogs",
] as const;

export type BackupCollectionKey = (typeof BACKUP_COLLECTION_KEYS)[number];

export type RawBackupCollections = Record<
  BackupCollectionKey,
  Record<string, unknown>[]
>;

export interface PlainBackupEnvelope {
  app: "JomaJatra";
  schemaVersion: number;
  format: string;
  encrypted: false;
  exportedAt: string;
  exportedBy: { id?: string; name?: string } | null;
  includeCredentials: boolean;
  note?: string;
  counts: ISystemBackupCounts;
  checksumSha256: string;
  collections: RawBackupCollections;
  systemSettings?: Record<string, unknown> | null;
}

export interface EncryptedBackupEnvelope {
  app: "JomaJatra";
  schemaVersion: number;
  format: string;
  encrypted: true;
  algorithm: "aes-256-gcm";
  kdf: "scrypt";
  salt: string;
  iv: string;
  authTag: string;
  ciphertext: string;
  exportedAt: string;
  exportedBy: { id?: string; name?: string } | null;
  includeCredentials: boolean;
  note?: string;
  counts: ISystemBackupCounts;
}

export type BackupEnvelope = PlainBackupEnvelope | EncryptedBackupEnvelope;

const TRANSIENT_USER_SECRET_FIELDS = [
  "resetOtp",
  "resetOtpExpires",
  "resetOtpAttempts",
  "resetOtpSentAt",
  "resetTokenId",
] as const;

const EJSON = mongoose.mongo.BSON.EJSON;

/**
 * Strips ephemeral OTP recovery tokens always, and strips password hashes /
 * private goals when exporting a sanitized audit-only snapshot.
 */
export function sanitizeUserDocumentForBackup(
  doc: Record<string, unknown>,
  includeCredentials: boolean,
): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...doc };
  for (const field of TRANSIENT_USER_SECRET_FIELDS) {
    if (field in copy) {
      delete copy[field];
    }
  }
  if (!includeCredentials) {
    delete copy.password;
    delete copy.personalMonthlyGoal;
  }
  return copy;
}

export function computeCollectionCounts(
  collections: RawBackupCollections,
): ISystemBackupCounts {
  return {
    users: collections.users.length,
    paymentAccounts: collections.paymentAccounts.length,
    deposits: collections.deposits.length,
    depositReturns: collections.depositReturns.length,
    accountTransfers: collections.accountTransfers.length,
    accountCharges: collections.accountCharges.length,
    chargeAllocations: collections.chargeAllocations.length,
    monthlyTargets: collections.monthlyTargets.length,
    activityLogs: collections.activityLogs.length,
  };
}

/**
 * Serializes raw MongoDB documents into canonical BSON Extended JSON ($oid / $date)
 * so ObjectIds and Dates remain lossless across export, Compass import, and restore.
 */
export function serializeCollectionsToEjson(
  collections: RawBackupCollections,
  includeCredentials: boolean,
): RawBackupCollections {
  const result = {} as RawBackupCollections;

  for (const key of BACKUP_COLLECTION_KEYS) {
    const list = collections[key] || [];
    result[key] = list.map((rawDoc) => {
      const sanitized =
        key === "users"
          ? sanitizeUserDocumentForBackup(rawDoc, includeCredentials)
          : rawDoc;
      return EJSON.serialize(sanitized, {
        relaxed: false,
      }) as Record<string, unknown>;
    });
  }

  return result;
}

export function computeCollectionsChecksum(
  ejsonCollections: RawBackupCollections,
): string {
  const canonical = JSON.stringify(ejsonCollections);
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
}

function encryptTextWithPassphrase(plaintext: string, passphrase: string) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return {
    salt: salt.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    ciphertext: encrypted.toString("base64"),
  };
}

function decryptTextWithPassphrase(
  payload: { salt: string; iv: string; authTag: string; ciphertext: string },
  passphrase: string,
): string {
  try {
    const salt = Buffer.from(payload.salt, "base64");
    const iv = Buffer.from(payload.iv, "base64");
    const authTag = Buffer.from(payload.authTag, "base64");
    const ciphertext = Buffer.from(payload.ciphertext, "base64");
    const key = crypto.scryptSync(passphrase, salt, 32);

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    throw badRequest(
      "Incorrect backup passphrase or corrupted encrypted backup file.",
    );
  }
}

/**
 * Creates a signed (SHA-256) and optionally AES-256-GCM encrypted EJSON backup envelope.
 */
export function buildBackupEnvelope(params: {
  rawCollections: RawBackupCollections;
  systemSettings?: Record<string, unknown> | null;
  exportedBy: { id?: string; name?: string } | null;
  includeCredentials: boolean;
  note?: string;
  passphrase?: string;
  exportedAt?: string;
}): {
  envelope: BackupEnvelope;
  checksumSha256: string;
  counts: ISystemBackupCounts;
} {
  const ejsonCollections = serializeCollectionsToEjson(
    params.rawCollections,
    params.includeCredentials,
  );
  const ejsonSystemSettings = params.systemSettings
    ? (() => {
        const parsed = JSON.parse(
          EJSON.stringify(params.systemSettings),
        ) as Record<string, unknown>;
        // Never leak sealed passphrase material inside sanitized audit-only exports
        if (!params.includeCredentials) {
          delete parsed.emailBackupPassphraseEnc;
          parsed.emailBackupEncryptionEnabled = false;
        }
        return parsed;
      })()
    : null;
  const counts = computeCollectionCounts(ejsonCollections);
  const checksumSha256 = computeCollectionsChecksum(ejsonCollections);
  const exportedAt = params.exportedAt || new Date().toISOString();

  if (params.passphrase && params.passphrase.trim().length > 0) {
    const secretPayload = JSON.stringify({
      checksumSha256,
      collections: ejsonCollections,
      ...(ejsonSystemSettings ? { systemSettings: ejsonSystemSettings } : {}),
    });
    const encryptedFields = encryptTextWithPassphrase(
      secretPayload,
      params.passphrase,
    );

    return {
      envelope: {
        app: "JomaJatra",
        schemaVersion: BACKUP_SCHEMA_VERSION,
        format: BACKUP_FORMAT,
        encrypted: true,
        algorithm: "aes-256-gcm",
        kdf: "scrypt",
        ...encryptedFields,
        exportedAt,
        exportedBy: params.exportedBy,
        includeCredentials: params.includeCredentials,
        note: params.note || "",
        counts,
      },
      checksumSha256,
      counts,
    };
  }

  return {
    envelope: {
      app: "JomaJatra",
      schemaVersion: BACKUP_SCHEMA_VERSION,
      format: BACKUP_FORMAT,
      encrypted: false,
      exportedAt,
      exportedBy: params.exportedBy,
      includeCredentials: params.includeCredentials,
      note: params.note || "",
      counts,
      checksumSha256,
      collections: ejsonCollections,
      ...(ejsonSystemSettings ? { systemSettings: ejsonSystemSettings } : {}),
    },
    checksumSha256,
    counts,
  };
}

/**
 * Decodes uploaded UTF-8 JSON or base64 gzipped backup content into JSON text.
 */
export function decodeRawBackupContent(rawContent: string): string {
  const trimmed = rawContent.trim();
  if (trimmed.startsWith("{")) {
    return trimmed;
  }

  // Handle data URL / base64 encoded .gz backup uploads cleanly
  const base64Body = trimmed.includes(",")
    ? trimmed.slice(trimmed.indexOf(",") + 1)
    : trimmed;
  const buf = Buffer.from(base64Body, "base64");
  if (buf.length >= 2 && buf[0] === 0x1f && buf[1] === 0x8b) {
    return zlib.gunzipSync(buf).toString("utf8");
  }
  return buf.toString("utf8");
}

export interface ParsedBackupResult {
  format: string;
  schemaVersion: number;
  exportedAt: string;
  exportedBy: { id?: string; name?: string } | null;
  includeCredentials: boolean;
  wasEncrypted: boolean;
  checksumSha256: string;
  counts: ISystemBackupCounts;
  collections: RawBackupCollections;
  systemSettings: Record<string, unknown> | null;
  warnings: string[];
  blockingErrors: string[];
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

/**
 * Parses, optionally decrypts, verifies SHA-256 checksum, deserializes EJSON -> BSON,
 * and checks structural + referential integrity before any restore mutation runs.
 */
export function parseAndValidateBackupEnvelope(
  rawTextOrJson: string,
  passphrase?: string,
): ParsedBackupResult {
  let parsedJson: unknown;
  try {
    const decoded = decodeRawBackupContent(rawTextOrJson);
    parsedJson = JSON.parse(decoded);
  } catch {
    throw badRequest(
      "Invalid backup file format. Expected a JomaJatra JSON or .json.gz EJSON backup.",
    );
  }

  if (!isPlainObject(parsedJson)) {
    throw badRequest("Backup root payload must be a JSON object.");
  }

  if (
    parsedJson.app !== "JomaJatra" ||
    parsedJson.format !== BACKUP_FORMAT ||
    parsedJson.schemaVersion !== BACKUP_SCHEMA_VERSION
  ) {
    throw badRequest(
      "Unrecognized backup file format or schema version. Only JomaJatra EJSON v1 backups are supported.",
    );
  }

  const wasEncrypted = Boolean(parsedJson.encrypted);
  let checksumSha256 = "";
  let rawEjsonCollections: unknown;
  let rawEjsonSystemSettings: unknown;

  if (wasEncrypted) {
    if (!passphrase || passphrase.length === 0) {
      throw badRequest(
        "This backup file is passphrase-protected. Enter the passphrase to inspect or restore.",
        { code: "PASSPHRASE_REQUIRED" },
      );
    }

    const decryptedText = decryptTextWithPassphrase(
      {
        salt: String(parsedJson.salt || ""),
        iv: String(parsedJson.iv || ""),
        authTag: String(parsedJson.authTag || ""),
        ciphertext: String(parsedJson.ciphertext || ""),
      },
      passphrase,
    );
    const decryptedObj = JSON.parse(decryptedText) as {
      checksumSha256?: string;
      collections?: unknown;
      systemSettings?: unknown;
    };
    checksumSha256 = String(decryptedObj.checksumSha256 || "");
    rawEjsonCollections = decryptedObj.collections;
    rawEjsonSystemSettings = decryptedObj.systemSettings;
  } else {
    checksumSha256 = String(parsedJson.checksumSha256 || "");
    rawEjsonCollections = parsedJson.collections;
    rawEjsonSystemSettings = parsedJson.systemSettings;
  }

  if (!isPlainObject(rawEjsonCollections)) {
    throw badRequest("Backup payload is missing collections data.");
  }

  const normalizedEjson = {} as RawBackupCollections;
  for (const key of BACKUP_COLLECTION_KEYS) {
    const arr = rawEjsonCollections[key];
    if (!Array.isArray(arr)) {
      throw badRequest(`Backup collection "${key}" is missing or malformed.`);
    }
    normalizedEjson[key] = arr as Record<string, unknown>[];
  }

  const computedChecksum = computeCollectionsChecksum(normalizedEjson);
  const expectedBuf = Buffer.from(checksumSha256, "utf8");
  const actualBuf = Buffer.from(computedChecksum, "utf8");
  if (
    expectedBuf.length === 0 ||
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    throw badRequest(
      "Backup integrity verification (SHA-256 checksum) failed. This file may be corrupted or modified.",
    );
  }

  // Deserialize EJSON -> native MongoDB BSON (ObjectId, Date, etc.)
  const bsonCollections = {} as RawBackupCollections;
  for (const key of BACKUP_COLLECTION_KEYS) {
    bsonCollections[key] = normalizedEjson[key].map(
      (doc) => EJSON.parse(JSON.stringify(doc)) as Record<string, unknown>,
    );
  }
  const bsonSystemSettings = isPlainObject(rawEjsonSystemSettings)
    ? (EJSON.parse(
        JSON.stringify(rawEjsonSystemSettings),
      ) as Record<string, unknown>)
    : null;

  const counts = computeCollectionCounts(bsonCollections);
  const warnings: string[] = [];
  const blockingErrors: string[] = [];

  const hasActiveAdmin = bsonCollections.users.some(
    (u) =>
      u.role === "ADMIN" &&
      u.status === "ACTIVE" &&
      u.isDeleted !== true,
  );
  if (!hasActiveAdmin) {
    blockingErrors.push(
      "Backup does not contain any active ADMIN user. Restoring would lock everyone out.",
    );
  }

  const includeCredentials = Boolean(parsedJson.includeCredentials);
  const missingPasswordsCount = bsonCollections.users.filter(
    (u) => typeof u.password !== "string" || !u.password,
  ).length;
  if (!includeCredentials || missingPasswordsCount > 0) {
    blockingErrors.push(
      "This is a sanitized audit export without password hashes and cannot be used for full database recovery.",
    );
  }

  // Referential integrity warnings (never block unless missing Admin/credentials)
  const userIds = new Set(bsonCollections.users.map((u) => String(u._id)));
  const accountIds = new Set(
    bsonCollections.paymentAccounts.map((a) => String(a._id)),
  );
  const missingDepositRefs = bsonCollections.deposits.filter(
    (d) => !userIds.has(String(d.memberId)) || !accountIds.has(String(d.paymentAccountId)),
  ).length;
  if (missingDepositRefs > 0) {
    warnings.push(
      `${missingDepositRefs} deposit record(s) reference missing member or payment account IDs.`,
    );
  }

  return {
    format: String(parsedJson.format),
    schemaVersion: Number(parsedJson.schemaVersion),
    exportedAt: String(parsedJson.exportedAt || ""),
    exportedBy: isPlainObject(parsedJson.exportedBy)
      ? (parsedJson.exportedBy as { id?: string; name?: string })
      : null,
    includeCredentials,
    wasEncrypted,
    checksumSha256: computedChecksum,
    counts,
    collections: bsonCollections,
    systemSettings: bsonSystemSettings,
    warnings,
    blockingErrors,
  };
}

/**
 * Encrypts a short secret (such as the stored email backup passphrase) using
 * AES-256-GCM keyed by SHA-256 of the server secret so plaintext never rests in MongoDB.
 */
export function sealSecretText(plain: string, serverSecret: string): string {
  const key = crypto.createHash("sha256").update(serverSecret, "utf8").digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
}

/**
 * Decrypts a sealed secret stored by `sealSecretText`.
 */
export function unsealSecretText(sealed: string, serverSecret: string): string {
  const parts = sealed.split(":");
  if (parts.length !== 4 || parts[0] !== "v1") {
    throw badRequest("Stored backup passphrase envelope is invalid.");
  }
  try {
    const [, ivB64, tagB64, dataB64] = parts;
    const key = crypto
      .createHash("sha256")
      .update(serverSecret, "utf8")
      .digest();
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivB64, "base64"),
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    throw badRequest(
      "Could not decrypt stored backup passphrase. Please re-enter and save your backup password in System & Backups.",
    );
  }
}
