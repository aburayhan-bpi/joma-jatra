"use client";

import { InputHTMLAttributes, useState } from "react";

type SecretInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "autoComplete"
> & {
  autoComplete?: string;
};

/**
 * Password/passphrase input for non-login admin workflows (backup passphrases,
 * destructive-action verification, admin-set passwords) that prevents browsers
 * and password managers from autofilling saved credentials or hijacking nearby
 * search/email inputs on modal mount.
 */
export default function SecretInput({
  type = "password",
  readOnly,
  onFocus,
  onPointerDown,
  autoComplete = "new-password",
  ...rest
}: SecretInputProps) {
  // Keep field readOnly until explicit user interaction so Chromium's DOM mutation
  // scanner skips autofilling saved login pairs when a modal mounts.
  const [unlocked, setUnlocked] = useState(false);

  const unlockInput = (el: HTMLInputElement) => {
    if (!readOnly && !unlocked) {
      el.readOnly = false;
      setUnlocked(true);
    }
  };

  return (
    <input
      {...rest}
      type={type}
      readOnly={readOnly || !unlocked}
      autoComplete={autoComplete}
      spellCheck={false}
      autoCapitalize="none"
      autoCorrect="off"
      data-lpignore="true"
      data-1p-ignore="true"
      data-bwignore="true"
      data-form-type="other"
      onPointerDown={(e) => {
        unlockInput(e.currentTarget);
        onPointerDown?.(e);
      }}
      onFocus={(e) => {
        unlockInput(e.currentTarget);
        onFocus?.(e);
      }}
    />
  );
}
