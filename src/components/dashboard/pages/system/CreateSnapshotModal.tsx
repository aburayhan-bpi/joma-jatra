"use client";

import CancelSubmitButton from "@/components/shared/CancelSubmitButton";
import CustomModal from "@/components/shared/CustomModal";
import { Checkbox } from "@/components/ui/checkbox";
import { useCreateSystemBackupMutation } from "@/redux/api/system/systemApi";
import { getApiErrorMessage } from "@/utils/formatMoney";
import { DatabaseBackup } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

interface CreateSnapshotModalProps {
  isOpen: boolean;
  onClose: () => void;
  smtpConfigured: boolean;
}

function CreateSnapshotForm({
  onClose,
  smtpConfigured,
}: {
  onClose: () => void;
  smtpConfigured: boolean;
}) {
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [sendEmailCopy, setSendEmailCopy] = useState(false);

  const [createBackup, { isLoading }] = useCreateSystemBackupMutation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await createBackup({
        title: title.trim() || undefined,
        note: note.trim() || undefined,
        sendEmailCopy: smtpConfigured ? sendEmailCopy : false,
      }).unwrap();
      toast.success(
        res.data?.title
          ? `Saved "${res.data.title}"`
          : "Backup snapshot created safely",
      );
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to create backup snapshot"));
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex items-start gap-2.5 p-3 rounded border border-border bg-muted/40 text-xs text-muted-foreground">
        <DatabaseBackup className="w-4 h-4 text-primary shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Captures all 9 ledger collections in lossless{" "}
          <strong className="text-foreground">BSON Extended JSON</strong> with a{" "}
          <strong className="text-foreground">SHA-256</strong> integrity
          checksum and gzip compression.
        </p>
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs font-medium text-text-description">
          Snapshot Title (Optional)
        </label>
        <input
          type="text"
          maxLength={140}
          placeholder="e.g. Pre-Launch December Baseline"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
        />
      </div>

      <div className="space-y-1.5">
        <label className="block text-xs font-medium text-text-description">
          Note / Reason (Optional)
        </label>
        <input
          type="text"
          maxLength={300}
          placeholder="e.g. Verified 6 deposits before clean reset"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
        />
      </div>

      {smtpConfigured && (
        <label
          htmlFor="snap-send-email"
          className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none"
        >
          <Checkbox
            id="snap-send-email"
            checked={sendEmailCopy}
            onCheckedChange={(checked) => setSendEmailCopy(checked === true)}
          />
          <span>
            Also send a compressed off-site copy (.json.gz) to Admin &amp; extra backup emails
          </span>
        </label>
      )}

      <CancelSubmitButton
        handleCancel={onClose}
        loading={isLoading}
        submitText="Create Snapshot"
      />
    </form>
  );
}

/**
 * Admin modal to capture a compressed BSON EJSON database snapshot.
 */
export default function CreateSnapshotModal({
  isOpen,
  onClose,
  smtpConfigured,
}: CreateSnapshotModalProps) {
  return (
    <CustomModal
      isOpen={isOpen}
      onClose={onClose}
      title="Create Backup Snapshot"
      subtitle="Save a verifiable recovery point inside JomaJatra"
      className="max-w-md"
    >
      {isOpen && (
        <CreateSnapshotForm onClose={onClose} smtpConfigured={smtpConfigured} />
      )}
    </CustomModal>
  );
}
