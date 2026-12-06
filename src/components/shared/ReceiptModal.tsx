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
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-border bg-card">
        <div className="flex items-center gap-2 min-w-0">
          <div className="relative h-7 w-24 shrink-0">
            <Image
              src={logoUrl}
              alt={siteName}
              fill
              sizes="96px"
              loading="eager"
              className="object-contain object-left"
              unoptimized={logoUrl.startsWith("http")}
            />
          </div>
        </div>
        <div className="text-right shrink-0 flex items-center gap-2.5 sm:block">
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
          <p className="font-mono text-xs font-bold text-foreground sm:mt-0.5">
            {receipt.receiptNo}
          </p>
        </div>
      </div>

      {/* Hero amount stamp with dashed voucher divider */}
      <div className="px-4 py-2.5 text-center bg-muted/35 border-b border-dashed border-border">
        <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          {fee > 0
            ? "Net Disbursed"
            : isWaiver
              ? "Waived / Donated Amount"
              : isReturn
                ? "Disbursed Amount"
                : "Confirmed Savings"}
        </p>
        <p
          className={`text-xl sm:text-2xl font-bold font-money mt-0.5 ${heroColor}`}
        >
          {formatTaka(fee > 0 ? netDisbursed : receipt.amount)}
        </p>
        {fee > 0 && (
          <p className="text-[11px] text-muted-foreground font-money mt-0.5">
            Gross Settled {formatTaka(receipt.amount)} · Fee{" "}
            {formatTaka(fee)}
          </p>
        )}
      </div>

      {/* Compact 2-column voucher metadata */}
      <div className="px-4 py-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <div>
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
            Member
          </span>
          <span className="font-semibold text-foreground block truncate">
            {receipt.memberName}
          </span>
        </div>

        <div className="text-right">
          <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
            Transaction Date
          </span>
          <span className="font-medium text-foreground block">
            {formatDate(receipt.date)}
          </span>
        </div>

        {receipt.month && (
          <div>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
              Savings Month
            </span>
            <span className="font-medium text-foreground block">
              {formatMonthLabel(receipt.month)}
            </span>
          </div>
        )}

        {receipt.returnTypeLabel && (
          <div>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
              Settlement Type
            </span>
            <span className="font-medium text-foreground block">
              {receipt.returnTypeLabel}
            </span>
          </div>
        )}

        {(receipt.paymentAccountName || receipt.paymentMethod) && (
          <div className={receipt.month || receipt.returnTypeLabel ? "text-right" : ""}>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
              {isReturn ? "Paid From" : "Payment Account"}
            </span>
            <span className="font-medium text-foreground block truncate">
              {receipt.paymentAccountName ||
                getPaymentMethodLabel(receipt.paymentMethod || "")}
              {receipt.paymentAccountName && receipt.paymentMethod
                ? ` (${getPaymentMethodLabel(receipt.paymentMethod)})`
                : ""}
            </span>
          </div>
        )}

        {receipt.recipientAccount && (
          <div>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
              Recipient Account
            </span>
            <span className="font-mono font-medium text-foreground block break-all">
              {receipt.recipientAccount}
            </span>
          </div>
        )}

        {receipt.trxId && (
          <div>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
              TrxID
            </span>
            <span className="font-mono font-semibold text-foreground block break-all">
              {receipt.trxId}
            </span>
          </div>
        )}

        {receipt.verifiedByName && (
          <div className="text-right col-start-2">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
              Verified By
            </span>
            <span className="font-semibold text-foreground block truncate">
              {receipt.verifiedByName}
              {receipt.verifiedByRole ? ` (${receipt.verifiedByRole})` : ""}
            </span>
            {receipt.verifiedAt && (
              <span className="block text-[10px] text-muted-foreground">
                {formatDateTime(receipt.verifiedAt)}
              </span>
            )}
          </div>
        )}

        {receipt.note && (
          <div className="col-span-2 pt-1.5 border-t border-border/70">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground block mb-0.5">
              Note
            </span>
            <p className="text-foreground bg-muted/40 border border-border rounded px-2.5 py-1 text-xs leading-snug">
              {receipt.note}
            </p>
          </div>
        )}
      </div>

      {/* High-contrast, large-quiet-zone QR verification strip */}
      <div className="px-4 py-2.5 bg-muted/20 border-t border-dashed border-border flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
            <QrCode className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>Tamper-Proof QR Verification</span>
          </div>
          <p className="text-[11px] text-muted-foreground leading-snug">
            Scan with phone camera or check{" "}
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
          <div className="relative w-24 h-24 shrink-0 rounded border border-border bg-white p-1 shadow-xs">
            <Image
              src={qrDataUrl}
              alt={`Verify ${receipt.receiptNo}`}
              width={96}
              height={96}
              unoptimized
              loading="eager"
              className="w-full h-full object-contain"
            />
          </div>
        )}
      </div>

      {/* Footer note */}
      <div className="px-4 py-2 bg-muted/40 border-t border-border flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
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
          width: 320,
          margin: 2,
          errorCorrectionLevel: "L",
          color: { dark: "#000000", light: "#FFFFFF" },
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
        className="max-w-xl"
      >
        {receipt && (
          <div className="space-y-3">
            <ReceiptVoucherCard
              receipt={receipt}
              siteName={siteConfig.siteName}
              logoUrl={siteConfig.logoUrl}
              supportEmail={siteConfig.supportEmail}
              qrDataUrl={qrDataUrl}
            />

            {/* Compact proof screenshot thumbnail kept cleanly outside print voucher */}
            {receipt.proofImage && (
              <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/20 p-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <a
                    href={receipt.proofImage}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="relative w-11 h-11 shrink-0 rounded border border-border bg-background overflow-hidden cursor-pointer"
                    title="Open proof screenshot"
                  >
                    <Image
                      src={receipt.proofImage}
                      alt={`${receipt.receiptNo} proof`}
                      fill
                      sizes="44px"
                      className="object-cover"
                    />
                  </a>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground">
                      Attached Payment Proof
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      Uploaded receipt / screenshot preview
                    </p>
                  </div>
                </div>
                <a
                  href={receipt.proofImage}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-border bg-card text-xs font-medium text-primary hover:bg-muted cursor-pointer shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Full Size
                </a>
              </div>
            )}

            {/* Quick user actions */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-1.5 border-t border-border">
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
