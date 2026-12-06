"use client";

import CustomModal from "@/components/shared/CustomModal";
import { useSiteConfig } from "@/hooks/useSiteConfig";
import { buildReceiptVerifyPath } from "@/lib/receipt";
import { formatDate, formatDateTime } from "@/utils/formatDate";
import {
  formatMonthLabel,
  formatTaka,
  getPaymentMethodLabel,
} from "@/utils/formatMoney";
import {
  Check,
  Copy,
  ExternalLink,
  Printer,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

export interface ReceiptModalData {
  kind: "DEPOSIT" | "RETURN" | "WAIVER";
  receiptNo: string;
  verificationSig?: string | null;
  memberName: string;
  memberEmail?: string | null;
  amount: number;
  payoutFee?: number | null;
  date: string;
  month?: string | null;
  returnTypeLabel?: string | null;
  paymentMethod?: string | null;
  paymentAccountName?: string | null;
  recipientAccount?: string | null;
  trxId?: string | null;
  verifiedByName?: string | null;
  verifiedByRole?: string | null;
  verifiedAt?: string | null;
  note?: string | null;
  proofImage?: string | null;
}

interface ReceiptModalProps {
  receipt: ReceiptModalData | null;
  onClose: () => void;
}

function buildCopySummaryText(
  receipt: ReceiptModalData,
  siteName: string,
): string {
  const isWaiver = receipt.kind === "WAIVER";
  const isReturn = receipt.kind === "RETURN";
  const fee = !isWaiver && receipt.payoutFee && receipt.payoutFee > 0 ? receipt.payoutFee : 0;
  const netDisbursed = Math.max(0, receipt.amount - fee);
  const title = isWaiver
    ? `${siteName} Waiver Voucher`
    : isReturn
      ? `${siteName} Payout Voucher`
      : `${siteName} Verified Deposit Receipt`;

  const lines = [
    `${title}`,
    `Receipt Ref: ${receipt.receiptNo}`,
    `Member: ${receipt.memberName}`,
    `Date: ${formatDate(receipt.date)}`,
  ];

  if (receipt.month) {
    lines.push(`Month: ${formatMonthLabel(receipt.month)}`);
  }
  if (receipt.returnTypeLabel) {
    lines.push(`Type: ${receipt.returnTypeLabel}`);
  }
  if (fee > 0) {
    lines.push(`Gross Settled: ${formatTaka(receipt.amount)}`);
    lines.push(`Payout Fee: ${formatTaka(fee)}`);
    lines.push(`Net Disbursed: ${formatTaka(netDisbursed)}`);
  } else {
    lines.push(`Amount: ${formatTaka(receipt.amount)}`);
  }
  if (receipt.paymentAccountName || receipt.paymentMethod) {
    const methodText = receipt.paymentMethod
      ? getPaymentMethodLabel(receipt.paymentMethod)
      : "";
    lines.push(
      `${isReturn ? "Paid From" : "Account"}: ${receipt.paymentAccountName || methodText}${receipt.paymentAccountName && methodText ? ` (${methodText})` : ""}`,
    );
  }
  if (receipt.recipientAccount) {
    lines.push(`Sent To: ${receipt.recipientAccount}`);
  }
  if (receipt.trxId) {
    lines.push(`TrxID: ${receipt.trxId}`);
  }
  if (receipt.verifiedByName) {
    lines.push(
      `Verified By: ${receipt.verifiedByName}${receipt.verifiedByRole ? ` (${receipt.verifiedByRole})` : ""}`,
    );
  }
  if (receipt.verificationSig) {
    lines.push(`Security Seal: ${receipt.verificationSig}`);
  }
  const verifyPath = buildReceiptVerifyPath(
    receipt.receiptNo,
    receipt.verificationSig,
  );
  const fullVerifyUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}${verifyPath}`
      : verifyPath;
  lines.push(`Verify Receipt: ${fullVerifyUrl}`);
  return lines.join("\n");
}

function ReceiptVoucherCard({
  receipt,
  siteName,
  logoUrl,
  supportEmail,
  qrDataUrl,
  forPrint = false,
}: {
  receipt: ReceiptModalData;
  siteName: string;
  logoUrl: string;
  supportEmail?: string;
  qrDataUrl?: string | null;
  forPrint?: boolean;
}) {
  const isWaiver = receipt.kind === "WAIVER";
  const isReturn = receipt.kind === "RETURN";
  const fee =
    !isWaiver && receipt.payoutFee && receipt.payoutFee > 0
      ? receipt.payoutFee
      : 0;
  const netDisbursed = Math.max(0, receipt.amount - fee);

  const badgeLabel = isWaiver
    ? "WAIVER VOUCHER"
    : isReturn
      ? "PAYOUT VOUCHER"
      : "VERIFIED RECEIPT";

  const accentBorder =
    isReturn || isWaiver ? "border-t-slate-700" : "border-t-primary";
  const heroColor =
    isReturn || isWaiver ? "text-slate-800" : "text-primary";

  return (
    <div
      className={`bg-card border border-border border-t-4 ${accentBorder} rounded-md overflow-hidden ${
        forPrint ? "max-w-lg mx-auto shadow-none" : ""
      }`}
    >
      {/* Crisp letterhead with dynamic brand logo and canonical receipt ID */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-border bg-card">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative h-8 w-28 shrink-0">
            <Image
              src={logoUrl}
              alt={siteName}
              fill
              sizes="112px"
              loading="eager"
              className="object-contain object-left"
              unoptimized={logoUrl.startsWith("http")}
            />
          </div>
        </div>
        <div className="text-right shrink-0">
          <span
            className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
              isReturn || isWaiver
                ? "bg-slate-50 text-slate-700 border-slate-200"
                : "bg-primary/10 text-primary border-primary/20"
            }`}
          >
            <ShieldCheck className="w-3 h-3" />
            {badgeLabel}
          </span>
          <p className="font-mono text-xs font-bold text-foreground mt-1">
            {receipt.receiptNo}
          </p>
        </div>
      </div>

      {/* Hero amount stamp with dashed voucher divider */}
      <div className="px-4 sm:px-5 py-4 text-center bg-muted/35 border-b border-dashed border-border">
        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {fee > 0
            ? "Net Disbursed"
            : isWaiver
              ? "Waived / Donated Amount"
              : isReturn
                ? "Disbursed Amount"
                : "Confirmed Savings"}
        </p>
        <p
          className={`text-2xl sm:text-3xl font-bold font-money mt-1 ${heroColor}`}
        >
          {formatTaka(fee > 0 ? netDisbursed : receipt.amount)}
        </p>
        {fee > 0 && (
          <p className="text-[11px] text-muted-foreground font-money mt-1">
            Gross Settled {formatTaka(receipt.amount)} · Fee{" "}
            {formatTaka(fee)}
          </p>
        )}
      </div>

      {/* Structured voucher metadata */}
      <div className="px-4 sm:px-5 py-3.5 space-y-2.5 text-xs">
        <div className="flex items-start justify-between gap-4">
          <span className="text-muted-foreground">Member</span>
          <span className="font-semibold text-foreground text-right">
            {receipt.memberName}
          </span>
        </div>

        <div className="flex items-start justify-between gap-4">
          <span className="text-muted-foreground">Transaction Date</span>
          <span className="font-medium text-foreground text-right">
            {formatDate(receipt.date)}
          </span>
        </div>

        {receipt.month && (
          <div className="flex items-start justify-between gap-4">
            <span className="text-muted-foreground">Savings Month</span>
            <span className="font-medium text-foreground text-right">
              {formatMonthLabel(receipt.month)}
            </span>
          </div>
        )}

        {receipt.returnTypeLabel && (
          <div className="flex items-start justify-between gap-4">
            <span className="text-muted-foreground">Settlement Type</span>
            <span className="font-medium text-foreground text-right">
              {receipt.returnTypeLabel}
            </span>
          </div>
        )}

        {(receipt.paymentAccountName || receipt.paymentMethod) && (
          <div className="flex items-start justify-between gap-4">
            <span className="text-muted-foreground">
              {isReturn ? "Paid From" : "Payment Account"}
            </span>
            <span className="font-medium text-foreground text-right">
              {receipt.paymentAccountName ||
                getPaymentMethodLabel(receipt.paymentMethod || "")}
              {receipt.paymentAccountName && receipt.paymentMethod
                ? ` (${getPaymentMethodLabel(receipt.paymentMethod)})`
                : ""}
            </span>
          </div>
        )}

        {receipt.recipientAccount && (
          <div className="flex items-start justify-between gap-4">
            <span className="text-muted-foreground">Recipient Account</span>
            <span className="font-mono font-medium text-foreground text-right break-all">
              {receipt.recipientAccount}
            </span>
          </div>
        )}

        {receipt.trxId && (
          <div className="flex items-start justify-between gap-4">
            <span className="text-muted-foreground">TrxID</span>
            <span className="font-mono font-semibold text-foreground text-right break-all">
              {receipt.trxId}
            </span>
          </div>
        )}

        {receipt.verifiedByName && (
          <div className="flex items-start justify-between gap-4 pt-2 border-t border-border/70">
            <span className="text-muted-foreground">Verified By</span>
            <span className="text-right">
              <span className="font-semibold text-foreground">
                {receipt.verifiedByName}
              </span>
              {receipt.verifiedByRole && (
                <span className="text-muted-foreground">
                  {" "}
                  ({receipt.verifiedByRole})
                </span>
              )}
              {receipt.verifiedAt && (
                <span className="block text-[11px] text-muted-foreground">
                  {formatDateTime(receipt.verifiedAt)}
                </span>
              )}
            </span>
          </div>
        )}

        {receipt.note && (
          <div className="pt-2 border-t border-border/70">
            <span className="text-muted-foreground block mb-0.5">Note</span>
            <p className="text-foreground bg-muted/40 border border-border rounded px-2.5 py-1.5">
              {receipt.note}
            </p>
          </div>
        )}
      </div>

      {/* Tamper-proof QR verification strip */}
      <div className="px-4 sm:px-5 py-3 bg-muted/20 border-t border-dashed border-border flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
            <QrCode className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>Tamper-Proof Verification</span>
          </div>
          <p className="text-[11px] text-muted-foreground leading-snug">
            Scan QR code or check{" "}
            <span className="font-mono font-semibold text-foreground">
              {receipt.receiptNo}
            </span>{" "}
            on <span className="font-mono text-primary">/verify</span>
          </p>
          {receipt.verificationSig && (
            <p className="text-[10px] font-mono text-muted-foreground">
              Seal:{" "}
              <span className="font-semibold text-foreground">
                {receipt.verificationSig}
              </span>
            </p>
          )}
        </div>
        {qrDataUrl && (
          <div className="relative w-16 h-16 shrink-0 rounded border border-border bg-white p-1">
            <Image
              src={qrDataUrl}
              alt={`Verify ${receipt.receiptNo}`}
              width={64}
              height={64}
              unoptimized
              loading="eager"
              className="w-full h-full object-contain"
            />
          </div>
        )}
      </div>

      {/* Footer note */}
      <div className="px-4 sm:px-5 py-2.5 bg-muted/40 border-t border-border flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span>Official {siteName} Ledger Proof</span>
        {supportEmail && <span>{supportEmail}</span>}
      </div>
    </div>
  );
}

