import { formatAsiaDhakaYmd } from "@/lib/receipt";
import { serverEnv } from "@/server/core/env";
import { roundMoney } from "@/server/shared/normalize";
import crypto from "node:crypto";

export type ReceiptKind = "DEPOSIT" | "RETURN" | "WAIVER";

export interface ReceiptSignatureInput {
  kind: ReceiptKind;
  receiptNo: string;
  amount: number;
  payoutFee?: number | null;
  date: Date | string;
  memberId: string;
}

export interface MemberStatementSnapshotPayload {
  v: 1;
  k: "MS";
  mid: string;
  mn: string;
  dp: number;
  rt: number;
  ch: number;
  nb: number;
  ts: string;
}

export interface MonthlyStatementSnapshotPayload {
  v: 1;
  k: "MY";
  yr: string;
  inc: boolean;
  mc: number;
  dp: number;
  rt: number;
  ch: number;
  nb: number;
  ts: string;
}

export type StatementSnapshotPayload =
  | MemberStatementSnapshotPayload
  | MonthlyStatementSnapshotPayload;

const SEAL_HEX_LENGTH = 16;

function getVerificationHmacKey(): Buffer {
  const baseSecret =
    process.env.RECEIPT_SIGNING_SECRET?.trim() || serverEnv.jwtAccessSecret;
  return crypto
    .createHash("sha256")
    .update(`${baseSecret}:joma-jatra:verification:v1`)
    .digest();
}

function computeHmacSeal(message: string): string {
  return crypto
    .createHmac("sha256", getVerificationHmacKey())
    .update(message)
    .digest("hex")
    .slice(0, SEAL_HEX_LENGTH)
    .toUpperCase();
}

function timingSafeHexEqual(expected: string, candidate: string): boolean {
  const a = Buffer.from(expected.trim().toUpperCase(), "utf8");
  const b = Buffer.from(candidate.trim().toUpperCase(), "utf8");
  if (a.length === 0 || a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function buildReceiptCanonicalMessage(input: ReceiptSignatureInput): string {
  return [
    "RECEIPT_V1",
    input.kind,
    input.receiptNo.trim().toUpperCase(),
    roundMoney(input.amount).toFixed(2),
    roundMoney(input.payoutFee || 0).toFixed(2),
    formatAsiaDhakaYmd(input.date),
    input.memberId.trim(),
  ].join("|");
}

/**
 * Generates a 16-character cryptographic HMAC-SHA256 seal bound to an approved
 * deposit, payout, or waiver receipt's immutable ledger fields.
 */
export function signReceiptVerification(input: ReceiptSignatureInput): string {
  return computeHmacSeal(buildReceiptCanonicalMessage(input));
}

/**
 * Verifies a receipt seal using constant-time comparison so forged or altered
 * verification links are reliably rejected.
 */
export function verifyReceiptSignature(
  input: ReceiptSignatureInput,
  candidateSig: string,
): boolean {
  const cleanCandidate = candidateSig.trim().toUpperCase();
  if (!/^[A-F0-9]{16}$/.test(cleanCandidate)) {
    return false;
  }
  const expected = signReceiptVerification(input);
  return timingSafeHexEqual(expected, cleanCandidate);
}

function signStatementPayload(payload: StatementSnapshotPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const seal = computeHmacSeal(`STMT_V1|${encoded}`);
  return `${encoded}.${seal}`;
}

/**
 * Signs a single member's financial summary snapshot for QR-sealed PDF statements.
 */
export function signMemberStatementToken(params: {
  memberId: string;
  memberName: string;
  totalDeposited: number;
  totalReturned: number;
  totalCharges: number;
  netBalance: number;
  issuedAt?: string;
}): string {
  return signStatementPayload({
    v: 1,
    k: "MS",
    mid: params.memberId.trim(),
    mn: params.memberName.trim(),
    dp: roundMoney(params.totalDeposited),
    rt: roundMoney(params.totalReturned),
    ch: roundMoney(params.totalCharges),
    nb: roundMoney(params.netBalance),
    ts: params.issuedAt || new Date().toISOString(),
  });
}

/**
 * Signs a group monthly savings matrix snapshot for QR-sealed PDF statements.
 */
export function signMonthlyStatementToken(params: {
  yearLabel: string;
  includeInactive: boolean;
  memberCount: number;
  totalDeposited: number;
  totalReturned: number;
  totalCharges: number;
  netBalance: number;
  issuedAt?: string;
}): string {
  return signStatementPayload({
    v: 1,
    k: "MY",
    yr: params.yearLabel.trim() || "All",
    inc: Boolean(params.includeInactive),
    mc: params.memberCount,
    dp: roundMoney(params.totalDeposited),
    rt: roundMoney(params.totalReturned),
    ch: roundMoney(params.totalCharges),
    nb: roundMoney(params.netBalance),
    ts: params.issuedAt || new Date().toISOString(),
  });
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Parses and cryptographically verifies a stateless statement snapshot token.
 * Rejects tampered payloads or malformed signatures without throwing internal details.
 */
export function verifyStatementToken(rawToken: string):
  | { ok: true; payload: StatementSnapshotPayload; seal: string }
  | { ok: false; reason: "TAMPERED_SIGNATURE" | "INVALID_FORMAT" } {
  const trimmed = rawToken.trim();
  const dotIdx = trimmed.indexOf(".");
  if (dotIdx <= 0 || dotIdx !== trimmed.lastIndexOf(".")) {
    return { ok: false, reason: "INVALID_FORMAT" };
  }

  const encoded = trimmed.slice(0, dotIdx);
  const seal = trimmed.slice(dotIdx + 1).toUpperCase();
  if (!/^[A-Za-z0-9_-]+$/.test(encoded) || !/^[A-F0-9]{16}$/.test(seal)) {
    return { ok: false, reason: "INVALID_FORMAT" };
  }

  const expectedSeal = computeHmacSeal(`STMT_V1|${encoded}`);
  if (!timingSafeHexEqual(expectedSeal, seal)) {
    return { ok: false, reason: "TAMPERED_SIGNATURE" };
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    ) as Record<string, unknown>;

    if (!parsed || parsed.v !== 1 || typeof parsed.ts !== "string") {
      return { ok: false, reason: "INVALID_FORMAT" };
    }

    if (
      parsed.k === "MS" &&
      typeof parsed.mid === "string" &&
      typeof parsed.mn === "string" &&
      isFiniteNumber(parsed.dp) &&
      isFiniteNumber(parsed.rt) &&
      isFiniteNumber(parsed.ch) &&
      isFiniteNumber(parsed.nb)
    ) {
      return {
        ok: true,
        seal,
        payload: parsed as unknown as MemberStatementSnapshotPayload,
      };
    }

    if (
      parsed.k === "MY" &&
      typeof parsed.yr === "string" &&
      typeof parsed.inc === "boolean" &&
      isFiniteNumber(parsed.mc) &&
      isFiniteNumber(parsed.dp) &&
      isFiniteNumber(parsed.rt) &&
      isFiniteNumber(parsed.ch) &&
      isFiniteNumber(parsed.nb)
    ) {
      return {
        ok: true,
        seal,
        payload: parsed as unknown as MonthlyStatementSnapshotPayload,
      };
    }

    return { ok: false, reason: "INVALID_FORMAT" };
  } catch {
    return { ok: false, reason: "INVALID_FORMAT" };
  }
}
