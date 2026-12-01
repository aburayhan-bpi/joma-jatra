"use client";

import CancelSubmitButton from "@/components/shared/CancelSubmitButton";
import CopyButton from "@/components/shared/CopyButton";
import CustomModal from "@/components/shared/CustomModal";
import SecretInput from "@/components/shared/SecretInput";
import { Checkbox } from "@/components/ui/checkbox";
import { useResetMemberPasswordMutation } from "@/redux/api/members/membersApi";
import { selectCurrentUser, setTokens } from "@/redux/features/user/authSlice";
import { useAppDispatch, useAppSelector } from "@/redux/hooks";
import { IMember } from "@/types/global";
import { getApiErrorMessage } from "@/utils/formatMoney";
import { Eye, EyeOff, RefreshCw, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

interface ResetMemberPasswordModalProps {
  member: IMember | null;
  onClose: () => void;
}

/**
 * Generates a readable 10-character temporary password without ambiguous characters.
 */
function generateTempPassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#";
  const bytes = new Uint8Array(10);
  if (typeof window !== "undefined" && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

function ResetMemberPasswordForm({
  member,
  onClose,
}: {
  member: IMember;
  onClose: () => void;
}) {
  const currentUser = useAppSelector(selectCurrentUser);
  const dispatch = useAppDispatch();
  const isSelf = currentUser?.id === member.id;

  const [newPassword, setNewPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(!isSelf);
  const [notifyByEmail, setNotifyByEmail] = useState(!isSelf);

  const [resetMemberPassword, { isLoading }] = useResetMemberPasswordMutation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }

    try {
      const res = await resetMemberPassword({
        id: member.id,
        newPassword,
        mustChangePassword: isSelf ? false : mustChangePassword,
        notifyByEmail: isSelf ? false : notifyByEmail,
      }).unwrap();

      if (res.data?.selfUpdated && res.data.accessToken) {
        dispatch(
          setTokens({
            accessToken: res.data.accessToken,
            refreshToken: res.data.refreshToken,
          }),
        );
      }

      toast.success(
        isSelf
          ? "Your Admin password has been updated"
          : res.data?.emailSent
            ? `Password updated & emailed to ${member.name}`
            : `Password updated for ${member.name}`,
      );
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to update password"));
    }
  };

  return (
    <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
      <div className="flex items-start gap-2.5 p-3 rounded border border-amber-200 bg-amber-50/70 text-xs text-amber-950">
        <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          {isSelf
            ? "Updating your Admin password will immediately sign out all other active devices while keeping this session signed in."
            : `All active login sessions for ${member.name} will be revoked immediately so the new password takes effect right away.`}
        </p>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label className="block text-xs font-medium text-text-description">
            New Password (min 6 characters)
          </label>
          <button
            type="button"
            onClick={() => {
              setNewPassword(generateTempPassword());
              setShowPassword(true);
            }}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:text-brand-dark cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Generate Strong Password
          </button>
        </div>

        <div className="relative flex items-center gap-1.5">
          <div className="relative flex-1">
            <SecretInput
              type={showPassword ? "text" : "password"}
              name="member-reset-password"
              required
              minLength={6}
              maxLength={100}
              placeholder="Enter new or temporary password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full h-9 pl-3 pr-9 rounded border border-input bg-card text-sm font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              {showPassword ? (
                <EyeOff className="w-4 h-4" />
              ) : (
                <Eye className="w-4 h-4" />
              )}
            </button>
          </div>
          {newPassword && (
            <CopyButton
              value={newPassword}
              label="Password"
              size="sm"
            />
          )}
        </div>
      </div>

      {!isSelf && (
        <div className="space-y-2.5 pt-1">
          <label
            htmlFor="reset-must-change"
            className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none"
          >
            <Checkbox
              id="reset-must-change"
              checked={mustChangePassword}
              onCheckedChange={(checked) =>
                setMustChangePassword(checked === true)
              }
            />
            <span>
              Require {member.name} to set a new personal password on next login
            </span>
          </label>

          <label
            htmlFor="reset-notify-email"
            className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none"
          >
            <Checkbox
              id="reset-notify-email"
              checked={notifyByEmail}
              onCheckedChange={(checked) => setNotifyByEmail(checked === true)}
            />
            <span>
              Email the new password details to{" "}
              <strong className="font-medium">{member.email}</strong>
            </span>
          </label>
        </div>
      )}

      <CancelSubmitButton
        handleCancel={onClose}
        loading={isLoading}
        submitText="Update Password"
      />
    </form>
  );
}

/**
 * Admin-only modal for safely resetting any user's login password
 * with session revocation and optional email delivery.
 */
export default function ResetMemberPasswordModal({
  member,
  onClose,
}: ResetMemberPasswordModalProps) {
  return (
    <CustomModal
      isOpen={Boolean(member)}
      onClose={onClose}
      title="Reset User Password"
      subtitle={member ? `${member.name} (${member.role})` : undefined}
      className="max-w-md"
    >
      {member && (
        <ResetMemberPasswordForm
          key={member.id}
          member={member}
          onClose={onClose}
        />
      )}
    </CustomModal>
  );
}
