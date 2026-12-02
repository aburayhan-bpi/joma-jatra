import NotificationsPage from "@/components/dashboard/pages/notifications/NotificationsPage";
import InlineLoader from "@/components/shared/InlineLoader";
import { Suspense } from "react";

export default function NotificationsRoutePage() {
  return (
    <Suspense
      fallback={
        <div className="py-12 flex justify-center">
          <InlineLoader />
        </div>
      }
    >
      <NotificationsPage />
    </Suspense>
  );
}
