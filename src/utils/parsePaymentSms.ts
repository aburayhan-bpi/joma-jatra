import { PaymentMethodType } from "@/types/backend";
import { roundCurrency } from "./formatMoney";

export interface ParsedPaymentSms {
  amount: number | null;
  trxId: string | null;
  method: PaymentMethodType | null;
  hasAnyMatch: boolean;
}

const FEE_OR_BALANCE_PREFIX = /\b(?:fee|charge|comm|commission|balance|bal)\b/i;

/**
 * Extracts a positive numeric amount string like "1,500.50" safely.
 */
function parsePositiveAmount(rawNumeric: string | undefined): number | null {
  if (!rawNumeric) return null;
  const cleaned = Number(rawNumeric.replace(/,/g, ""));
  if (!Number.isFinite(cleaned) || cleaned < 1) return null;
  return roundCurrency(cleaned);
}

/**
 * Extracts payment amount, TrxID, and MFS/Bank method hint from copied
 * Bangladeshi confirmation SMS messages (bKash, Nagad, Rocket, Bank).
 * Ignores Fee / Charge / Balance amounts so only the transferred amount matches.
 */
export function parsePaymentSms(rawText: string): ParsedPaymentSms {
  const normalized = rawText.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return { amount: null, trxId: null, method: null, hasAnyMatch: false };
  }

  // 1. Detect payment method keyword cleanly
  let method: PaymentMethodType | null = null;
  if (/\bbkash\b/i.test(normalized)) {
    method = "BKASH";
  } else if (/\bnagad\b/i.test(normalized)) {
    method = "NAGAD";
  } else if (/\b(?:rocket|dbbl)\b/i.test(normalized)) {
    method = "ROCKET";
  } else if (/\bupay\b/i.test(normalized)) {
    method = "UPAY";
  } else if (/\bcellfin\b/i.test(normalized)) {
    method = "CELLFIN";
  } else if (/\b(?:npsb|beftn|rtgs|eft|bank transfer)\b/i.test(normalized)) {
    method = "BANK_TRANSFER";
  }

  // 2. Extract Transaction ID (TrxID / TxnID / Transaction ID)
  const trxMatch = normalized.match(
    /\b(?:Trx\s*ID|Txn\s*ID|Transaction\s*ID|Trans\.?\s*ID)\s*[:#-]?\s*([A-Z0-9]{6,24})\b/i,
  );
  const trxId = trxMatch?.[1] ? trxMatch[1].toUpperCase() : null;

  // 3. Extract transferred Amount (prioritizing explicit Amount/action phrases)
  let amount: number | null = null;

  const explicitAmountMatch = normalized.match(
    /\bAmount\s*[:=-]?\s*(?:Tk\.?|BDT|৳)\s*([\d,]+(?:\.\d{1,2})?)/i,
  );
  amount = parsePositiveAmount(explicitAmountMatch?.[1]);

  if (amount === null) {
    const actionMatch = normalized.match(
      /\b(?:you have sent|send money|cash[- ]?in|received|paid|payment|transferred)\b[^.\n]{0,24}?(?:Tk\.?|BDT|৳)\s*([\d,]+(?:\.\d{1,2})?)/i,
    );
    amount = parsePositiveAmount(actionMatch?.[1]);
  }

  if (amount === null) {
    // Fallback: inspect currency tokens in order and skip those preceded by Fee/Balance
    const currencyRegex = /(?:Tk\.?|BDT|৳)\s*([\d,]+(?:\.\d{1,2})?)/gi;
    for (const match of normalized.matchAll(currencyRegex)) {
      const idx = match.index ?? 0;
      const prefix = normalized.slice(Math.max(0, idx - 18), idx);
      if (FEE_OR_BALANCE_PREFIX.test(prefix)) {
        continue;
      }
      const candidate = parsePositiveAmount(match[1]);
      if (candidate !== null) {
        amount = candidate;
        break;
      }
    }
  }

  return {
    amount,
    trxId,
    method,
    hasAnyMatch: amount !== null || trxId !== null || method !== null,
  };
}
