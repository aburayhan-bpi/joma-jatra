"use client";

import React from "react";

const HTTP_URL_REGEX = /(https?:\/\/[^\s<>"']+)/gi;

export interface ParsedDestinationPreview {
  kind: "internal" | "external" | "localhost_convertible" | "invalid";
  raw: string;
  href: string | null;
  label: string;
  relativeSuggestion?: string;
}

/**
 * Validates whether a URL can safely be rendered as an image source.
 */
export function isRenderableImageUrl(raw: string): boolean {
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

/**
 * Classifies a notification destination URL for instant preview & validation feedback.
 */
export function inspectDestinationUrl(raw: string): ParsedDestinationPreview {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      kind: "internal",
      raw: "/dashboard",
      href: "/dashboard",
      label: "In-App Route (/dashboard)",
    };
  }

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return {
      kind: "internal",
      raw: trimmed,
      href: trimmed,
      label: `In-App Route (${trimmed})`,
    };
  }

  try {
    const parsed = new URL(trimmed);
    const isLocalHostOrigin =
      typeof window !== "undefined" &&
      parsed.origin === window.location.origin;
    const isLocalHttp =
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" ||
        parsed.hostname === "127.0.0.1" ||
        isLocalHostOrigin);

    if (isLocalHttp) {
      const relative = `${parsed.pathname || "/dashboard"}${parsed.search}${parsed.hash}`;
      return {
        kind: "localhost_convertible",
        raw: trimmed,
        href: trimmed,
        label: `Local URL (${parsed.host}${parsed.pathname})`,
        relativeSuggestion: relative,
      };
    }

    if (parsed.protocol === "https:") {
      return {
        kind: "external",
        raw: trimmed,
        href: parsed.toString(),
        label: `External HTTPS (${parsed.hostname})`,
      };
    }
  } catch {
    // Fall through to invalid
  }

  return {
    kind: "invalid",
    raw: trimmed,
    href: null,
    label: "Use an internal path (e.g. /dashboard) or https:// URL",
  };
}

/**
 * Extracts all unique http(s) URLs detected inside plain notification body text.
 */
export function extractBodyUrls(text: string): string[] {
  if (!text) return [];
  const matches = text.match(HTTP_URL_REGEX) || [];
  const unique: string[] = [];
  for (const raw of matches) {
    const cleaned = raw.replace(/[),.;!?]+$/, "");
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        if (!unique.includes(cleaned)) unique.push(cleaned);
      }
    } catch {
      // Ignore malformed token
    }
  }
  return unique;
}

/**
 * Formats a concise host + path preview label for a URL string.
 */
export function formatUrlPreviewLabel(rawUrl: string): {
  host: string;
  path: string;
} {
  try {
    const parsed = new URL(rawUrl);
    const fullPath = `${parsed.pathname === "/" ? "" : parsed.pathname}${parsed.search}`;
    return {
      host: parsed.hostname,
      path: fullPath || "/",
    };
  } catch {
    return { host: rawUrl, path: "" };
  }
}

/**
 * Renders plain notification text with clickable, visually highlighted http(s) links.
 */
export function renderLinkifiedText(
  text: string,
  linkClassName = "text-primary underline underline-offset-2 hover:opacity-80 break-all",
): React.ReactNode {
  if (!text) return null;
  const parts = text.split(HTTP_URL_REGEX);

  return parts.map((part, idx) => {
    if (!/^https?:\/\//i.test(part)) {
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }
    const trailing = part.match(/[),.;!?]+$/)?.[0] || "";
    const href = trailing ? part.slice(0, -trailing.length) : part;
    try {
      const parsed = new URL(href);
      if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
        return <React.Fragment key={idx}>{part}</React.Fragment>;
      }
      return (
        <React.Fragment key={idx}>
          <a
            href={parsed.toString()}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className={linkClassName}
          >
            {href}
          </a>
          {trailing}
        </React.Fragment>
      );
    } catch {
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    }
  });
}
