"use client";

import { cn } from "@/lib/utils";
import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

interface CopyButtonProps {
  value: string;
  label?: string;
  size?: "xs" | "sm";
  className?: string;
}

/**
 * Reusable 1-click clipboard copy button for payment/payout account numbers.
 */
export default function CopyButton({
  value,
  label = "Account number",
  size = "sm",
  className,
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error(`Could not copy ${label.toLowerCase()}`);
    }
  };

  const iconClass = size === "xs" ? "w-3 h-3" : "w-3.5 h-3.5";
  const accessibleTitle = copied ? "Copied" : `Copy ${label.toLowerCase()}`;

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={accessibleTitle}
      aria-label={accessibleTitle}
      className={cn(
        "relative inline-flex items-center justify-center rounded p-1 text-muted-foreground hover:text-primary hover:bg-muted transition-all duration-150 cursor-pointer shrink-0",
        className,
        copied &&
          "bg-success-5 text-success hover:text-success hover:bg-success-5 ring-1 ring-success-20",
      )}
    >
      {copied && (
        <span
          role="status"
          aria-live="polite"
          className="absolute -top-7 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-foreground text-background text-[10px] font-medium leading-none whitespace-nowrap shadow-sm pointer-events-none"
        >
          Copied
        </span>
      )}
      {copied ? (
        <Check className={cn(iconClass, "text-success scale-105")} />
      ) : (
        <Copy className={iconClass} />
      )}
    </button>
  );
}
