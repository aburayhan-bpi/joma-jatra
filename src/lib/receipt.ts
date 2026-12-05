/**
 * Shared Canonical Receipt & Payout Voucher Reference Utilities
 *
 * Produces deterministic, collision-free, Asia/Dhaka date-anchored references
 * formatted as `PREFIX-YYYYMMDD-<6-char Mongo _id suffix>`, e.g. `DEP-20261205-8A2F9C`.
 * Works identically across backend services, emails, and client receipt views
 * without requiring a mutable sequence counter collection or legacy DB backfill.
 */

export type CanonicalReceiptPrefix = "DEP" | "PAY" | "WAV";

const APP_TIMEZONE = "Asia/Dhaka";

/**
 * Formats any Date or ISO timestamp into `YYYYMMDD` in Asia/Dhaka timezone
 * so receipt numbers stay consistent across UTC servers and Bangladesh local time.
 */
export function formatAsiaDhakaYmd(date: Date | string): string {
  const parsed = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(parsed.getTime())) {
    return "00000000";
  }

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(parsed);

  const year = parts.find((p) => p.type === "year")?.value ?? "0000";
  const month = parts.find((p) => p.type === "month")?.value ?? "00";
  const day = parts.find((p) => p.type === "day")?.value ?? "00";
  return `${year}${month}${day}`;
}

/**
 * Extracts a stable 6-character uppercase suffix from a MongoDB ObjectId string.
 */
export function extractReceiptIdSuffix(id?: string | null): string {
  const cleaned = String(id || "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase();
  if (!cleaned) return "000000";
  return cleaned.slice(-6).padStart(6, "0");
}

/**
 * Builds the canonical immutable receipt reference bound to a transaction's _id and date.
 */
export function buildCanonicalReceiptNo(params: {
  prefix: CanonicalReceiptPrefix;
  date: Date | string;
  id: string;
}): string {
  const ymd = formatAsiaDhakaYmd(params.date);
  const suffix = extractReceiptIdSuffix(params.id);
  return `${params.prefix}-${ymd}-${suffix}`;
}

/**
 * Resolves the verified receipt reference for a deposit record.
 * Returns null when the deposit is not APPROVED, prefers persisted `receiptNo`,
 * and derives the canonical _id-anchored reference cleanly for legacy records.
 */
export function resolveDepositReceiptNo(deposit: {
  receiptNo?: string | null;
  id?: string | null;
  _id?: string | { toString(): string } | null;
  depositDate: Date | string;
  status?: string | null;
}): string | null {
  if (deposit.status !== "APPROVED") {
    return null;
  }
  const persisted = deposit.receiptNo?.trim();
  if (persisted) {
    return persisted.toUpperCase();
  }
  const resolvedId =
    deposit.id || (deposit._id ? deposit._id.toString() : "");
  return buildCanonicalReceiptNo({
    prefix: "DEP",
    date: deposit.depositDate,
    id: resolvedId,
  });
}

/**
 * Resolves the verified voucher reference for a return or donation waiver record.
 * Returns null when the record is not APPROVED, prefers persisted `receiptNo`,
 * and derives the canonical _id-anchored reference cleanly for legacy records.
 */
export function resolveReturnReceiptNo(ret: {
  receiptNo?: string | null;
  id?: string | null;
  _id?: string | { toString(): string } | null;
  returnDate: Date | string;
  returnType?: string | null;
  status?: string | null;
}): string | null {
  if (ret.status !== "APPROVED") {
    return null;
  }
  const persisted = ret.receiptNo?.trim();
  if (persisted) {
    return persisted.toUpperCase();
  }
  const prefix: CanonicalReceiptPrefix =
    ret.returnType === "DONATED_WAIVER" ? "WAV" : "PAY";
  const resolvedId = ret.id || (ret._id ? ret._id.toString() : "");
  return buildCanonicalReceiptNo({
    prefix,
    date: ret.returnDate,
    id: resolvedId,
  });
}

function getAsiaDhakaDayRange(ymd: string): { start: Date; end: Date } | null {
  if (!/^\d{8}$/.test(ymd)) return null;
  const year = Number(ymd.slice(0, 4));
  const month = Number(ymd.slice(4, 6));
  const day = Number(ymd.slice(6, 8));
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const isoDate = `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;
  const start = new Date(`${isoDate}T00:00:00.000+06:00`);
  const end = new Date(`${isoDate}T23:59:59.999+06:00`);
  if (
    Number.isNaN(start.getTime()) ||
    Number.isNaN(end.getTime()) ||
    start.getUTCFullYear() < year - 1
  ) {
    return null;
  }
  return { start, end };
}

/**
 * Builds read-only MongoDB query `$or` conditions so UI search matches legacy APPROVED
 * records (whose canonical receipt numbers are derived deterministically from date + _id)
 * just as accurately as newly persisted `receiptNo` records.
 */
export function buildLegacyReceiptSearchConditions(
  rawSearch: string | undefined,
  entity: "DEPOSIT" | "RETURN",
): Record<string, unknown>[] {
  const search = rawSearch?.trim().toUpperCase();
  if (!search) return [];

  const dateField = entity === "DEPOSIT" ? "depositDate" : "returnDate";
  const allowedPrefixes =
    entity === "DEPOSIT" ? ["DEP"] : ["PAY", "WAV"];

  // Pattern 1: Structured receipt prefix like DEP-20261123, DEP-20261123-822FF1, PAY-20261123-82
  const structuredMatch = search.match(
    /^(DEP|PAY|WAV)-(\d{8})(?:-([A-F0-9]{1,6}))?$/,
  );
  if (structuredMatch) {
    const [, prefix, ymd, suffix] = structuredMatch;
    if (!allowedPrefixes.includes(prefix)) return [];
    const dayRange = getAsiaDhakaDayRange(ymd);
    if (!dayRange) return [];

    const condition: Record<string, unknown> = {
      status: "APPROVED",
      [dateField]: { $gte: dayRange.start, $lte: dayRange.end },
    };
    if (entity === "RETURN") {
      condition.returnType =
        prefix === "WAV" ? "DONATED_WAIVER" : { $ne: "DONATED_WAIVER" };
    }
    if (suffix) {
      condition.$expr = {
        $regexMatch: {
          input: { $substrCP: [{ $toString: "$_id" }, 18, 6] },
          regex: `^${suffix}`,
          options: "i",
        },
      };
    }
    return [condition];
  }

  // Pattern 2: Standalone 6-char hex ID suffix (e.g. 822FF1) copied from an invoice/receipt
  const cleanHex = search.replace(/^#/, "");
  if (/^[A-F0-9]{6}$/.test(cleanHex)) {
    return [
      {
        status: "APPROVED",
        $expr: {
          $eq: [
            { $toUpper: { $substrCP: [{ $toString: "$_id" }, 18, 6] } },
            cleanHex,
          ],
        },
      },
    ];
  }

  return [];
}
