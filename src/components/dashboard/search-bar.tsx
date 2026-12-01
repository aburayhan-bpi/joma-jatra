"use client";
import { useDebounce } from "@/hooks/useDebounce";
import { useSearchShortcut } from "@/hooks/useSearchShortcut";
import { cn } from "@/lib/utils";
import { Icons } from "@/utils/icons";
import useSetParamsForPagination from "@/utils/setParamsForPagination";
import { X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

/**
 * Controlled search input with safe keyboard shortcuts (`/`, `Ctrl+K` / `⌘+K`),
 * `Esc` clear/blur behavior, a compact `/` hint keycap, and an inline clear button.
 */
export function SearchInput({
  value,
  onChange,
  placeholder = "Search...",
  className = "",
}: SearchInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isFocused, setIsFocused] = useState(false);

  const handleClear = () => {
    onChange("");
    inputRef.current?.focus();
  };

  useSearchShortcut({
    inputRef,
    value,
    onClear: handleClear,
  });

  return (
    <div className={cn("relative", className)}>
      <Icons.Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
      <input
        ref={inputRef}
        type="search"
        name="table-search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        placeholder={placeholder}
        aria-label={placeholder}
        autoComplete="off"
        spellCheck={false}
        autoCapitalize="none"
        autoCorrect="off"
        data-lpignore="true"
        data-1p-ignore="true"
        data-bwignore="true"
        data-form-type="other"
        title="Press / or Ctrl+K to focus search • Esc to clear"
        className="w-full pl-9 pr-9 h-9 rounded border border-input bg-card text-sm text-foreground placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:ring-primary/15 focus:border-primary transition-colors [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
      />
      {value ? (
        <button
          type="button"
          onClick={handleClear}
          aria-label="Clear search"
          title="Clear search (Esc)"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      ) : (
        !isFocused && (
          <kbd
            aria-hidden="true"
            className="hidden sm:inline-flex items-center justify-center absolute right-2.5 top-1/2 -translate-y-1/2 min-w-[20px] h-5 px-1.5 rounded border border-border bg-muted/70 text-[11px] font-mono leading-none text-muted-foreground pointer-events-none select-none"
          >
            /
          </kbd>
        )
      )}
    </div>
  );
}

interface SearchBarProps {
  placeholder?: string;
  className?: string;
}

/**
 * URL-synced, 350ms debounced search bar built on top of SearchInput.
 */
export function SearchBar({
  placeholder = "Search...",
  className = "",
}: SearchBarProps) {
  const searchParams = useSearchParams();
  const setParams = useSetParamsForPagination();
  const urlSearch = searchParams.get("search") || "";

  const [value, setValue] = useState(urlSearch);
  const debouncedValue = useDebounce(value, 350);
  const isFirstRender = useRef(true);
  const prevUrlSearchRef = useRef(urlSearch);

  // Sync input when URL search param is cleared or changed externally (e.g. Clear button or tab switch)
  useEffect(() => {
    if (prevUrlSearchRef.current !== urlSearch) {
      prevUrlSearchRef.current = urlSearch;
      setValue(urlSearch);
    }
  }, [urlSearch]);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (debouncedValue !== urlSearch) {
      prevUrlSearchRef.current = debouncedValue;
      setParams({ search: debouncedValue || null, page: 1 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedValue]);

  return (
    <SearchInput
      value={value}
      onChange={setValue}
      placeholder={placeholder}
      className={className}
    />
  );
}
