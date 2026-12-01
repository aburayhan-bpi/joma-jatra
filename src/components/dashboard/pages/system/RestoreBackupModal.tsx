"use client";

import CustomButton from "@/components/shared/CustomButton";
import CustomModal from "@/components/shared/CustomModal";
import SecretInput from "@/components/shared/SecretInput";
import { Checkbox } from "@/components/ui/checkbox";
import {
  useExecuteSystemRestoreMutation,
  usePreviewSystemRestoreMutation,
} from "@/redux/api/system/systemApi";
import { setTokens } from "@/redux/features/user/authSlice";
import { useAppDispatch } from "@/redux/hooks";
import {
  IPreviewRestoreResult,
  ISystemBackupCounts,
  ISystemBackupRecord,
} from "@/types/global";
import { formatDateTime } from "@/utils/formatDate";
import { getApiErrorMessage } from "@/utils/formatMoney";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Lock,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

interface RestoreBackupModalProps {
  isOpen: boolean;
  snapshot?: ISystemBackupRecord | null;
  onClose: () => void;
}

const COUNT_ROWS: { key: keyof ISystemBackupCounts; label: string }[] = [
  { key: "users", label: "Members / Users" },
  { key: "paymentAccounts", label: "Payment Accounts" },
  { key: "deposits", label: "Deposits" },
  { key: "depositReturns", label: "Returns & Waivers" },
  { key: "accountTransfers", label: "Transfers" },
  { key: "accountCharges", label: "Account Charges" },
  { key: "chargeAllocations", label: "Charge Allocations" },
  { key: "monthlyTargets", label: "Monthly Targets" },
  { key: "activityLogs", label: "Activity Logs" },
];

async function readUploadedBackupFile(file: File): Promise<string> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".gz")) {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }
  return file.text();
}

