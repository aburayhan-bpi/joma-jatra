"use client";

import CancelSubmitButton from "@/components/shared/CancelSubmitButton";
import CustomModal from "@/components/shared/CustomModal";
import { useUpdateGroupMissionMutation } from "@/redux/api/dashboard/dashboardApi";
import { IGroupMission } from "@/types/global";
import {
  formatTaka,
  getApiErrorMessage,
  toDateInputValue,
} from "@/utils/formatMoney";
import { Mountain } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

interface GroupMissionModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentMission?: IGroupMission | null;
}

const MISSION_TARGET_PRESETS = [25000, 50000, 100000, 200000];

function GroupMissionForm({
  onClose,
  currentMission,
}: Omit<GroupMissionModalProps, "isOpen">) {
  const [updateMission, { isLoading }] = useUpdateGroupMissionMutation();

  const [title, setTitle] = useState(currentMission?.title || "");
  const [targetAmount, setTargetAmount] = useState(
    currentMission?.targetAmount ? String(currentMission.targetAmount) : "",
  );
  const [deadline, setDeadline] = useState(
    currentMission?.deadline ? toDateInputValue(currentMission.deadline) : "",
  );

  const saveMission = async (payload: {
    title: string;
    targetAmount: number;
    deadline: string | null;
  }) => {
    try {
      await updateMission(payload).unwrap();
      toast.success(
        payload.targetAmount > 0 && payload.title
          ? `Group Mission "${payload.title}" updated`
          : "Shared Group Mission cleared",
      );
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to update group mission"));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericTarget =
      targetAmount.trim() === "" ? 0 : Number(targetAmount);

    if (Number.isNaN(numericTarget) || numericTarget < 0) {
      toast.error("Please enter a valid target amount");
      return;
    }
    if (numericTarget > 0 && !title.trim()) {
      toast.error("Please enter a mission title (e.g. Sajek Tour Fund)");
      return;
    }

    await saveMission({
      title: title.trim(),
      targetAmount: numericTarget,
      deadline: deadline.trim() || null,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex items-start gap-2.5 p-3 rounded border border-[#cce3d8] bg-[#e9f4ef]/60 text-xs text-[#072a1f]">
        <Mountain className="w-4 h-4 text-[#046c4e] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          সব বন্ধুর জন্য একটি যৌথ লক্ষ্য (যেমন ট্যুর ফান্ড বা গ্রুপ প্রজেক্ট)
          তৈরি করে, যা ড্যাশবোর্ডে সবাই দেখতে পাবে। এটি কারো ব্যক্তিগত
          ব্যালেন্স বা মূল হিসাব-নিকাশে কোনো পরিবর্তন করে না।
        </p>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs font-medium text-text-description">
          Mission Title
        </label>
        <input
          type="text"
          maxLength={80}
          placeholder="e.g. Sajek Tour Fund 2027"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15 focus:border-primary"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-text-description">
            Group Target (BDT)
          </label>
          <input
            type="number"
            min={0}
            step="any"
            placeholder="e.g. 50000"
            value={targetAmount}
            onChange={(e) => setTargetAmount(e.target.value)}
            className="w-full h-9 px-3 rounded border border-input bg-card text-sm font-money text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15 focus:border-primary"
          />
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-text-description">
            Target Date (Optional)
          </label>
          <input
            type="date"
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15 focus:border-primary"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {MISSION_TARGET_PRESETS.map((amt) => {
          const active = Number(targetAmount) === amt;
          return (
            <button
              key={amt}
              type="button"
              onClick={() => setTargetAmount(String(amt))}
              className={`px-2.5 py-1 rounded border text-xs font-money font-medium transition-colors cursor-pointer ${
                active
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {formatTaka(amt)}
            </button>
          );
        })}
        {currentMission && (
          <button
            type="button"
            disabled={isLoading}
            onClick={() =>
              saveMission({ title: "", targetAmount: 0, deadline: null })
            }
            className="ml-auto px-2.5 py-1 rounded border border-border text-xs text-muted-foreground hover:text-error hover:border-error/40 cursor-pointer"
          >
            Clear Mission
          </button>
        )}
      </div>

      <CancelSubmitButton
        handleCancel={onClose}
        loading={isLoading}
        submitText="Save Mission"
      />
    </form>
  );
}

/**
 * Admin/Cashier modal to configure or clear the shared Group Mission milestone.
 */
export default function GroupMissionModal({
  isOpen,
  onClose,
  currentMission,
}: GroupMissionModalProps) {
  return (
    <CustomModal
      isOpen={isOpen}
      onClose={onClose}
      title="Shared Group Mission"
      subtitle="সব বন্ধু মিলে একসাথে জমানোর একটি অনুপ্রেরণাদায়ক যৌথ লক্ষ্য সেট করুন"
      className="max-w-md"
    >
      {isOpen && (
        <GroupMissionForm
          key={currentMission?.title || "new-mission"}
          onClose={onClose}
          currentMission={currentMission}
        />
      )}
    </CustomModal>
  );
}
