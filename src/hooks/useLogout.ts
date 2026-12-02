import { unsubscribeBrowserPush } from "@/components/dashboard/pages/notifications/pushClient";
import { useLogoutMutation } from "@/redux/api/auth/authApi";
import baseApi from "@/redux/api/baseApi";
import { useUnsubscribePushMutation } from "@/redux/api/notifications/notificationsApi";
import { logout } from "@/redux/features/user/authSlice";
import { useAppDispatch } from "@/redux/hook";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

export function useLogout() {
  const router = useRouter();
  const dispatch = useAppDispatch();
  const [logoutApi, { isLoading }] = useLogoutMutation();
  const [unsubscribePush] = useUnsubscribePushMutation();

  const handleLogout = async () => {
    try {
      // Unlink this browser's Web Push subscription so switching accounts never leaks alerts
      const endpoint = await unsubscribeBrowserPush().catch(() => null);
      if (endpoint) {
        await unsubscribePush({ endpoint }).unwrap().catch(() => undefined);
      }
    } catch {
      // Non-fatal: continue logout even if browser push API is unavailable
    }

    try {
      await logoutApi().unwrap();
      toast.success("Logout successful!");
    } catch {
      // Clear local session even if server logout call fails
    } finally {
      dispatch(logout());
      dispatch(baseApi.util.resetApiState());
      router.replace("/login");
      router.refresh();
    }
  };

  return { handleLogout, isLoading };
}
