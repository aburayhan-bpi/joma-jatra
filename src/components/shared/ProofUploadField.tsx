"use client";

import { useUploadProofMutation } from "@/redux/api/deposits/depositsApi";
import { getApiErrorMessage } from "@/utils/formatMoney";
import { ImageOff, ImagePlus, Loader2, Trash2 } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";
import { toast } from "sonner";

interface ProofUploadFieldProps {
  value: string;
  onChange: (url: string) => void;
  label?: string;
  folder?: string;
  attachedText?: string;
  uploadPromptText?: string;
  successMessage?: string;
  allowReplace?: boolean;
  allowRemove?: boolean;
  onRemoveRequest?: () => void;
  imageFit?: "cover" | "contain";
}

function isRenderableProofUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed.length > 1;
  }
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === "https:" || parsed.protocol === "http:") &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
}

function ProofThumbnail({
  src,
  alt,
  imageFit,
}: {
  src: string;
  alt: string;
  imageFit: "cover" | "contain";
}) {
  const [failed, setFailed] = useState(false);

  if (!isRenderableProofUrl(src) || failed) {
    return (
      <ImageOff
        className="w-4 h-4 text-muted-foreground"
        aria-label="Image preview unavailable"
      />
    );
  }

  return (
    <Image
      src={src}
      alt={alt}
      fill
      unoptimized
      sizes="56px"
      onError={() => setFailed(true)}
      className={imageFit === "contain" ? "object-contain p-1" : "object-cover"}
    />
  );
}

/**
 * Simple proof image uploader connected to POST /api/v1/upload (Cloudinary).
 */
export default function ProofUploadField({
  value,
  onChange,
  label = "Proof Screenshot (Optional)",
  folder = "joma-jatra/proofs",
  attachedText = "Proof attached",
  uploadPromptText = "Click to upload screenshot (JPG, PNG, WEBP — max 5MB)",
  successMessage = "Proof image uploaded",
  allowReplace = false,
  allowRemove = true,
  onRemoveRequest,
  imageFit = "cover",
}: ProofUploadFieldProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadProof, { isLoading }] = useUploadProofMutation();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("file", file);
    formData.append("folder", folder);

    try {
      const res = await uploadProof(formData).unwrap();
      if (res.data?.url) {
        onChange(res.data.url);
        toast.success(successMessage);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to upload proof image"));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-medium text-text-description">
        {label}
      </label>

      {value ? (
        <div className="flex items-center gap-3 p-2.5 rounded-md border border-border bg-background">
          <div
            className={`relative w-14 h-14 rounded overflow-hidden border border-border shrink-0 bg-card flex items-center justify-center ${
              imageFit === "contain" ? "p-1" : ""
            }`}
          >
            <ProofThumbnail
              key={value.trim()}
              src={value.trim()}
              alt={attachedText}
              imageFit={imageFit}
            />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-foreground truncate">
              {attachedText}
            </p>
            <p
              className="text-[11px] text-muted-foreground truncate"
              title={value}
            >
              {value}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {allowReplace && (
              <button
                type="button"
                disabled={isLoading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 h-7 px-2.5 rounded border border-border bg-card hover:bg-muted text-[11px] font-medium text-foreground transition-colors cursor-pointer disabled:opacity-60"
              >
                {isLoading ? (
                  <Loader2 className="w-3 h-3 animate-spin text-primary" />
                ) : (
                  <ImagePlus className="w-3 h-3 text-primary" />
                )}
                <span>{isLoading ? "Uploading..." : "Change"}</span>
              </button>
            )}
            {allowRemove && (
              <button
                type="button"
                disabled={isLoading}
                onClick={() =>
                  onRemoveRequest ? onRemoveRequest() : onChange("")
                }
                className="p-1.5 rounded text-muted-foreground hover:text-error hover:bg-error-5 transition-colors cursor-pointer disabled:opacity-50"
                aria-label="Remove image"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={isLoading}
          onClick={() => fileInputRef.current?.click()}
          className="w-full flex items-center justify-center gap-2 h-11 px-3 rounded border border-dashed border-input bg-background hover:bg-muted/50 hover:border-primary/50 text-xs font-medium text-muted-foreground transition-colors cursor-pointer disabled:opacity-60"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-primary" />
              Uploading screenshot...
            </>
          ) : (
            <>
              <ImagePlus className="w-4 h-4 text-primary" />
              {uploadPromptText}
            </>
          )}
        </button>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileChange}
        className="hidden"
      />
    </div>
  );
}
