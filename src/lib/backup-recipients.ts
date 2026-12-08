/**
 * Shared parser, formatter, and validator for multi-recipient off-site backup emails.
 * Stored as a normalized comma-separated string in `SystemSettings.backupRecipientEmail`.
 */

export const MAX_BACKUP_RECIPIENT_EMAILS = 5;

const BASIC_EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Splits a comma, semicolon, or newline-delimited list of email addresses into
 * trimmed, lowercased, deduplicated addresses in insertion order.
 */
export function parseBackupRecipientEmails(raw?: string | null): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const part of raw.split(/[,;\n]+/)) {
    const cleaned = part.trim().toLowerCase();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    result.push(cleaned);
  }

  return result;
}

/**
 * Normalizes an array of email addresses into canonical comma-separated storage text.
 */
export function formatBackupRecipientEmails(emails: string[]): string {
  return parseBackupRecipientEmails(emails.join(", ")).join(", ");
}

/**
 * Checks whether a single trimmed email string has valid basic email syntax.
 */
export function isValidBackupEmail(email: string): boolean {
  return BASIC_EMAIL_PATTERN.test(email.trim().toLowerCase());
}

/**
 * Resolves final delivery recipients: always includes the active Admin email
 * (when present) plus any configured extra off-site backup emails, deduplicated.
 */
export function resolveBackupRecipients(
  configuredExtraRaw?: string | null,
  primaryAdminEmail?: string | null,
): string[] {
  return parseBackupRecipientEmails(
    [primaryAdminEmail || "", configuredExtraRaw || ""].join(", "),
  );
}