/**
 * In-App Verified Deposit / Payout Voucher Modal
 * Displays immutable receipt identity, settlement details, attached proof image,
 * one-click WhatsApp/clipboard copy, and isolated clean print-to-PDF support.
 */
export default function ReceiptModal({ receipt, onClose }: ReceiptModalProps) {
  const { siteConfig } = useSiteConfig();
  const [copiedReceiptNo, setCopiedReceiptNo] = useState<string | null>(null);
  const [qrState, setQrState] = useState<{
    key: string;
    dataUrl: string;
  } | null>(null);
  const copied = Boolean(receipt && copiedReceiptNo === receipt.receiptNo);

  const verifyPath = receipt
    ? buildReceiptVerifyPath(receipt.receiptNo, receipt.verificationSig)
    : "";
  const qrCacheKey = receipt ? `${receipt.receiptNo}::${receipt.verificationSig || ""}` : "";
  const qrDataUrl =
    qrState && qrState.key === qrCacheKey ? qrState.dataUrl : null;

  // Lazily generate QR code PNG only while a receipt modal is open
  useEffect(() => {
    if (!receipt || typeof window === "undefined") return;
    let cancelled = false;
    const targetUrl = `${window.location.origin}${buildReceiptVerifyPath(
      receipt.receiptNo,
      receipt.verificationSig,
    )}`;

    import("qrcode")
      .then((QRCode) =>
        QRCode.toDataURL(targetUrl, {
          width: 180,
          margin: 1,
          errorCorrectionLevel: "M",
          color: { dark: "#072A1F", light: "#FFFFFF" },
        }),
      )
      .then((dataUrl) => {
        if (!cancelled) {
          setQrState({ key: qrCacheKey, dataUrl });
        }
      })
      .catch(() => {
        // Non-blocking fallback if QR canvas fails
      });

    return () => {
      cancelled = true;
    };
  }, [receipt, qrCacheKey]);

  // Clean up body print flag after browser print preview finishes, switches mode, or modal closes
  useEffect(() => {
    const clearPrintFlag = () => {
      document.body.removeAttribute("data-printing-receipt");
    };
    const printMq = window.matchMedia?.("print");
    const handlePrintMediaChange = (e: MediaQueryListEvent) => {
      if (!e.matches) clearPrintFlag();
    };
    if (!receipt) {
      clearPrintFlag();
    }
    window.addEventListener("afterprint", clearPrintFlag);
    printMq?.addEventListener?.("change", handlePrintMediaChange);
    return () => {
      clearPrintFlag();
      window.removeEventListener("afterprint", clearPrintFlag);
      printMq?.removeEventListener?.("change", handlePrintMediaChange);
    };
  }, [receipt]);

  const handleCopySummary = async () => {
    if (!receipt) return;
    try {
      const summary = buildCopySummaryText(receipt, siteConfig.siteName);
      await navigator.clipboard.writeText(summary);
      setCopiedReceiptNo(receipt.receiptNo);
      toast.success("Receipt summary copied to clipboard");
      window.setTimeout(() => setCopiedReceiptNo(null), 2000);
    } catch {
      toast.error("Could not copy receipt summary");
    }
  };

  const handlePrint = () => {
    if (typeof document === "undefined") return;
    document.body.setAttribute("data-printing-receipt", "true");
    window.print();
  };

  const modalTitle =
    receipt?.kind === "WAIVER"
      ? "Verified Waiver Voucher"
      : receipt?.kind === "RETURN"
        ? "Verified Payout Voucher"
        : "Verified Deposit Receipt";

  return (
    <>
      <CustomModal
        isOpen={Boolean(receipt)}
        onClose={onClose}
        title={modalTitle}
        subtitle={
          receipt ? `Ref: ${receipt.receiptNo} · ${receipt.memberName}` : undefined
        }
        className="max-w-lg"
      >
        {receipt && (
          <div className="space-y-4">
            <ReceiptVoucherCard
              receipt={receipt}
              siteName={siteConfig.siteName}
              logoUrl={siteConfig.logoUrl}
              supportEmail={siteConfig.supportEmail}
              qrDataUrl={qrDataUrl}
            />

            {/* Optional proof screenshot preview kept cleanly outside print voucher */}
            {receipt.proofImage && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-muted-foreground">
                    Attached Payment Proof
                  </span>
                  <a
                    href={receipt.proofImage}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-primary hover:text-brand-dark cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Full Size
                  </a>
                </div>
                <div className="relative w-full h-44 rounded-md border border-border bg-background overflow-hidden">
                  <Image
                    src={receipt.proofImage}
                    alt={`${receipt.receiptNo} proof`}
                    fill
                    sizes="(max-width: 768px) 95vw, 480px"
                    className="object-contain p-1.5"
                  />
                </div>
              </div>
            )}

            {/* Quick user actions */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-border">
              <Link
                href={verifyPath}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-card text-xs font-medium text-primary hover:bg-muted cursor-pointer mr-auto"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Verify Proof
              </Link>

              <button
                type="button"
                onClick={handleCopySummary}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-border bg-card text-xs font-medium text-foreground hover:bg-muted cursor-pointer"
              >
                {copied ? (
                  <Check className="w-3.5 h-3.5 text-primary" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copied ? "Copied" : "Copy Summary"}
              </button>

              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-brand-dark cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Save PDF
              </button>
            </div>
          </div>
        )}
      </CustomModal>

      {/* Hidden isolated print container rendered only while modal has an active receipt */}
      {receipt &&
        typeof document !== "undefined" &&
        createPortal(
          <div id="jj-receipt-print-root" className="hidden">
            <ReceiptVoucherCard
              receipt={receipt}
              siteName={siteConfig.siteName}
              logoUrl={siteConfig.logoUrl}
              supportEmail={siteConfig.supportEmail}
              qrDataUrl={qrDataUrl}
              forPrint
            />
          </div>,
          document.body,
        )}
    </>
  );
}
