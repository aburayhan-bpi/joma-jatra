"use client";

import AppSelect from "@/components/shared/AppSelect";
import CustomModal from "@/components/shared/CustomModal";
import { Checkbox } from "@/components/ui/checkbox";
import { useSiteConfig } from "@/hooks/useSiteConfig";
import { useGetPaymentAccountsQuery } from "@/redux/api/accounts/accountsApi";
import { useLazyGetDepositsQuery } from "@/redux/api/deposits/depositsApi";
import { useGetMembersQuery } from "@/redux/api/members/membersApi";
import { useLazyGetReturnsQuery } from "@/redux/api/returns/returnsApi";
import {
  PAYMENT_METHODS,
  PaymentMethodType,
  RETURN_TYPES,
  ReturnType,
  TRANSACTION_STATUSES,
  TransactionStatus,
} from "@/types/backend";
import { IDeposit, IDepositReturn } from "@/types/global";
import { formatMonthLabel, getApiErrorMessage, getPaymentMethodLabel } from "@/utils/formatMoney";
import {
  CalendarRange,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Loader2,
  SlidersHorizontal,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export type ExportFileFormat = "pdf" | "xlsx";

export interface ExportStatementInitialFilters {
  search?: string;
  month?: string;
  status?: TransactionStatus | "";
  paymentMethod?: PaymentMethodType | "";
  paymentAccountId?: string;
  returnType?: ReturnType | "";
  fromDate?: string;
  toDate?: string;
  onlyDeleted?: boolean;
}

interface ExportStatementModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: "deposits" | "returns";
  initialFormat?: ExportFileFormat;
  initialFilters?: ExportStatementInitialFilters;
}

type DatePresetKey =
  | "all"
  | "this_month"
  | "last_month"
  | "last_3_months"
  | "this_year"
  | "custom";

