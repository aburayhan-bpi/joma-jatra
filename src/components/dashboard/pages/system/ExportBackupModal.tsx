"use client";

import CancelSubmitButton from "@/components/shared/CancelSubmitButton";
import CustomModal from "@/components/shared/CustomModal";
import SecretInput from "@/components/shared/SecretInput";
import { Checkbox } from "@/components/ui/checkbox";
import { useExportSystemBackupMutation } from "@/redux/api/system/systemApi";
import { ISystemBackupRecord } from "@/types/global";
import { getApiErrorMessage } from "@/utils/formatMoney";
import { Lock, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

interface ExportBackupModalProps {
  isOpen: boolean;
  snapshot?: ISystemBackupRecord | null;
  onClose: () => void;
}

function triggerBrowserDownload(params: {
  filename: string;
  mimeType: string;
  encoding: "utf8" | "base64";
  content: string;
}) {
  let blob: Blob;
  if (params.encoding === "base64") {
    const binary = atob(params.content);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    blob = new Blob([bytes], { type: params.mimeType });
  } else {
    blob = new Blob([params.content], { type: params.mimeType });
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = params.filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function ExportBackupForm({
  snapshot,
  onClose,
}: {
  snapshot?: ISystemBackupRecord | null;
  onClose: () => void;
}) {
  const [includeCredentials, setIncludeCredentials] = useState(true);
  const [adminPassword, setAdminPassword] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [compressed, setCompressed] = useState(false);

  const [exportBackup, { isLoading }] = useExportSystemBackupMutation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (includeCredentials && !adminPassword) {
      toast.error(
        "Enter your Admin login password to export a full recovery snapshot",
      );
      return;
    }
    if (passphrase && passphrase.length < 6) {
      toast.error("Encryption passphrase must be at least 6 characters");
      return;
    }

    try {
      const res = await exportBackup({
        mode: snapshot ? "saved" : "live",
        backupId: snapshot?.id,
        includeCredentials,
        adminPassword: includeCredentials ? adminPassword : undefined,
        passphrase: passphrase.trim() || undefined,
        compressed,
      }).unwrap();

      if (res.data) {
        triggerBrowserDownload(res.data);
        toast.success(`Downloaded ${res.data.filename}`);
        onClose();
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to export backup file"));
    }
  };

  return (
    <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
      <div className="flex items-start gap-2.5 p-3 rounded border border-[#cce3d8] bg-[#e9f4ef]/70 text-xs text-[#072a1f]">
        <ShieldCheck className="w-4 h-4 text-[#046c4e] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Exports canonical <strong>BSON Extended JSON ($oid / $date)</strong>{" "}
          compatible with JomaJatra Atomic Restore and MongoDB Compass.
        </p>
      </div>

      <div className="space-y-2.5">
        <label
          htmlFor="exp-include-creds"
          className="flex items-start gap-2 text-xs text-foreground cursor-pointer select-none"
        >
          <Checkbox
            id="exp-include-creds"
            checked={includeCredentials}
            onCheckedChange={(checked) =>
              setIncludeCredentials(checked === true)
            }
            className="mt-0.5"
          />
          <div>
            <span className="font-medium">
              Full Recovery Mode (Include password hashes &amp; private goals)
            </span>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Required if you plan to restore this file back into MongoDB so all
              members keep their logins. Uncheck for sanitized audit-only JSON.
            </p>
          </div>
        </label>

        <label
          htmlFor="exp-compressed"
          className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none"
        >
          <Checkbox
            id="exp-compressed"
            checked={compressed}
            onCheckedChange={(checked) => setCompressed(checked === true)}
          />
          <span>Download as compressed gzip archive (.json.gz)</span>
        </label>
      </div>

      {includeCredentials && (
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-text-description">
            Verify Your Admin Password (Required for Full Recovery Export)
          </label>
          <SecretInput
            name="export-admin-password"
            required
            placeholder="Enter your current Admin password"
            value={adminPassword}
            onChange={(e) => setAdminPassword(e.target.value)}
            className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
          />
        </div>
      )}

      <div className="space-y-1.5 pt-1 border-t border-border">
        <label className="flex items-center gap-1.5 text-xs font-medium text-text-description">
          <Lock className="w-3.5 h-3.5 text-primary" />
          Optional File Encryption Passphrase (AES-256-GCM)
        </label>
        <SecretInput
          name="export-encryption-passphrase"
          placeholder="Leave blank for unencrypted JSON, or min 6 chars to encrypt"
          value={passphrase}
          onChange={(e) => setPassphrase(e.target.value)}
          className="w-full h-9 px-3 rounded border border-input bg-card text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/15"
        />
        <p className="text-[11px] text-muted-foreground">
          Recommended before storing backups on Google Drive, Telegram, or
          external drives. Keep this passphrase safe — it cannot be recovered.
        </p>
      </div>

      <CancelSubmitButton
        handleCancel={onClose}
        loading={isLoading}
        submitText="Download Backup"
      />
    </form>
  );
}

/**
 * Admin modal to securely download live DB or a saved snapshot as EJSON / encrypted archive.
 */
export default function ExportBackupModal({
  isOpen,
  snapshot,
  onClose,
}: ExportBackupModalProps) {
  return (
    <CustomModal
      isOpen={isOpen}
      onClose={onClose}
      title={snapshot ? "Export Saved Snapshot" : "Export Live Database"}
      subtitle={
        snapshot
          ? `${snapshot.title} • SHA-256 ${snapshot.checksumSha256.slice(0, 10)}`
          : "Download a verifiable EJSON backup file to your device"
      }
      className="max-w-md"
    >
      {isOpen && (
        <ExportBackupForm
          key={snapshot?.id || "live-export"}
          snapshot={snapshot}
          onClose={onClose}
        />
      )}
    </CustomModal>
  );
}