function RestoreBackupWizard({
  snapshot,
  onClose,
}: {
  snapshot?: ISystemBackupRecord | null;
  onClose: () => void;
}) {
  const dispatch = useAppDispatch();

  const [fileName, setFileName] = useState("");
  const [rawContent, setRawContent] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [preview, setPreview] = useState<IPreviewRestoreResult | null>(null);

  const [adminPassword, setAdminPassword] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [createPreRestoreBackup, setCreatePreRestoreBackup] = useState(true);

  const [previewRestore, { isLoading: isPreviewing }] =
    usePreviewSystemRestoreMutation();
  const [executeRestore, { isLoading: isRestoring }] =
    useExecuteSystemRestoreMutation();

  const source = snapshot ? "snapshot" : "file";

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await readUploadedBackupFile(file);
      setFileName(file.name);
      setRawContent(content);
      setPreview(null);
    } catch {
      toast.error("Could not read selected backup file");
    }
  };

  const handleRunPreview = async () => {
    if (source === "file" && !rawContent.trim()) {
      toast.error("Please select a backup file (.json or .json.gz) first");
      return;
    }

    try {
      const res = await previewRestore({
        source,
        rawContent: source === "file" ? rawContent : undefined,
        backupId: snapshot?.id,
        passphrase: passphrase.trim() || undefined,
      }).unwrap();
      if (res.data) {
        setPreview(res.data);
        toast.success("Checksum & schema verified — review diff below");
      }
    } catch (err) {
      setPreview(null);
      toast.error(getApiErrorMessage(err, "Failed to verify backup file"));
    }
  };

  const handleExecuteRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!preview?.canRestore) return;
    if (confirmText.trim() !== "RESTORE") {
      toast.error('Please type "RESTORE" exactly to confirm');
      return;
    }
    if (!adminPassword) {
      toast.error("Admin password is required");
      return;
    }

    try {
      const res = await executeRestore({
        source,
        rawContent: source === "file" ? rawContent : undefined,
        backupId: snapshot?.id,
        passphrase: passphrase.trim() || undefined,
        adminPassword,
        confirmText: confirmText.trim(),
        createPreRestoreBackup,
      }).unwrap();

      if (res.data?.accessToken) {
        dispatch(
          setTokens({
            accessToken: res.data.accessToken,
            refreshToken: res.data.refreshToken,
          }),
        );
      }

      toast.success(
        `Database restored atomically (${res.data?.restoredCounts.deposits || 0} deposits, ${res.data?.restoredCounts.users || 0} users)`,
      );
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Database restore failed"));
    }
  };

  return (
    <div className="space-y-4">
      {/* Source & Dry-Run Inspection Step */}
      <div className="space-y-3 p-3.5 rounded-md border border-border bg-muted/30">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-foreground">
            Step 1 — Select Source &amp; Verify Checksum (Dry-Run)
          </span>
          {preview && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#046c4e]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              SHA-256 Verified
            </span>
          )}
        </div>

        {snapshot ? (
          <div className="text-xs bg-card border border-border rounded px-3 py-2 space-y-0.5">
            <p className="font-semibold text-foreground">{snapshot.title}</p>
            <p className="text-muted-foreground">
              Captured {formatDateTime(snapshot.createdAt)} •{" "}
              {snapshot.counts.deposits} deposits, {snapshot.counts.users} members
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <label className="flex items-center justify-center gap-2 px-3 py-3 rounded border border-dashed border-[#8faea0] bg-card hover:bg-muted/40 text-xs font-medium text-foreground cursor-pointer transition-colors">
              <FileUp className="w-4 h-4 text-primary" />
              <span>
                {fileName
                  ? `Selected: ${fileName}`
                  : "Choose .ejson.json, .jjbackup.json, or .json.gz file"}
              </span>
              <input
                type="file"
                accept=".json,.gz,application/json,application/gzip"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>

            <div className="space-y-1">
              <label className="flex items-center gap-1 text-[11px] font-medium text-text-description">
                <Lock className="w-3 h-3 text-muted-foreground" />
                Backup Passphrase (only if file is encrypted)
              </label>
              <SecretInput
                name="backup-passphrase"
                placeholder="Leave blank if unencrypted"
                value={passphrase}
                onChange={(e) => {
                  setPassphrase(e.target.value);
                  setPreview(null);
                }}
                className="w-full h-9 px-3 rounded border border-input bg-card text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
              />
            </div>
          </div>
        )}

        <CustomButton
          type="button"
          variant="outline"
          btnText={preview ? "Re-verify Dry-Run Diff" : "Verify & Preview Diff"}
          loading={isPreviewing}
          disabled={source === "file" && !rawContent}
          onClick={handleRunPreview}
          className="w-full h-9 text-xs border-[#b4cabe] hover:bg-muted cursor-pointer shadow-none"
        />
      </div>

      {/* Step 2 — Preflight Diff Report & Confirmation */}
      {preview && (
        <form
          onSubmit={handleExecuteRestore}
          autoComplete="off"
          className="space-y-4"
        >
          <div className="border border-border rounded-md overflow-hidden">
            <div className="bg-muted/60 px-3.5 py-2 border-b border-border flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-foreground">
                Dry-Run Comparison (Backup vs Live Database)
              </span>
              <span className="font-mono text-muted-foreground">
                SHA-256: {preview.checksumSha256.slice(0, 12)}…
              </span>
            </div>
            <div className="overflow-x-auto max-h-52 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/30 text-left text-[11px] uppercase tracking-wide text-muted-foreground border-b border-border">
                  <tr>
                    <th className="px-3.5 py-2">Collection</th>
                    <th className="px-3.5 py-2 text-right">Current Live</th>
                    <th className="px-3.5 py-2 text-right">In Backup</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {COUNT_ROWS.map((row) => (
                    <tr key={row.key}>
                      <td className="px-3.5 py-1.5 text-foreground font-medium">
                        {row.label}
                      </td>
                      <td className="px-3.5 py-1.5 text-right font-money text-muted-foreground">
                        {preview.currentCounts[row.key]}
                      </td>
                      <td className="px-3.5 py-1.5 text-right font-money font-semibold text-primary">
                        {preview.backupCounts[row.key]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {preview.blockingErrors.length > 0 && (
            <div className="p-3 rounded border border-error/30 bg-error-5 text-xs text-error space-y-1">
              <p className="font-semibold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Restore Blocked
              </p>
              {preview.blockingErrors.map((errMsg, idx) => (
                <p key={idx}>{errMsg}</p>
              ))}
            </div>
          )}

          {preview.warnings.length > 0 && (
            <div className="p-3 rounded border border-amber-200 bg-amber-50 text-xs text-amber-900 space-y-1">
              <p className="font-semibold">Warnings</p>
              {preview.warnings.map((w, idx) => (
                <p key={idx}>{w}</p>
              ))}
            </div>
          )}

          {preview.canRestore && (
            <div className="space-y-3 pt-1 border-t border-border">
              <div className="flex items-start gap-2 p-2.5 rounded bg-[#e9f4ef]/70 border border-[#cce3d8] text-xs text-[#072a1f]">
                <ShieldCheck className="w-4 h-4 text-[#046c4e] shrink-0 mt-0.5" />
                <p>
                  Runs inside an atomic <strong>MongoDB Transaction</strong>{" "}
                  (auto-rolls back on any error; saved backup history stays
                  intact).
                </p>
              </div>

              <label
                htmlFor="pre-restore-snap"
                className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none"
              >
                <Checkbox
                  id="pre-restore-snap"
                  checked={createPreRestoreBackup}
                  onCheckedChange={(checked) =>
                    setCreatePreRestoreBackup(checked === true)
                  }
                />
                <span>
                  Create an automatic Pre-Restore safety snapshot first
                  (Recommended)
                </span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-text-description">
                    Admin Login Password
                  </label>
                  <SecretInput
                    name="restore-admin-password"
                    required
                    placeholder="Current Admin password"
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-text-description">
                    Type{" "}
                    <span className="font-mono font-bold text-error">
                      RESTORE
                    </span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="RESTORE"
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    className="w-full h-9 px-3 rounded border border-input bg-card text-sm font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-error/20 focus:border-error"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 justify-end pt-2">
                <CustomButton
                  type="button"
                  variant="outline"
                  btnText="Cancel"
                  disabled={isRestoring}
                  onClick={onClose}
                  className="w-full sm:w-auto px-5 border-border bg-card text-foreground hover:bg-muted cursor-pointer shadow-none"
                />
                <CustomButton
                  type="submit"
                  btnText="Confirm Atomic Restore"
                  icon={<RotateCcw className="w-3.5 h-3.5" />}
                  loading={isRestoring}
                  disabled={
                    confirmText.trim() !== "RESTORE" ||
                    !adminPassword ||
                    isRestoring
                  }
                  className="w-full sm:w-auto px-5 bg-error text-white hover:bg-error-80 cursor-pointer disabled:opacity-50"
                />
              </div>
            </div>
          )}
        </form>
      )}
    </div>
  );
}

/**
 * 2-Step Admin Import & Atomic Database Restore Wizard.
 */
export default function RestoreBackupModal({
  isOpen,
  snapshot,
  onClose,
}: RestoreBackupModalProps) {
  return (
    <CustomModal
      isOpen={isOpen}
      onClose={onClose}
      title="Import & Restore Database"
      subtitle="Verify checksum & record counts in Dry-Run before committing atomic restore"
      className="max-w-lg"
    >
      {isOpen && (
        <RestoreBackupWizard
          key={snapshot?.id || "file-restore"}
          snapshot={snapshot}
          onClose={onClose}
        />
      )}
    </CustomModal>
  );
}
