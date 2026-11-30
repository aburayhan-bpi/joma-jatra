"use client";

import CustomModal from "@/components/shared/CustomModal";
import EmptyState from "@/components/shared/EmptyState";
import InlineLoader from "@/components/shared/InlineLoader";
import StatusPill from "@/components/shared/StatusPill";
import { useGetReturnsQuery } from "@/redux/api/returns/returnsApi";
import { formatDate } from "@/utils/formatDate";
import { formatTaka } from "@/utils/formatMoney";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  HeartHandshake,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

interface DonatedReserveModalProps {
  isOpen: boolean;
  onClose: () => void;
  totalDonatedWaivers: number;
}

const MODAL_PAGE_SIZE = 10;

function DonatedReserveContent({
  onClose,
  totalDonatedWaivers,
}: Omit<DonatedReserveModalProps, "isOpen">) {
  const [page, setPage] = useState(1);

  const { data: donationsRes, isLoading } = useGetReturnsQuery({
    returnType: "DONATED_WAIVER",
    status: "APPROVED",
    page,
    limit: MODAL_PAGE_SIZE,
  });

  const donations = donationsRes?.data || [];
  const meta = donationsRes?.meta;
  const totalCount = meta?.total ?? donations.length;
  const totalPages = meta?.totalPage ?? (totalCount > 0 ? 1 : 0);
  const startItem = totalCount === 0 ? 0 : (page - 1) * MODAL_PAGE_SIZE + 1;
  const endItem = Math.min(page * MODAL_PAGE_SIZE, totalCount);

  return (
    <div className="space-y-4">
      {/* Top Reserve Balance Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3 rounded border border-border bg-muted/40">
          <p className="text-[11px] font-medium text-muted-foreground">
            Total Donated Inflow
          </p>
          <p className="text-base font-semibold font-money text-foreground mt-0.5">
            {formatTaka(totalDonatedWaivers)}
          </p>
        </div>
        <div className="p-3 rounded border border-border bg-muted/40">
          <p className="text-[11px] font-medium text-muted-foreground">
            Spent from Reserve
          </p>
          <p className="text-base font-semibold font-money text-muted-foreground mt-0.5">
            ৳ 0
          </p>
        </div>
        <div className="p-3 rounded border border-[#cce3d8] bg-[#e9f4ef]">
          <p className="text-[11px] font-medium text-[#046c4e]">
            Available Reserve Balance
          </p>
          <p className="text-base font-bold font-money text-[#046c4e] mt-0.5">
            {formatTaka(totalDonatedWaivers)}
          </p>
        </div>
      </div>

      {/* Audit Table */}
      {isLoading ? (
        <InlineLoader text="Loading donated reserve records..." />
      ) : donations.length === 0 ? (
        <EmptyState
          variant="subtle"
          icon={<HeartHandshake className="w-5 h-5" />}
          title="No donated or waived contributions yet"
          description="Approved balance waivers and Donate & Close entries will appear here with full audit details."
        />
      ) : (
        <div className="border border-border rounded-md overflow-hidden">
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/60 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground border-b border-border sticky top-0">
                <tr>
                  <th className="px-3.5 py-2.5">Date</th>
                  <th className="px-3.5 py-2.5">Member</th>
                  <th className="px-3.5 py-2.5">Reason / Note</th>
                  <th className="px-3.5 py-2.5">Approved By</th>
                  <th className="px-3.5 py-2.5 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {donations.map((item) => (
                  <tr key={item.id} className="hover:bg-muted/25">
                    <td className="px-3.5 py-2.5 text-muted-foreground whitespace-nowrap">
                      {formatDate(item.returnDate)}
                    </td>
                    <td className="px-3.5 py-2.5">
                      {item.memberId?.id || item.memberId?._id ? (
                        <Link
                          href={`/dashboard/members/${item.memberId.id || item.memberId._id}`}
                          onClick={onClose}
                          className="font-medium text-foreground hover:text-primary hover:underline cursor-pointer"
                          title={item.memberId.name}
                        >
                          {item.memberId.name}
                        </Link>
                      ) : (
                        <span className="font-medium text-foreground">
                          Member
                        </span>
                      )}
                      <div className="mt-0.5">
                        <StatusPill
                          status={item.status}
                          label={
                            item.memberId?.status &&
                            item.memberId.status !== "ACTIVE"
                              ? "Former Member"
                              : "Waiver"
                          }
                        />
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-muted-foreground max-w-52">
                      <p
                        className="truncate"
                        title={item.reason || "Balance donated to group fund"}
                      >
                        {item.reason || "Balance donated to group fund"}
                      </p>
                    </td>
                    <td className="px-3.5 py-2.5 text-muted-foreground whitespace-nowrap">
                      {item.reviewedBy?.name || item.createdBy?.name || "—"}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-semibold font-money text-[#046c4e] whitespace-nowrap">
                      +{formatTaka(item.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Footer Pagination & Link */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border text-xs">
        <div className="flex flex-wrap items-center gap-2.5 text-muted-foreground">
          <span>
            {totalCount > 0
              ? `Showing ${startItem}–${endItem} of ${totalCount} record(s)`
              : "0 donation records"}
          </span>
          {totalPages > 1 && (
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={page <= 1 || isLoading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                aria-label="Previous donations page"
                className="inline-flex items-center justify-center w-7 h-7 rounded border border-border bg-card text-foreground hover:bg-muted disabled:opacity-45 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-1.5 font-mono text-[11px] text-foreground">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages || isLoading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next donations page"
                className="inline-flex items-center justify-center w-7 h-7 rounded border border-border bg-card text-foreground hover:bg-muted disabled:opacity-45 cursor-pointer"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        <Link
          href="/dashboard/returns?returnType=DONATED_WAIVER"
          onClick={onClose}
          className="inline-flex items-center gap-1 font-medium text-primary hover:text-brand-dark cursor-pointer"
        >
          Open full Returns filter
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );
}

/**
 * Audit trail modal for the group's Donated / Waived Reserve.
 * Shows live reserve balance alongside paginated approved donation/waiver contributions.
 */
export default function DonatedReserveModal({
  isOpen,
  onClose,
  totalDonatedWaivers,
}: DonatedReserveModalProps) {
  return (
    <CustomModal
      isOpen={isOpen}
      onClose={onClose}
      title="Donated / Waived Reserve — Audit Trail"
      subtitle="Protected group reserve contributed voluntarily by members (untouched by charges)"
      className="max-w-2xl"
    >
      {isOpen && (
        <DonatedReserveContent
          onClose={onClose}
          totalDonatedWaivers={totalDonatedWaivers}
        />
      )}
    </CustomModal>
  );
}