function formatDhakaYmd(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function getDhakaTodayParts() {
  const ymd = formatDhakaYmd(new Date());
  const [y, m, d] = ymd.split("-").map(Number);
  return { ymd, year: y, month: m, day: d };
}

function resolveDatePreset(preset: Exclude<DatePresetKey, "custom">): {
  fromDate: string;
  toDate: string;
} {
  if (preset === "all") return { fromDate: "", toDate: "" };
  const { ymd, year, month } = getDhakaTodayParts();

  if (preset === "this_month") {
    const start = `${year}-${String(month).padStart(2, "0")}-01`;
    return { fromDate: start, toDate: ymd };
  }

  if (preset === "last_month") {
    const prevDate = new Date(Date.UTC(year, month - 2, 1));
    const py = prevDate.getUTCFullYear();
    const pm = prevDate.getUTCMonth() + 1;
    const lastDay = new Date(Date.UTC(py, pm, 0)).getUTCDate();
    return {
      fromDate: `${py}-${String(pm).padStart(2, "0")}-01`,
      toDate: `${py}-${String(pm).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`,
    };
  }

  if (preset === "last_3_months") {
    const startDate = new Date(Date.UTC(year, month - 3, 1));
    const sy = startDate.getUTCFullYear();
    const sm = startDate.getUTCMonth() + 1;
    return {
      fromDate: `${sy}-${String(sm).padStart(2, "0")}-01`,
      toDate: ymd,
    };
  }

  return {
    fromDate: `${year}-01-01`,
    toDate: ymd,
  };
}

function ExportStatementForm({
  onClose,
  mode,
  initialFormat = "pdf",
  initialFilters,
}: Omit<ExportStatementModalProps, "isOpen">) {
  const { siteConfig } = useSiteConfig();
  const isDeposits = mode === "deposits";

  const { data: membersRes } = useGetMembersQuery({ limit: 100 });
  const { data: accountsRes } = useGetPaymentAccountsQuery(
    { limit: 100 },
    { skip: !isDeposits },
  );

  const [triggerGetDeposits] = useLazyGetDepositsQuery();
  const [triggerGetReturns] = useLazyGetReturnsQuery();

  const [format, setFormat] = useState<ExportFileFormat>(initialFormat);
  const [preset, setPreset] = useState<DatePresetKey>(
    initialFilters?.fromDate || initialFilters?.toDate ? "custom" : "all",
  );
  const [fromDate, setFromDate] = useState(initialFilters?.fromDate || "");
  const [toDate, setToDate] = useState(initialFilters?.toDate || "");
  const [month, setMonth] = useState(initialFilters?.month || "");
  const [memberId, setMemberId] = useState("");
  const [status, setStatus] = useState<TransactionStatus | "">(
    initialFilters?.status || "",
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType | "">(
    initialFilters?.paymentMethod || "",
  );
  const [paymentAccountId, setPaymentAccountId] = useState(
    initialFilters?.paymentAccountId || "",
  );
  const [returnType, setReturnType] = useState<ReturnType | "">(
    initialFilters?.returnType || "",
  );
  const [search, setSearch] = useState(initialFilters?.search || "");

  const [includeSummaryStrip, setIncludeSummaryStrip] = useState(true);
  const [includeReferenceDetails, setIncludeReferenceDetails] = useState(true);
  const [includeReviewMeta, setIncludeReviewMeta] = useState(true);
  const [landscape, setLandscape] = useState(true);
  const [isExporting, setIsExporting] = useState(false);

  const applyPreset = (key: Exclude<DatePresetKey, "custom">) => {
    setPreset(key);
    const range = resolveDatePreset(key);
    setFromDate(range.fromDate);
    setToDate(range.toDate);
    if (key !== "all") {
      setMonth("");
    }
  };

  const buildPeriodLabel = () => {
    if (fromDate && toDate) return `${fromDate} to ${toDate}`;
    if (fromDate) return `From ${fromDate}`;
    if (toDate) return `Until ${toDate}`;
    if (month) return formatMonthLabel(month);
    return "All Dates";
  };

  const buildFilterSummary = () => {
    const parts: string[] = [];
    if (status) parts.push(`Status: ${status}`);
    if (memberId) {
      const m = (membersRes?.data || []).find((item) => item.id === memberId);
      if (m) parts.push(`Member: ${m.name}`);
    }
    if (paymentMethod) {
      parts.push(`Method: ${getPaymentMethodLabel(paymentMethod)}`);
    }
    if (isDeposits && paymentAccountId) {
      const acc = (accountsRes?.data || []).find(
        (item) => item.id === paymentAccountId,
      );
      if (acc) parts.push(`Account: ${acc.accountName}`);
    }
    if (!isDeposits && returnType) {
      parts.push(`Type: ${returnType.replace(/_/g, " ")}`);
    }
    if (search.trim()) parts.push(`Search: "${search.trim()}"`);
    if (initialFilters?.onlyDeleted) parts.push("Trash Records");
    return parts.join(" • ");
  };

  const handleDownload = async () => {
    if (fromDate && toDate && fromDate > toDate) {
      toast.error("Start date cannot be later than end date");
      return;
    }

    setIsExporting(true);
    try {
      const exportMod = await import("@/utils/exportStatements");
      const opts = {
        brand: siteConfig,
        periodLabel: buildPeriodLabel(),
        filterSummary: buildFilterSummary() || undefined,
        includeSummaryStrip,
        includeReferenceDetails,
        includeReviewMeta,
        landscape,
      };

      if (isDeposits) {
        const allItems: IDeposit[] = [];
        let page = 1;
        let totalPage = 1;

        do {
          const res = await triggerGetDeposits(
            {
              page,
              limit: 500,
              search: search.trim() || undefined,
              month: month || undefined,
              memberId: memberId || undefined,
              status: status || undefined,
              paymentMethod: paymentMethod || undefined,
              paymentAccountId: paymentAccountId || undefined,
              fromDate: fromDate || undefined,
              toDate: toDate || undefined,
              onlyDeleted: initialFilters?.onlyDeleted || undefined,
            },
            false,
          ).unwrap();
          allItems.push(...(res.data || []));
          totalPage = res.meta?.totalPage || 1;
          page += 1;
        } while (page <= totalPage);

        if (allItems.length === 0) {
          toast.error("No deposits match the selected export criteria");
          return;
        }

        if (format === "pdf") {
          await exportMod.exportDepositsPdf(allItems, opts);
        } else {
          await exportMod.exportDepositsExcel(allItems, opts);
        }
        toast.success(
          `Exported ${allItems.length} deposit record${allItems.length === 1 ? "" : "s"} (${format.toUpperCase()})`,
        );
      } else {
        const allItems: IDepositReturn[] = [];
        let page = 1;
        let totalPage = 1;

        do {
          const res = await triggerGetReturns(
            {
              page,
              limit: 500,
              search: search.trim() || undefined,
              memberId: memberId || undefined,
              status: status || undefined,
              returnType: returnType || undefined,
              paymentMethod: paymentMethod || undefined,
              fromDate: fromDate || undefined,
              toDate: toDate || undefined,
              onlyDeleted: initialFilters?.onlyDeleted || undefined,
            },
            false,
          ).unwrap();
          allItems.push(...(res.data || []));
          totalPage = res.meta?.totalPage || 1;
          page += 1;
        } while (page <= totalPage);

        if (allItems.length === 0) {
          toast.error("No returns match the selected export criteria");
          return;
        }

        if (format === "pdf") {
          await exportMod.exportReturnsPdf(allItems, opts);
        } else {
          await exportMod.exportReturnsExcel(allItems, opts);
        }
        toast.success(
          `Exported ${allItems.length} return record${allItems.length === 1 ? "" : "s"} (${format.toUpperCase()})`,
        );
      }

      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to generate export"));
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1. Output Format Selector */}
      <div className="space-y-1.5">
        <label className="text-xs font-semibold text-foreground block">
          1. Statement Format
        </label>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setFormat("pdf")}
            className={`flex items-center gap-2.5 p-3 rounded-md border text-left transition-all cursor-pointer ${
              format === "pdf"
                ? "border-primary bg-primary/5 ring-2 ring-primary/15"
                : "border-border bg-card hover:bg-muted/40"
            }`}
          >
            <div
              className={`w-8 h-8 rounded flex items-center justify-center shrink-0 ${
                format === "pdf"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">
                PDF Statement
              </p>
              <p className="text-[11px] text-muted-foreground truncate">
                Print-ready editorial report
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setFormat("xlsx")}
            className={`flex items-center gap-2.5 p-3 rounded-md border text-left transition-all cursor-pointer ${
              format === "xlsx"
                ? "border-primary bg-primary/5 ring-2 ring-primary/15"
                : "border-border bg-card hover:bg-muted/40"
            }`}
          >
            <div
              className={`w-8 h-8 rounded flex items-center justify-center shrink-0 ${
                format === "xlsx"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-foreground">
                Excel Workbook
              </p>
              <p className="text-[11px] text-muted-foreground truncate">
                .xlsx with Summary sheet
              </p>
            </div>
          </button>
        </div>
      </div>

      {/* 2. Date Range & Quick Presets */}
      <div className="rounded-md border border-border bg-muted/20 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
            <CalendarRange className="w-3.5 h-3.5 text-primary" />
            2. Date Range
          </span>
          <span className="text-[11px] font-medium text-primary">
            {buildPeriodLabel()}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { key: "all", label: "All Dates" },
              { key: "this_month", label: "This Month" },
              { key: "last_month", label: "Last Month" },
              { key: "last_3_months", label: "Last 3 Months" },
              { key: "this_year", label: "This Year" },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => applyPreset(item.key)}
              className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                preset === item.key
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-medium text-muted-foreground block mb-1">
              From Date
            </label>
            <input
              type="date"
              value={fromDate}
              max={toDate || undefined}
              onChange={(e) => {
                const nextFrom = e.target.value;
                setFromDate(nextFrom);
                if (nextFrom && toDate && nextFrom > toDate) {
                  setToDate(nextFrom);
                }
                setPreset("custom");
                if (nextFrom) setMonth("");
              }}
              className="w-full h-9 px-2.5 rounded border border-input bg-card text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
          </div>
          <div>
            <label className="text-[11px] font-medium text-muted-foreground block mb-1">
              To Date
            </label>
            <input
              type="date"
              value={toDate}
              min={fromDate || undefined}
              onChange={(e) => {
                const nextTo = e.target.value;
                setToDate(nextTo);
                if (fromDate && nextTo && nextTo < fromDate) {
                  setFromDate(nextTo);
                }
                setPreset("custom");
                if (nextTo) setMonth("");
              }}
              className="w-full h-9 px-2.5 rounded border border-input bg-card text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
          </div>
        </div>
      </div>

      {/* 3. Record Filters */}
      <div className="rounded-md border border-border bg-card p-3.5 space-y-3">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Filter className="w-3.5 h-3.5 text-primary" />
          3. Scope &amp; Filters
        </span>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div>
            <label className="text-[11px] font-medium text-muted-foreground block mb-1">
              Member
            </label>
            <AppSelect
              value={memberId}
              onChange={setMemberId}
              options={[
                { value: "", label: "All Members" },
                ...(membersRes?.data || []).map((m) => ({
                  value: m.id,
                  label: m.name,
                })),
              ]}
              size="sm"
              className="w-full text-xs"
            />
          </div>

          <div>
            <label className="text-[11px] font-medium text-muted-foreground block mb-1">
              Status
            </label>
            <AppSelect
              value={status}
              onChange={(val) => setStatus((val as TransactionStatus) || "")}
              options={[
                { value: "", label: "All Statuses" },
                ...TRANSACTION_STATUSES.map((s) => ({ value: s, label: s })),
              ]}
              size="sm"
              className="w-full text-xs"
            />
          </div>

          <div>
            <label className="text-[11px] font-medium text-muted-foreground block mb-1">
              Payment Method
            </label>
            <AppSelect
              value={paymentMethod}
              onChange={(val) =>
                setPaymentMethod((val as PaymentMethodType) || "")
              }
              options={[
                { value: "", label: "All Methods" },
                ...PAYMENT_METHODS.map((m) => ({
                  value: m,
                  label: getPaymentMethodLabel(m),
                })),
              ]}
              size="sm"
              className="w-full text-xs"
            />
          </div>

          {isDeposits ? (
            <div>
              <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                Payment Account
              </label>
              <AppSelect
                value={paymentAccountId}
                onChange={setPaymentAccountId}
                options={[
                  { value: "", label: "All Accounts" },
                  ...(accountsRes?.data || []).map((acc) => ({
                    value: acc.id,
                    label: acc.accountName,
                  })),
                ]}
                size="sm"
                className="w-full text-xs"
              />
            </div>
          ) : (
            <div>
              <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                Return Type
              </label>
              <AppSelect
                value={returnType}
                onChange={(val) => setReturnType((val as ReturnType) || "")}
                options={[
                  { value: "", label: "All Return Types" },
                  ...RETURN_TYPES.map((t) => ({
                    value: t,
                    label: t.replace(/_/g, " "),
                  })),
                ]}
                size="sm"
                className="w-full text-xs"
              />
            </div>
          )}

          {isDeposits && (
            <div>
              <label className="text-[11px] font-medium text-muted-foreground block mb-1">
                Billing Month (Optional)
              </label>
              <input
                type="month"
                value={month}
                onChange={(e) => {
                  setMonth(e.target.value);
                  if (e.target.value) {
                    setFromDate("");
                    setToDate("");
                    setPreset("all");
                  }
                }}
                className="w-full h-8 px-2.5 rounded border border-input bg-card text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
              />
            </div>
          )}

          <div className={isDeposits ? "" : "sm:col-span-2"}>
            <label className="text-[11px] font-medium text-muted-foreground block mb-1">
              Keyword / Receipt #
            </label>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Receipt #, TrxID, note..."
              className="w-full h-8 px-2.5 rounded border border-input bg-card text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
          </div>
        </div>
      </div>

      {/* 4. Report Content & Layout Options */}
      <div className="rounded-md border border-border bg-card p-3.5 space-y-2.5">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <SlidersHorizontal className="w-3.5 h-3.5 text-primary" />
          4. Report Options
        </span>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <label className="inline-flex items-center gap-2 text-foreground cursor-pointer select-none">
            <Checkbox
              checked={includeSummaryStrip}
              onCheckedChange={(v) => setIncludeSummaryStrip(Boolean(v))}
            />
            <span>Include summary totals</span>
          </label>

          <label className="inline-flex items-center gap-2 text-foreground cursor-pointer select-none">
            <Checkbox
              checked={includeReferenceDetails}
              onCheckedChange={(v) => setIncludeReferenceDetails(Boolean(v))}
            />
            <span>Include Receipt #, TrxID &amp; notes</span>
          </label>

          <label className="inline-flex items-center gap-2 text-foreground cursor-pointer select-none">
            <Checkbox
              checked={includeReviewMeta}
              onCheckedChange={(v) => setIncludeReviewMeta(Boolean(v))}
            />
            <span>Include reviewer &amp; source</span>
          </label>

          {format === "pdf" && (
            <label className="inline-flex items-center gap-2 text-foreground cursor-pointer select-none">
              <Checkbox
                checked={landscape}
                onCheckedChange={(v) => setLandscape(Boolean(v))}
              />
              <span>Landscape A4 layout</span>
            </label>
          )}
        </div>
      </div>

      {/* Modal Actions */}
      <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-border">
        <button
          type="button"
          onClick={onClose}
          disabled={isExporting}
          className="h-9 px-3.5 rounded border border-border bg-card text-xs font-medium text-foreground hover:bg-muted transition-colors cursor-pointer disabled:opacity-60"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={handleDownload}
          disabled={isExporting}
          className="inline-flex items-center gap-1.5 h-9 px-4 rounded border border-primary bg-primary text-primary-foreground text-xs font-semibold hover:bg-brand-dark transition-colors cursor-pointer disabled:opacity-60"
        >
          {isExporting ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Generating {format.toUpperCase()}...
            </>
          ) : (
            <>
              <Download className="w-3.5 h-3.5" />
              Download {format === "pdf" ? "PDF" : "Excel"}
            </>
          )}
        </button>
      </div>
    </div>
  );
}

export default function ExportStatementModal({
  isOpen,
  onClose,
  mode,
  initialFormat = "pdf",
  initialFilters,
}: ExportStatementModalProps) {
  const title =
    mode === "deposits"
      ? "Export Deposits Statement"
      : "Export Returns & Settlements";
  const subtitle =
    "Choose format, custom date range, scope filters, and columns before downloading";

  return (
    <CustomModal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      className="max-w-xl"
    >
      {isOpen && (
        <ExportStatementForm
          key={`${mode}-${initialFormat}-${JSON.stringify(initialFilters || {})}`}
          onClose={onClose}
          mode={mode}
          initialFormat={initialFormat}
          initialFilters={initialFilters}
        />
      )}
    </CustomModal>
  );
}
