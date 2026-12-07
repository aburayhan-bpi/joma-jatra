"use client";

import InlineLoader from "@/components/shared/InlineLoader";
import useAuth from "@/hooks/useAuth";
import { useSiteConfig } from "@/hooks/useSiteConfig";
import { isValidCanonicalReceiptRef } from "@/lib/receipt";
import { useLazyVerifyProofQuery } from "@/redux/api/verify/verifyApi";
import type {
  IVerifyReceiptResult,
  IVerifyStatementResult,
} from "@/types/global";
import { formatDate, formatDateTime } from "@/utils/formatDate";
import { formatMonthLabel, formatTaka } from "@/utils/formatMoney";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  Lock,
  QrCode,
  RotateCcw,
  Search,
  SearchX,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";

function getErrorMessage(err: unknown): string {
  if (
    err &&
    typeof err === "object" &&
    "data" in err &&
    err.data &&
    typeof err.data === "object" &&
    "message" in err.data &&
    typeof (err.data as { message?: unknown }).message === "string"
  ) {
    return (err.data as { message: string }).message;
  }
  return "Could not verify the reference right now. Please try again.";
}

function ReceiptVerificationCard({ result }: { result: IVerifyReceiptResult }) {
  if (result.verdict === "TAMPERED_SEAL") {
    return (
      <div className="bg-card border border-destructive/40 border-t-4 border-t-destructive rounded-md p-5 sm:p-6 space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-destructive/10 text-destructive flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-destructive">
              Cryptographic Seal Mismatch
            </span>
            <h2 className="text-base sm:text-lg font-bold text-foreground mt-0.5">
              Possible Alteration or Invalid Seal Detected
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed">
              The security seal presented for{" "}
              <span className="font-mono font-semibold text-foreground">
                {result.receiptNo}
              </span>{" "}
              does not match JomaJatra&apos;s cryptographic ledger signature. For
              security, no ledger details are displayed.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (result.verdict === "NOT_FOUND" || !result.record) {
    return (
      <div className="bg-card border border-amber-300/70 border-t-4 border-t-amber-500 rounded-md p-5 sm:p-6 space-y-2.5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-amber-500/10 text-amber-700 flex items-center justify-center shrink-0">
            <SearchX className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-amber-700">
              No Approved Record Found
            </span>
            <h2 className="text-base sm:text-lg font-bold text-foreground mt-0.5">
              {result.receiptNo} is not an active verified receipt
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed">
              Pending, rejected, deleted, or unapproved transactions do not
              verify as official ledger receipts. Check the reference ID and try
              again.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const { record } = result;
  const isSealed = result.verdict === "VERIFIED_SEALED";
  const hasFee = record.type === "RETURN" && record.payoutFee > 0;

  return (
    <div className="bg-card border border-border border-t-4 border-t-primary rounded-md overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-border bg-primary/5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0">
            {isSealed ? (
              <ShieldCheck className="w-5 h-5" />
            ) : (
              <CheckCircle2 className="w-5 h-5" />
            )}
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-primary block leading-snug">
              {isSealed
                ? "Cryptographically Sealed & Verified"
                : result.privacyMasked
                  ? "Official Record Found (Privacy Masked)"
                  : "Verified in Official Ledger"}
            </span>
            <p className="text-sm font-semibold text-foreground break-words">
              {record.typeLabel}
            </p>
          </div>
        </div>
        <span className="self-start sm:self-auto font-mono text-xs font-bold px-2.5 py-1 rounded bg-background border border-border text-foreground shrink-0">
          {result.receiptNo}
        </span>
      </div>

      <div className="px-4 sm:px-5 py-3.5 sm:py-4 text-center bg-muted/25 border-b border-dashed border-border">
        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {hasFee
            ? "Net Disbursed Amount"
            : record.type === "WAIVER"
              ? "Verified Waived Amount"
              : record.type === "RETURN"
                ? "Verified Disbursed Amount"
                : "Verified Confirmed Deposit"}
        </p>
        <p className="text-2xl sm:text-3xl font-bold font-money text-primary mt-1">
          {formatTaka(hasFee ? record.netAmount : record.amount)}
        </p>
        {hasFee && (
          <p className="text-xs text-muted-foreground font-money mt-1">
            Gross Settled {formatTaka(record.amount)} &middot; Payout Fee{" "}
            {formatTaka(record.payoutFee)}
          </p>
        )}
      </div>

      <div className="p-4 sm:p-5 space-y-2.5 text-xs sm:text-sm">
        <div className="flex items-start justify-between gap-3">
          <span className="text-muted-foreground shrink-0">Account Holder</span>
          <span className="font-semibold text-foreground text-right min-w-0 break-words">
            {record.memberName}
          </span>
        </div>

        <div className="flex items-start justify-between gap-3">
          <span className="text-muted-foreground shrink-0">Transaction Date</span>
          <span className="font-medium text-foreground text-right min-w-0">
            {formatDate(record.transactionDate)}
          </span>
        </div>

        {record.month && (
          <div className="flex items-start justify-between gap-3">
            <span className="text-muted-foreground shrink-0">Savings Period</span>
            <span className="font-medium text-foreground text-right min-w-0">
              {formatMonthLabel(record.month)}
            </span>
          </div>
        )}

        {record.paymentMethodLabel && (
          <div className="flex items-start justify-between gap-3">
            <span className="text-muted-foreground shrink-0">Channel</span>
            <span className="font-medium text-foreground text-right min-w-0">
              {record.paymentMethodLabel}
            </span>
          </div>
        )}

        {record.verifiedAt && (
          <div className="flex items-start justify-between gap-3">
            <span className="text-muted-foreground shrink-0">Approved On</span>
            <span className="font-medium text-foreground text-right min-w-0">
              {formatDateTime(record.verifiedAt)}
            </span>
          </div>
        )}

        {(record.verifiedByName || record.verifiedByRole) && (
          <div className="flex items-start justify-between gap-3 pt-2 border-t border-border/70">
            <span className="text-muted-foreground shrink-0">Approved By</span>
            <span className="font-medium text-foreground text-right min-w-0 break-words">
              {record.verifiedByName
                ? `${record.verifiedByName}${record.verifiedByRole ? ` (${record.verifiedByRole})` : ""}`
                : `Authorized ${record.verifiedByRole} Officer`}
            </span>
          </div>
        )}

        {result.privacyMasked && (
          <div className="mt-3 rounded border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 flex items-start gap-2">
            <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
            <span>
              Holder name is partially masked for privacy. Scan the receipt&apos;s
              QR code or enter its 16-character Security Seal above (or sign in)
              to confirm the full holder name and seal signature.
            </span>
          </div>
        )}

        <p className="pt-2 text-[11px] text-muted-foreground flex items-center gap-1.5">
          <Lock className="w-3 h-3 shrink-0" />
          <span>
            Sensitive account numbers, phone/email, TrxIDs, and attachments are
            hidden on public verification views.
          </span>
        </p>
      </div>
    </div>
  );
}

function StatementVerificationCard({
  result,
}: {
  result: IVerifyStatementResult;
}) {
  if (!result.verified || result.verdict === "TAMPERED_SEAL" || !result.certifiedSummary) {
    return (
      <div className="bg-card border border-destructive/40 border-t-4 border-t-destructive rounded-md p-5 sm:p-6 space-y-2.5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-destructive/10 text-destructive flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-destructive">
              Tampered Statement Signature
            </span>
            <h2 className="text-base sm:text-lg font-bold text-foreground mt-0.5">
              Statement Integrity Check Failed
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed">
              This statement token could not be cryptographically verified. Its
              numbers or payload may have been modified outside JomaJatra.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const summary = result.certifiedSummary;
  const live = result.liveComparison;

  return (
    <div className="bg-card border border-border border-t-4 border-t-primary rounded-md overflow-hidden">
      <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-border bg-primary/5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-3">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full bg-primary/15 text-primary flex items-center justify-center shrink-0">
            <FileCheck2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <span className="text-[11px] font-bold uppercase tracking-wider text-primary block">
              Authentic PDF Statement Snapshot
            </span>
            <h2 className="text-sm sm:text-base font-bold text-foreground break-words">
              {summary.title}
            </h2>
            <p className="text-xs text-muted-foreground break-words">
              {summary.subtitle}
            </p>
          </div>
        </div>
        {result.seal && (
          <div className="sm:text-right shrink-0">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
              Seal ID
            </span>
            <span className="font-mono text-xs font-bold text-foreground">
              {result.seal}
            </span>
          </div>
        )}
      </div>

      <div className="p-4 sm:p-5 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
          <div className="rounded border border-border bg-muted/25 p-2.5 sm:p-3 min-w-0">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
              Total Saved
            </span>
            <span className="text-sm sm:text-base font-bold font-money text-foreground mt-0.5 block break-words">
              {formatTaka(summary.totalDeposited)}
            </span>
          </div>
          <div className="rounded border border-border bg-muted/25 p-2.5 sm:p-3 min-w-0">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
              Returned
            </span>
            <span className="text-sm sm:text-base font-bold font-money text-foreground mt-0.5 block break-words">
              {formatTaka(summary.totalReturned)}
            </span>
          </div>
          <div className="rounded border border-border bg-muted/25 p-2.5 sm:p-3 min-w-0">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground block">
              Charges
            </span>
            <span className="text-sm sm:text-base font-bold font-money text-foreground mt-0.5 block break-words">
              {formatTaka(summary.totalCharges)}
            </span>
          </div>
          <div className="rounded border border-primary/30 bg-primary/5 p-2.5 sm:p-3 min-w-0">
            <span className="text-[10px] uppercase tracking-wider text-primary font-semibold block">
              Certified Net
            </span>
            <span className="text-sm sm:text-base font-bold font-money text-primary mt-0.5 block break-words">
              {formatTaka(summary.netBalance)}
            </span>
          </div>
        </div>

        {result.issuedAt && (
          <p className="text-xs text-muted-foreground">
            Statement snapshot certified on{" "}
            <span className="font-medium text-foreground">
              {formatDateTime(result.issuedAt)}
            </span>
          </p>
        )}

        {live && (
          <div
            className={`rounded-md border p-3.5 text-xs space-y-1.5 ${
              live.matchesLiveLedger
                ? "border-primary/25 bg-primary/5 text-foreground"
                : "border-amber-200 bg-amber-50/70 text-amber-950"
            }`}
          >
            <div className="flex items-center gap-1.5 font-semibold">
              {live.matchesLiveLedger ? (
                <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              )}
              <span>
                {live.matchesLiveLedger
                  ? "Matches Current Live Database Totals"
                  : "Live Ledger Updated Since Export"}
              </span>
            </div>
            <p className="text-muted-foreground leading-relaxed">{live.note}</p>
            {!live.matchesLiveLedger &&
              live.liveNetBalance !== undefined &&
              live.liveTotalDeposited !== undefined &&
              live.liveTotalReturned !== undefined &&
              live.liveTotalCharges !== undefined && (
                <p className="font-money font-semibold pt-1 text-foreground">
                  Current Live Net: {formatTaka(live.liveNetBalance)} (Saved{" "}
                  {formatTaka(live.liveTotalDeposited)} &middot; Returned{" "}
                  {formatTaka(live.liveTotalReturned)} &middot; Charges{" "}
                  {formatTaka(live.liveTotalCharges)})
                </p>
              )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function VerifyProofClient() {
  const isAuthenticated = useAuth();
  const { siteConfig } = useSiteConfig();
  const router = useRouter();
  const searchParams = useSearchParams();

  const urlRef = searchParams.get("ref") || "";
  const urlSig = searchParams.get("sig") || "";
  const urlStmt = searchParams.get("stmt") || "";

  const [draftRef, setDraftRef] = useState<string | null>(null);
  const [draftSig, setDraftSig] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [manualLookupOpen, setManualLookupOpen] = useState(false);

  const refInput = draftRef !== null ? draftRef : urlRef;
  const sigInput = draftSig !== null ? draftSig : urlSig;

  const [triggerVerify, { data, isFetching, error, reset }] =
    useLazyVerifyProofQuery();

  const lastQueryKeyRef = useRef<string>("");

  // Trigger live verification cleanly whenever URL verification parameters change
  useEffect(() => {
    const queryKey = `${urlRef}::${urlSig}::${urlStmt}`;
    if (!urlRef && !urlStmt) {
      lastQueryKeyRef.current = "";
      return;
    }

    if (lastQueryKeyRef.current === queryKey) return;
    lastQueryKeyRef.current = queryKey;

    if (urlStmt) {
      void triggerVerify({ stmt: urlStmt });
    } else if (urlRef) {
      void triggerVerify({
        ref: urlRef.trim().toUpperCase(),
        ...(urlSig.trim() ? { sig: urlSig.trim().toUpperCase() } : {}),
      });
    }
  }, [urlRef, urlSig, urlStmt, triggerVerify]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanedRef = refInput.trim().toUpperCase();
    const cleanedSig = sigInput.trim().toUpperCase();

    if (!cleanedRef) {
      setValidationError("Please enter a receipt or voucher reference number.");
      return;
    }
    if (!isValidCanonicalReceiptRef(cleanedRef)) {
      setValidationError(
        "Use a valid reference format like DEP-20261205-8A2F9C, PAY-20261205-8A2F9C, or WAV-20261205-8A2F9C.",
      );
      return;
    }
    if (cleanedSig && !/^[A-F0-9]{16}$/.test(cleanedSig)) {
      setValidationError(
        "Security Seal Code must be the 16-character hexadecimal code printed on the receipt.",
      );
      return;
    }

    setValidationError(null);
    setDraftRef(cleanedRef);
    setDraftSig(cleanedSig);
    const nextParams = new URLSearchParams({ ref: cleanedRef });
    if (cleanedSig) nextParams.set("sig", cleanedSig);

    const nextKey = `${cleanedRef}::${cleanedSig}::`;
    lastQueryKeyRef.current = nextKey;
    router.replace(`/verify?${nextParams.toString()}`);
    void triggerVerify({
      ref: cleanedRef,
      ...(cleanedSig ? { sig: cleanedSig } : {}),
    });
  };

  const handleReset = () => {
    setDraftRef("");
    setDraftSig("");
    setValidationError(null);
    setManualLookupOpen(true);
    lastQueryKeyRef.current = "";
    reset();
    router.replace("/verify");
  };

  const result = data?.data;
  const hasActiveResult = Boolean((urlRef || urlStmt) && result);
  const showForm = !hasActiveResult || manualLookupOpen;

  const lookupForm = (
    <form
      onSubmit={handleSubmit}
      className="bg-card border border-border rounded-md p-4 sm:p-5 space-y-3.5"
    >
      {urlStmt && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-primary/25 bg-primary/5 px-3 py-2 text-xs text-primary">
          <span className="font-medium">
            Inspecting signed PDF statement QR token
          </span>
          <button
            type="button"
            onClick={handleReset}
            className="font-semibold underline hover:no-underline cursor-pointer shrink-0"
          >
            Check a Receipt Instead
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
        <div className="sm:col-span-7 space-y-1">
          <label
            htmlFor="verify-ref-input"
            className="text-xs font-medium text-foreground block"
          >
            Receipt / Voucher Reference
          </label>
          <input
            id="verify-ref-input"
            type="text"
            value={refInput}
            onChange={(e) => {
              setDraftRef(e.target.value.toUpperCase());
              setValidationError(null);
            }}
            placeholder="e.g. DEP-20261205-8A2F9C"
            autoComplete="off"
            spellCheck={false}
            className="w-full h-10 px-3 rounded border border-input bg-background font-mono text-base sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary"
          />
        </div>

        <div className="sm:col-span-5 space-y-1">
          <label
            htmlFor="verify-sig-input"
            className="text-xs font-medium text-foreground block"
          >
            Security Seal{" "}
            <span className="text-muted-foreground font-normal">
              (Optional)
            </span>
          </label>
          <input
            id="verify-sig-input"
            type="text"
            value={sigInput}
            onChange={(e) => {
              setDraftSig(e.target.value.toUpperCase());
              setValidationError(null);
            }}
            placeholder="16-char Seal Code"
            maxLength={16}
            autoComplete="off"
            spellCheck={false}
            className="w-full h-10 px-3 rounded border border-input bg-background font-mono text-base sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/25 focus:border-primary"
          />
        </div>
      </div>

      {validationError && (
        <p className="text-xs text-destructive font-medium">
          {validationError}
        </p>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
        <span className="text-[11px] text-muted-foreground leading-snug">
          Prefixes:{" "}
          <code className="font-mono text-foreground">DEP-</code> Deposit,{" "}
          <code className="font-mono text-foreground">PAY-</code> Return,{" "}
          <code className="font-mono text-foreground">WAV-</code> Waiver
        </span>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {(refInput || sigInput || urlStmt) && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-1 h-10 sm:h-9 px-3 rounded border border-border bg-background text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Clear
            </button>
          )}
          <button
            type="submit"
            disabled={isFetching}
            className="inline-flex flex-1 sm:flex-initial items-center justify-center gap-1.5 h-10 sm:h-9 px-4 rounded bg-primary text-primary-foreground text-xs font-semibold hover:bg-brand-dark disabled:opacity-60 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            {isFetching ? "Verifying..." : "Verify Proof"}
          </button>
        </div>
      </div>
    </form>
  );

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Minimal top verification bar */}
      <header className="border-b border-border bg-card">
        <div className="max-w-2xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <Link
            href="/"
            prefetch={false}
            className="inline-flex items-center gap-2 min-w-0 cursor-pointer"
          >
            <div className="relative h-7 w-24 shrink-0">
              <Image
                src={siteConfig.logoUrl}
                alt={siteConfig.siteName}
                fill
                sizes="96px"
                loading="eager"
                className="object-contain object-left"
                unoptimized={siteConfig.logoUrl.startsWith("http")}
              />
            </div>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border border-primary/25 bg-primary/10 text-primary shrink-0">
              <ShieldCheck className="w-3 h-3" />
              Verify
            </span>
          </Link>

          <Link
            href={isAuthenticated ? "/dashboard" : "/login"}
            prefetch={false}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
          >
            <span>Open App</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </header>

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-4 sm:space-y-5">
        {/* Compact Intro */}
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
            <QrCode className="w-4 h-4 shrink-0" />
            <span>Tamper-Proof Receipt &amp; Statement Verification</span>
          </div>
          <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-foreground">
            Verify {siteConfig.siteName} Ledger Proof
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
            Scan any QR code on an official receipt or PDF statement, or enter a
            receipt reference below to confirm authenticity directly against the
            live database.
          </p>
        </div>

        {/* Verification Results prioritized above fold when arriving from a QR link */}
        {isFetching && <InlineLoader text="Checking live cryptographic proof..." />}

        {!isFetching && error && (
          <div className="bg-card border border-destructive/40 rounded-md p-4 text-xs sm:text-sm text-destructive flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{getErrorMessage(error)}</span>
          </div>
        )}

        {!isFetching && !error && hasActiveResult && result && (
          <div className="space-y-3">
            {result.kind === "RECEIPT" ? (
              <ReceiptVerificationCard result={result} />
            ) : (
              <StatementVerificationCard result={result} />
            )}

            {!showForm && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setManualLookupOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-border bg-card text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5" />
                  Verify Another Receipt or Edit Code
                </button>
              </div>
            )}
          </div>
        )}

        {showForm && lookupForm}
      </main>
    </div>
  );
}
