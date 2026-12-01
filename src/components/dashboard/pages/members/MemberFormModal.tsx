"use client";

import AppSelect from "@/components/shared/AppSelect";
import CancelSubmitButton from "@/components/shared/CancelSubmitButton";
import CustomModal from "@/components/shared/CustomModal";
import SecretInput from "@/components/shared/SecretInput";
import {
  useCreateMemberMutation,
  useUpdateMemberMutation,
} from "@/redux/api/members/membersApi";
import {
  selectCurrentUser,
  setTokens,
  setUser,
} from "@/redux/features/user/authSlice";
import { useAppDispatch, useAppSelector } from "@/redux/hooks";
import { UserRole } from "@/types/backend";
import { IMember } from "@/types/global";
import { getApiErrorMessage, toDateInputValue } from "@/utils/formatMoney";
import { Info } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

interface MemberFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingMember?: IMember | null;
}

function MemberForm({
  onClose,
  editingMember,
}: Omit<MemberFormModalProps, "isOpen">) {
  const isEditing = Boolean(editingMember);
  const currentUser = useAppSelector(selectCurrentUser);
  const dispatch = useAppDispatch();

  const [createMember, { isLoading: isCreating }] = useCreateMemberMutation();
  const [updateMember, { isLoading: isUpdating }] = useUpdateMemberMutation();

  const [name, setName] = useState(editingMember?.name || "");
  const [email, setEmail] = useState(editingMember?.email || "");
  const [phone, setPhone] = useState(editingMember?.phone || "");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>(editingMember?.role || "MEMBER");
  const [joinedAt, setJoinedAt] = useState(
    toDateInputValue(editingMember?.joinedAt),
  );

  const normalizedEmail = email.trim().toLowerCase();
  const emailChanged = Boolean(
    isEditing &&
      editingMember &&
      normalizedEmail &&
      normalizedEmail !== editingMember.email.toLowerCase(),
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      toast.error("Member name is required");
      return;
    }

    if (!normalizedEmail) {
      toast.error("Email is required");
      return;
    }

    try {
      if (isEditing && editingMember) {
        const res = await updateMember({
          id: editingMember.id,
          name: name.trim(),
          email: emailChanged ? normalizedEmail : undefined,
          // Send empty string explicitly so clearing phone persists
          phone: phone.trim(),
          joinedAt,
        }).unwrap();

        if (res.data?.selfUpdated && res.data.accessToken) {
          dispatch(
            setTokens({
              accessToken: res.data.accessToken,
              refreshToken: res.data.refreshToken,
            }),
          );
          if (currentUser) {
            dispatch(
              setUser({
                ...currentUser,
                name: res.data.name,
                email: res.data.email,
                phone: res.data.phone,
              }),
            );
          }
        }

        toast.success(
          emailChanged
            ? "Member profile & sign-in email updated"
            : "Member details updated",
        );
      } else {
        if (password.length < 6) {
          toast.error("Initial password must be at least 6 characters");
          return;
        }
        await createMember({
          name: name.trim(),
          email: normalizedEmail,
          phone: phone.trim() || undefined,
          password,
          role,
          joinedAt,
          mustChangePassword: true,
        }).unwrap();
        toast.success("Member added to the group");
      }
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to save member"));
    }
  };

  return (
    <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
      <div className="space-y-1.5">
        <label className="block text-xs font-medium text-text-description">
          Full Name
        </label>
        <input
          type="text"
          required
          placeholder="e.g. Tanvir Ahmed"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
        />
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs font-medium text-text-description">
          Email Address
        </label>
        <input
          type="email"
          name="member-email-address"
          autoComplete="off"
          required
          placeholder="member@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
        />
        {emailChanged && (
          <p className="flex items-start gap-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5 leading-relaxed">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-700" />
            <span>
              Changing email revokes active login sessions and emails a security
              notice to both the old and new addresses.
            </span>
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-text-description">
            Phone (Optional)
          </label>
          <input
            type="text"
            placeholder="017XXXXXXXX"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-text-description">
            Join Date
          </label>
          <input
            type="date"
            required
            value={joinedAt}
            onChange={(e) => setJoinedAt(e.target.value)}
            className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
          />
        </div>
      </div>

      {!isEditing && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-text-description">
              Temporary Password
            </label>
            <SecretInput
              name="new-member-password"
              required
              minLength={6}
              placeholder="Min 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-text-description">
              Role
            </label>
            <AppSelect
              value={role}
              onChange={(val) => setRole(val as UserRole)}
              options={[
                { value: "MEMBER", label: "Member" },
                { value: "CASHIER", label: "Cashier" },
              ]}
            />
          </div>
        </div>
      )}

      <CancelSubmitButton
        handleCancel={onClose}
        loading={isCreating || isUpdating}
        submitText={isEditing ? "Save Changes" : "Create Member"}
      />
    </form>
  );
}

/**
 * Admin modal to add a new group member or edit an existing member's details.
 */
export default function MemberFormModal({
  isOpen,
  onClose,
  editingMember,
}: MemberFormModalProps) {
  const isEditing = Boolean(editingMember);

  return (
    <CustomModal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit Member Details" : "Add New Member"}
      subtitle={
        isEditing
          ? "Update contact info or join date"
          : "Only Admins can create member accounts"
      }
      className="max-w-md"
    >
      {isOpen && (
        <MemberForm
          key={editingMember?.id || "new-member"}
          onClose={onClose}
          editingMember={editingMember}
        />
      )}
    </CustomModal>
  );
}
