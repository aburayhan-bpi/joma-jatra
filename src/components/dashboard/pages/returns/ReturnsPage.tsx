"use client";

import { Pagination } from "@/components/dashboard/pagination";
import { SearchBar } from "@/components/dashboard/search-bar";
import AppSelect from "@/components/shared/AppSelect";
import ConfirmModal from "@/components/shared/ConfirmModal";
import EmptyState from "@/components/shared/EmptyState";
import InlineLoader from "@/components/shared/InlineLoader";
import PageHeader from "@/components/shared/PageHeader";
import ProofPreviewModal, {
  ProofPreviewData,
} from "@/components/shared/ProofPreviewModal";
import type { ReceiptModalData } from "@/components/shared/ReceiptModal";
import StatusPill from "@/components/shared/StatusPill";
import dynamic from "next/dynamic";
import { resolveReturnReceiptNo } from "@/lib/receipt";
import {
  useDeleteReturnMutation,
  useGetReturnsQuery,
  useRestoreReturnMutation,
} from "@/redux/api/returns/returnsApi";
import { selectCurrentUser } from "@/redux/features/user/authSlice";
import { useAppSelector } from "@/redux/hooks";
import {
  RETURN_TYPES,
  ReturnType,
  TRANSACTION_STATUSES,
  TransactionStatus,
} from "@/types/backend";
import { IDepositReturn } from "@/types/global";
import { evaluateReturnReviewPermission } from "@/utils/custodyPolicy";
import { formatDate } from "@/utils/formatDate";
import {
  formatTaka,
  getApiErrorMessage,
  getPaymentMethodLabel,
} from "@/utils/formatMoney";
import useSetParamsForPagination from "@/utils/setParamsForPagination";
import {
  CheckSquare,
  Eye,
  FileOutput,
  HandCoins,
  Pencil,
  Plus,
  ReceiptText,
  RotateCcw,
  SearchX,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import ReturnFormModal from "./ReturnFormModal";
import ReviewReturnModal from "./ReviewReturnModal";

const ReceiptModal = dynamic(() => import("@/components/shared/ReceiptModal"), {
  ssr: false,
});
const ExportStatementModal = dynamic(
  () => import("@/components/shared/ExportStatementModal"),
  { ssr: false },
);

/**
 * Returns & Settlements Ledger Page (/dashboard/returns)
 * Manages partial returns, full settlements, donated waivers, payout proofs,
 * Cashier anti-self-approval, and Admin Trash/Restore.
 */
export default function ReturnsPage() {
  const user = useAppSelector(selectCurrentUser);
  const isAdmin = user?.role === "ADMIN";
  const hasActiveCashier = Boolean(user?.hasActiveCashier);

  const searchParams = useSearchParams();
  const setParams = useSetParamsForPagination();

  const page = Number(searchParams.get("page") || "1");
  const search = searchParams.get("search") || "";
  const fromDate = searchParams.get("fromDate") || "";
  const toDate = searchParams.get("toDate") || "";
  const status = (searchParams.get("status") || "") as TransactionStatus | "";
  const returnType = (searchParams.get("returnType") || "") as ReturnType | "";
  const onlyDeleted = isAdmin && searchParams.get("trash") === "1";

  const { data: returnsRes, isLoading, isError, refetch } = useGetReturnsQuery({
    page,
    limit: 12,
    search: search || undefined,
    fromDate: fromDate || undefined,
    toDate: toDate || undefined,
    status: status || undefined,
    returnType: returnType || undefined,
    onlyDeleted: onlyDeleted || undefined,
  });

  const [deleteReturn, { isLoading: isDeleting }] = useDeleteReturnMutation();
  const [restoreReturn, { isLoading: isRestoring }] =
    useRestoreReturnMutation();

  const [formOpen, setFormOpen] = useState(false);
  const [editingReturn, setEditingReturn] = useState<IDepositReturn | null>(
    null,
  );
  const [reviewingReturn, setReviewingReturn] = useState<IDepositReturn | null>(
    null,
  );
  const [deletingReturn, setDeletingReturn] = useState<IDepositReturn | null>(
    null,
  );
  const [proofPreview, setProofPreview] = useState<ProofPreviewData | null>(
    null,
  );
  const [activeReceipt, setActiveReceipt] = useState<ReceiptModalData | null>(
    null,
  );
  const [exportModalOpen, setExportModalOpen] = useState(false);

  // Derive deep-link modal state directly from URL without useEffect
  const isActionNew = searchParams.get("action") === "new";
  const settleMemberIdParam = searchParams.get("settleMemberId") || undefined;
  const isFormModalOpen = formOpen || isActionNew || Boolean(settleMemberIdParam);

  const handleCloseFormModal = () => {
    setFormOpen(false);
    setEditingReturn(null);
    if (isActionNew || settleMemberIdParam) {
      setParams({ action: null, settleMemberId: null });
    }
  };

  const returns = returnsRes?.data || [];
  const meta = returnsRes?.meta;

  const handleConfirmDelete = async () => {
    if (!deletingReturn) return;
    try {
      await deleteReturn(deletingReturn.id).unwrap();
      toast.success("Return moved to trash");
      setDeletingReturn(null);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not delete return"));
    }
  };

  const handleRestore = async (id: string) => {
    try {
      await restoreReturn(id).unwrap();
      toast.success("Return restored");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not restore return"));
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Returns & Settlements"
        subtitle="Track partial withdrawals, member exit settlements, and payout proofs"
        actions={
          <>
            <button
              type="button"
              onClick={() => setExportModalOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 h-9 min-h-9 px-3.5 rounded border border-[#b4cabe] bg-card text-foreground text-xs font-medium leading-none shadow-[0_1px_2px_rgba(7,42,31,0.05)] hover:bg-muted hover:border-[#8faea0] transition-colors cursor-pointer"
            >
              <FileOutput className="w-3.5 h-3.5 text-primary" />
              Export
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={() =>
                  setParams({ trash: onlyDeleted ? null : "1", page: 1 })
                }
                className={`inline-flex items-center justify-center gap-1.5 h-9 min-h-9 px-3.5 rounded border text-xs font-medium leading-none shadow-[0_1px_2px_rgba(7,42,31,0.05)] transition-colors cursor-pointer ${
                  onlyDeleted
                    ? "bg-muted border-primary text-primary"
                    : "bg-card border-[#b4cabe] text-foreground hover:bg-muted hover:border-[#8faea0]"
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                {onlyDeleted ? "Viewing Trash" : "Trash"}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setEditingReturn(null);
                setFormOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 h-9 min-h-9 px-3.5 rounded border border-primary bg-primary text-primary-foreground text-xs font-medium leading-none shadow-[0_1px_2px_rgba(7,42,31,0.08)] hover:bg-brand-dark hover:border-brand-dark transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Request / Record Return
            </button>
          </>
        }
      />

      {/* Search & Filters */}
      <div className="bg-card border border-border rounded-md p-3.5 flex flex-wrap items-center gap-2.5">
        <SearchBar
          placeholder="Search Receipt #, TrxID, recipient, or reason..."
          className="flex-1 min-w-52"
        />

        <div className="flex items-center gap-1.5 h-9 px-2 rounded border border-input bg-card">
          <span className="text-[11px] font-medium text-muted-foreground">
            From
          </span>
          <input
            type="date"
            value={fromDate}
            max={toDate || undefined}
            onChange={(e) => {
              const nextFrom = e.target.value;
              setParams({
                fromDate: nextFrom || null,
                toDate: nextFrom && toDate && nextFrom > toDate ? nextFrom : toDate || null,
                page: 1,
              });
            }}
            aria-label="Filter from date"
            className="bg-transparent text-xs text-foreground focus:outline-none"
          />
          <span className="text-xs text-muted-foreground">–</span>
          <span className="text-[11px] font-medium text-muted-foreground">
            To
          </span>
          <input
            type="date"
            value={toDate}
            min={fromDate || undefined}
            onChange={(e) => {
              const nextTo = e.target.value;
              setParams({
                toDate: nextTo || null,
                fromDate:
                  fromDate && nextTo && nextTo < fromDate
                    ? nextTo
                    : fromDate || null,
                page: 1,
              });
            }}
            aria-label="Filter to date"
            className="bg-transparent text-xs text-foreground focus:outline-none"
          />
        </div>

        <AppSelect
          value={status}
          onChange={(val) => setParams({ status: val || null, page: 1 })}
          options={[
            { value: "", label: "All Statuses" },
            ...TRANSACTION_STATUSES.map((s) => ({ value: s, label: s })),
          ]}
          className="w-36 text-xs"
        />

        <AppSelect
          value={returnType}
          onChange={(val) => setParams({ returnType: val || null, page: 1 })}
          options={[
            { value: "", label: "All Return Types" },
            ...RETURN_TYPES.map((t) => ({
              value: t,
              label: t.replace(/_/g, " "),
            })),
          ]}
          className="w-44 text-xs"
        />

        {(status || returnType || fromDate || toDate || search) && (
          <button
            type="button"
            onClick={() =>
              setParams({
                status: null,
                returnType: null,
                fromDate: null,
                toDate: null,
                search: null,
                page: 1,
              })
            }
            className="h-9 px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      {/* Returns Table */}
      {isLoading ? (
        <InlineLoader text="Loading returns..." />
      ) : isError ? (
        <EmptyState
          tone="search"
          icon={<SearchX className="w-5 h-5" />}
          title="Could not load returns"
          description="There was a problem loading return records. Please check your filters and retry."
          action={{
            label: "Retry",
            onClick: () => void refetch(),
          }}
        />
      ) : returns.length === 0 ? (
        onlyDeleted ? (
          <EmptyState
            tone="trash"
            icon={<Trash2 className="w-5 h-5" />}
            title="Trash is empty"
            description="No deleted return or settlement records found. Soft-deleted entries appear here for Admin recovery."
          />
        ) : page > 1 && (meta?.total ?? 0) > 0 ? (
          <EmptyState
            tone="search"
            icon={<SearchX className="w-5 h-5" />}
            title="No returns on this page"
            description="Records have shifted. Return to page 1 to view matching return entries."
            action={{
              label: "Back to Page 1",
              onClick: () => setParams({ page: 1 }),
            }}
          />
        ) : search || status || returnType || fromDate || toDate ? (
          <EmptyState
            tone="search"
            icon={<SearchX className="w-5 h-5" />}
            title="No returns match your filters"
            description="No return or settlement records matched your current search or filter criteria."
            action={{
              label: "Clear All Filters",
              onClick: () =>
                setParams({
                  status: null,
                  returnType: null,
                  fromDate: null,
                  toDate: null,
                  search: null,
                  page: 1,
                }),
            }}
          />
        ) : (
          <EmptyState
            icon={<HandCoins className="w-5 h-5" />}
            title="No returns recorded yet"
            description="Partial payouts, member return requests, and account settlements will appear here."
            action={{
              label: isAdmin || user?.role === "CASHIER" ? "Record Return" : "Request Return",
              variant: "primary",
              icon: <Plus className="w-3.5 h-3.5" />,
              onClick: () => {
                setEditingReturn(null);
                setFormOpen(true);
              },
            }}
          />
        )
      ) : (
        <div className="bg-card border border-border rounded-md overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground border-b border-border">
                <tr>
                  <th className="px-4 py-3">Date & Type</th>
                  <th className="px-4 py-3">Member</th>
                  <th className="px-4 py-3">Payout & Recipient</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">Proof</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {returns.map((ret) => {
                  const retMemberId = ret.memberId?._id || ret.memberId?.id;
                  const isOwn = retMemberId === user?.id;

                  const reviewPermission = user
                    ? evaluateReturnReviewPermission({
                        actorRole: user.role,
                        actorId: user.id,
                        targetMemberId: retMemberId || "",
                        targetMemberRole: ret.memberId?.role,
                        returnType: ret.returnType,
                        hasActiveCashier,
                      })
                    : { allowed: false };
                  const canReview =
                    !onlyDeleted &&
                    ret.status === "PENDING" &&
                    reviewPermission.allowed;
                  const canEdit =
                    !onlyDeleted &&
                    ((ret.status === "PENDING" && (isAdmin || isOwn)) ||
                      (ret.status === "APPROVED" && isAdmin));
                  const canDelete =
                    !onlyDeleted &&
                    (isAdmin || (isOwn && ret.status === "PENDING"));
                  const receiptNo = resolveReturnReceiptNo(ret);

                  return (
                    <tr key={ret.id} className="hover:bg-muted/30">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="text-xs font-medium text-foreground">
                          {formatDate(ret.returnDate)}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {ret.returnType.replace(/_/g, " ")}
                        </p>
                      </td>

                      <td className="px-4 py-3">
                        {retMemberId ? (
                          <Link
                            href={`/dashboard/members/${retMemberId}`}
                            className="font-medium text-foreground hover:text-primary cursor-pointer"
                          >
                            {ret.memberId?.name}
                          </Link>
                        ) : (
                          <span className="font-medium text-foreground">
                            {ret.memberId?.name || "Member"}
                          </span>
                        )}
                        {ret.reason && (
                          <p
                            className="text-[11px] text-muted-foreground truncate max-w-44"
                            title={ret.reason}
                          >
                            {ret.reason}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <p className="text-xs font-medium text-foreground">
                          {ret.returnType === "DONATED_WAIVER"
                            ? "Donated to Group Fund"
                            : ret.paymentAccountId
                              ? `${ret.paymentAccountId.accountName} (${getPaymentMethodLabel(ret.paymentMethod)})`
                              : ret.status === "REJECTED"
                                ? "Request declined"
                                : "Awaiting payout account"}
                        </p>
                        <p
                          className="text-[11px] text-muted-foreground truncate max-w-48"
                          title={
                            ret.recipientAccount
                              ? `To: ${ret.recipientAccount}`
                              : ret.trxId
                                ? `TrxID: ${ret.trxId}`
                                : undefined
                          }
                        >
                          {ret.recipientAccount
                            ? `To: ${ret.recipientAccount}`
                            : ret.trxId
                              ? `TrxID: ${ret.trxId}`
                              : "—"}
                        </p>
                        {receiptNo && (
                          <p className="text-[10px] font-mono text-primary font-medium mt-0.5">
                            {receiptNo}
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-3 text-right font-semibold font-money text-gold-dark whitespace-nowrap">
                        <div>{formatTaka(ret.amount)}</div>
                        {(ret.payoutFee || 0) > 0 && (
                          <div className="text-[10px] font-normal text-muted-foreground">
                            Net{" "}
                            {formatTaka(
                              Math.max(0, ret.amount - (ret.payoutFee || 0)),
                            )}{" "}
                            · Fee {formatTaka(ret.payoutFee || 0)}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        {ret.proofImage ? (
                          <button
                            type="button"
                            onClick={() =>
                              setProofPreview({
                                title: `${ret.memberId?.name || "Member"} — Return Proof`,
                                imageUrl: ret.proofImage!,
                                amount: ret.amount,
                                payoutFee: ret.payoutFee,
                                method: ret.paymentMethod,
                                trxId: ret.trxId,
                                date: ret.returnDate,
                                note: ret.reason,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border text-xs font-medium text-primary hover:bg-muted cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View
                          </button>
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            —
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        <StatusPill status={ret.status} />
                        {ret.status === "REJECTED" && ret.rejectionReason && (
                          <p
                            className="text-[11px] text-error mt-0.5 max-w-36 truncate"
                            title={ret.rejectionReason}
                          >
                            {ret.rejectionReason}
                          </p>
                        )}
                        {user?.role === "CASHIER" &&
                          isOwn &&
                          ret.status === "PENDING" && (
                            <p className="text-[10px] text-gold-dark mt-0.5">
                              Awaiting Admin
                            </p>
                          )}
                        {isAdmin &&
                          ret.status === "PENDING" &&
                          hasActiveCashier &&
                          ret.returnType !== "DONATED_WAIVER" &&
                          ret.memberId?.role !== "CASHIER" && (
                            <p className="text-[10px] text-gold-dark mt-0.5">
                              Awaiting Cashier
                            </p>
                          )}
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {onlyDeleted && isAdmin && (
                            <button
                              type="button"
                              disabled={isRestoring}
                              onClick={() => handleRestore(ret.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-border text-xs font-medium text-primary hover:bg-muted cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Restore
                            </button>
                          )}

                          {!onlyDeleted && receiptNo && (
                            <button
                              type="button"
                              onClick={() =>
                                setActiveReceipt({
                                  kind:
                                    ret.returnType === "DONATED_WAIVER"
                                      ? "WAIVER"
                                      : "RETURN",
                                  receiptNo,
                                  verificationSig: ret.verificationSig,
                                  memberName: ret.memberId?.name || "Member",
                                  memberEmail: ret.memberId?.email,
                                  amount: ret.amount,
                                  payoutFee: ret.payoutFee,
                                  date: ret.returnDate,
                                  returnTypeLabel: ret.returnType.replace(
                                    /_/g,
                                    " ",
                                  ),
                                  paymentMethod: ret.paymentMethod,
                                  paymentAccountName:
                                    ret.paymentAccountId?.accountName,
                                  recipientAccount: ret.recipientAccount,
                                  trxId: ret.trxId,
                                  verifiedByName:
                                    ret.reviewedBy?.name ||
                                    ret.createdBy?.name,
                                  verifiedByRole:
                                    ret.reviewedBy?.role ||
                                    ret.createdBy?.role,
                                  verifiedAt: ret.reviewedAt,
                                  note: ret.reason,
                                  proofImage: ret.proofImage,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-border text-xs font-medium text-primary hover:bg-muted cursor-pointer"
                              title="View verified payout voucher"
                            >
                              <ReceiptText className="w-3.5 h-3.5" />
                              Receipt
                            </button>
                          )}

                          {canReview && (
                            <button
                              type="button"
                              onClick={() => setReviewingReturn(ret)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary text-primary-foreground text-xs font-medium hover:bg-brand-dark cursor-pointer"
                            >
                              <CheckSquare className="w-3.5 h-3.5" />
                              Review
                            </button>
                          )}

                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingReturn(ret);
                                setFormOpen(true);
                              }}
                              className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                              title="Edit return request"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => setDeletingReturn(ret)}
                              className="p-1.5 rounded-md text-muted-foreground hover:text-error hover:bg-error-5 cursor-pointer"
                              title="Delete return"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {meta && meta.totalPage > 1 && (
            <div className="px-4 border-t border-border">
              <Pagination
                currentPage={meta.page}
                totalPages={meta.totalPage}
                totalItems={meta.total}
                itemsPerPage={meta.limit}
              />
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      <ReturnFormModal
        isOpen={isFormModalOpen}
        onClose={handleCloseFormModal}
        editingReturn={isActionNew || settleMemberIdParam ? null : editingReturn}
        defaultMemberId={settleMemberIdParam}
      />

      <ReviewReturnModal
        returnEntry={reviewingReturn}
        onClose={() => setReviewingReturn(null)}
      />

      <ProofPreviewModal
        proof={proofPreview}
        onClose={() => setProofPreview(null)}
      />

      <ReceiptModal
        receipt={activeReceipt}
        onClose={() => setActiveReceipt(null)}
      />

      <ConfirmModal
        open={Boolean(deletingReturn)}
        title="Move Return to Trash?"
        description={
          deletingReturn
            ? `Are you sure you want to remove ${deletingReturn.memberId?.name}'s return of ${formatTaka(deletingReturn.amount)}? An Admin can restore it later.`
            : ""
        }
        confirmText="Move to Trash"
        tone="danger"
        loading={isDeleting}
        onConfirm={handleConfirmDelete}
        onClose={() => setDeletingReturn(null)}
      />

      <ExportStatementModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        mode="returns"
        initialFilters={{
          search,
          fromDate,
          toDate,
          status,
          returnType,
          onlyDeleted,
        }}
      />
    </div>
  );
}
