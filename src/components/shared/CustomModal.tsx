"use client";
import { X } from "lucide-react";
import React, { useEffect } from "react";
import { createPortal } from "react-dom";

interface CustomModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}

const CustomModal = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  className = "max-w-lg",
}: CustomModalProps) => {
  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-100 flex items-start justify-center p-3 sm:p-4 bg-foreground/35 backdrop-blur-[2px] overflow-y-auto modal-scroll-body"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`my-auto bg-card border border-border rounded-md shadow-[0_14px_38px_rgba(7,42,31,0.14)] w-full min-w-0 modal-panel flex flex-col overflow-hidden ${className}`}
      >
        <div className="flex items-start justify-between gap-3 sm:gap-4 px-4 sm:px-5 py-3 sm:py-3.5 border-b border-border bg-card shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-foreground break-words">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-muted-foreground mt-0.5 break-words">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        {/* flex-auto + min-h-0 ensures scrolling works reliably on older Safari & Android WebViews */}
        <div className="p-4 sm:p-5 pb-5 min-h-0 flex-auto overflow-y-auto overflow-x-hidden overscroll-contain modal-scroll-body">
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default CustomModal;
