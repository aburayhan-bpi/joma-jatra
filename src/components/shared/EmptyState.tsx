"use client";

import { cn } from "@/lib/utils";
import { RotateCcw } from "lucide-react";
import React from "react";

export interface EmptyStateAction {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
  variant?: "primary" | "outline";
}

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  tone?: "default" | "search" | "trash";
  variant?: "card" | "subtle" | "embedded";
  action?: EmptyStateAction;
  actionNode?: React.ReactNode;
  className?: string;
}

const TONE_CLASSES: Record<NonNullable<EmptyStateProps["tone"]>, string> = {
  default: "bg-[#e9f4ef] text-[#046c4e] border-[#cce3d8]",
  search: "bg-[#edf3f8] text-[#285a84] border-[#d2e0ed]",
  trash: "bg-muted text-muted-foreground border-border",
};

const VARIANT_CLASSES: Record<
  NonNullable<EmptyStateProps["variant"]>,
  string
> = {
  card: "bg-card border border-border rounded-md px-6 py-10 sm:py-12",
  subtle: "rounded border border-border bg-muted/30 px-5 py-7",
  embedded: "px-4 py-8",
};

/**
 * Reusable empty state panel used across tables, filters, trash views, charts,
 * and audit modals so every "no data" or "no matches" view stays helpful and consistent.
 */
export default function EmptyState({
  icon,
  title,
  description,
  tone = "default",
  variant = "card",
  action,
  actionNode,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        VARIANT_CLASSES[variant],
        className,
      )}
    >
      <div
        className={cn(
          "w-11 h-11 rounded-md border flex items-center justify-center mb-3 shrink-0",
          TONE_CLASSES[tone],
        )}
      >
        {icon}
      </div>

      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <p className="text-xs text-muted-foreground max-w-sm mt-1 leading-relaxed">
        {description}
      </p>

      {(action || actionNode) && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {action && (
            <button
              type="button"
              onClick={action.onClick}
              className={cn(
                "inline-flex items-center justify-center gap-1.5 h-8 px-3.5 rounded border text-xs font-medium transition-colors cursor-pointer",
                action.variant === "primary"
                  ? "border-primary bg-primary text-primary-foreground hover:bg-brand-dark hover:border-brand-dark shadow-[0_1px_2px_rgba(7,42,31,0.08)]"
                  : "border-border bg-card text-foreground hover:bg-muted",
              )}
            >
              {action.icon ??
                (tone === "search" ? (
                  <RotateCcw className="w-3.5 h-3.5" />
                ) : null)}
              {action.label}
            </button>
          )}
          {actionNode}
        </div>
      )}
    </div>
  );
}
