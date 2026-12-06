import VerifyProofClient from "@/components/verify/VerifyProofClient";
import InlineLoader from "@/components/shared/InlineLoader";
import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "Verify Receipt or Statement | JomaJatra",
  description:
    "Public tamper-proof verification portal for JomaJatra approved deposit receipts, payout vouchers, and certified PDF ledger statements.",
  robots: {
    index: false,
    follow: false,
  },
  referrer: "no-referrer",
};

export default function VerifyPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-background p-6">
          <InlineLoader text="Loading verification portal..." />
        </div>
      }
    >
      <VerifyProofClient />
    </Suspense>
  );
}
