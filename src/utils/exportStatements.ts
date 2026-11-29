import {
  IMember,
  IMemberAuditTrailEntry,
  IMonthlyMatrixData,
} from "@/types/global";
import jsPDF from "jspdf";
import * as XLSX from "xlsx";
import { formatDate } from "./formatDate";
import { formatMonthLabel, formatTaka, roundCurrency } from "./formatMoney";

/**
 * Exports the Member × Month flexible savings matrix to an Excel (.xlsx) file.
 */
export function exportMonthlyMatrixExcel(
  matrix: IMonthlyMatrixData,
  yearLabel = "All",
) {
  const headers = [
    "Member",
    "Role",
    "Status",
    ...matrix.months.map((m) => formatMonthLabel(m.month)),
    "All-Time Saved (BDT)",
    "All-Time Returned (BDT)",
    "All-Time Charges (BDT)",
    "All-Time Net (BDT)",
  ];

  const rows = matrix.rows.map((row) => [
    row.name,
    row.role,
    row.status,
    ...matrix.months.map((m) => {
      const cell = row.monthlyBreakdown[m.month];
      return cell === null ? "—" : cell.amount;
    }),
    row.totalDeposited,
    row.totalReturned,
    row.totalCharges || 0,
    row.netBalance,
  ]);

  // Append monthly totals footer row with 2-decimal rounding
  rows.push([
    "Monthly Collected Total",
    "",
    "",
    ...matrix.months.map((m) => roundCurrency(m.collectedAmount)),
    roundCurrency(matrix.rows.reduce((sum, r) => sum + r.totalDeposited, 0)),
    roundCurrency(matrix.rows.reduce((sum, r) => sum + r.totalReturned, 0)),
    roundCurrency(matrix.rows.reduce((sum, r) => sum + (r.totalCharges || 0), 0)),
    roundCurrency(matrix.rows.reduce((sum, r) => sum + r.netBalance, 0)),
  ]);

  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Monthly Savings");
  XLSX.writeFile(workbook, `JomaJatra_Monthly_Sheet_${yearLabel}.xlsx`);
}

const LEDGER_DARK: [number, number, number] = [7, 42, 31];
const LEDGER_MUTED: [number, number, number] = [85, 112, 102];

interface PdfTextOptions {
  fontSize: number;
  bold?: boolean;
  color?: [number, number, number];
  maxWidth?: number;
}

/**
 * Checks whether text contains only WinAnsi/Latin-1 characters supported by
 * jsPDF's built-in Helvetica font. Bangla, ৳, and emojis return false.
 */
function isWinAnsiSafe(text: string): boolean {
  return /^[\u0020-\u007E\u00A0-\u00FF\u2013\u2014\u2022]*$/.test(text);
}

/**
 * Splits text into grapheme clusters so Bangla conjuncts and multi-codepoint
 * emojis are never chopped mid-character when truncating.
 */
function splitGraphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(segmenter.segment(text), (s) => s.segment);
  }
  return Array.from(text);
}

/**
 * Truncates text with "..." to fit within `maxWidth` points using the caller's
 * measurement function.
 */
function fitTextToWidth(
  text: string,
  maxWidth: number | undefined,
  measure: (candidate: string) => number,
): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized || !maxWidth || measure(normalized) <= maxWidth) {
    return normalized;
  }

  const graphemes = splitGraphemes(normalized);
  let low = 0;
  let high = graphemes.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = `${graphemes.slice(0, mid).join("").trimEnd()}...`;
    if (measure(candidate) <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return `${graphemes.slice(0, low).join("").trimEnd()}...`;
}

/**
 * Waits for document web fonts (Plus Jakarta Sans / Hind Siliguri) so Bangla
 * Canvas text shaping uses the loaded app fonts instead of system fallbacks.
 */
async function waitForDocumentFonts() {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore font loading errors and allow fallback font rendering
    }
  }
}

/**
 * Creates a hybrid PDF text renderer: ASCII/Latin-1 stays crisp vector text,
 * while Unicode scripts (Bangla, ৳, color emojis) are shaped by the browser's
 * font engine at 4x resolution so conjuncts, vowel signs, and emojis never break.
 */
function createPdfTextDrawer(doc: jsPDF) {
  const canvas =
    typeof document !== "undefined" ? document.createElement("canvas") : null;
  const ctx = canvas?.getContext("2d") ?? null;
  const resolvedFontFamily =
    typeof document !== "undefined"
      ? getComputedStyle(document.body).fontFamily ||
        '"Hind Siliguri", "Plus Jakarta Sans", system-ui, sans-serif, "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji"'
      : "sans-serif";
  const scale = 4;

  return (
    rawText: string,
    x: number,
    y: number,
    {
      fontSize,
      bold = false,
      color = LEDGER_DARK,
      maxWidth,
    }: PdfTextOptions,
  ) => {
    const normalized = rawText.replace(/\s+/g, " ").trim();
    if (!normalized) return;

    if (isWinAnsiSafe(normalized) || !canvas || !ctx) {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(fontSize);
      doc.setTextColor(color[0], color[1], color[2]);
      const fitted = fitTextToWidth(normalized, maxWidth, (s) =>
        doc.getTextWidth(s),
      );
      doc.text(fitted, x, y);
      return;
    }

    const fontSpec = `${bold ? "600" : "400"} ${fontSize}px ${resolvedFontFamily}`;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = fontSpec;

    const fitted = fitTextToWidth(
      normalized,
      maxWidth,
      (s) => ctx.measureText(s).width,
    );
    const metrics = ctx.measureText(fitted);
    const textWidth = Math.max(
      metrics.width,
      metrics.actualBoundingBoxRight || 0,
    );
    const widthPt = Math.max(1, Math.ceil(textWidth) + 2);
    const baselineOffset = fontSize * 1.15;
    const boxHeight = fontSize * 1.6;

    // Resizing canvas clears the context state, so apply transform/font afterwards
    canvas.width = Math.ceil(widthPt * scale);
    canvas.height = Math.ceil(boxHeight * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, widthPt, boxHeight);
    ctx.font = fontSpec;
    ctx.fillStyle = `rgb(${color[0]}, ${color[1]}, ${color[2]})`;
    ctx.textBaseline = "alphabetic";
    ctx.fillText(fitted, 0, baselineOffset);

    doc.addImage(
      canvas.toDataURL("image/png"),
      "PNG",
      x,
      y - baselineOffset,
      widthPt,
      boxHeight,
    );
  };
}

/**
 * Exports the Monthly Savings summary to a clean ledger PDF (.pdf).
 */
export async function exportMonthlyMatrixPdf(
  matrix: IMonthlyMatrixData,
  yearLabel = "All",
) {
  await waitForDocumentFonts();

  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const drawText = createPdfTextDrawer(doc);
  const marginX = 36;
  let y = 42;

  drawText(`JomaJatra — Monthly Savings Statement (${yearLabel})`, marginX, y, {
    fontSize: 16,
    bold: true,
    color: LEDGER_DARK,
  });

  y += 16;
  drawText(`Generated on ${new Date().toLocaleString()}`, marginX, y, {
    fontSize: 9,
    color: LEDGER_MUTED,
  });

  y += 24;
  drawText("Member Summary", marginX, y, {
    fontSize: 10,
    bold: true,
    color: LEDGER_DARK,
  });
  y += 14;

  // Table header
  doc.setFillColor(239, 245, 241);
  doc.rect(marginX, y - 10, 770, 20, "F");
  drawText("Member", marginX + 6, y + 3, { fontSize: 9, bold: true });
  drawText("Role", marginX + 165, y + 3, { fontSize: 9, bold: true });
  drawText("Status", marginX + 230, y + 3, { fontSize: 9, bold: true });
  drawText("Saved", marginX + 315, y + 3, { fontSize: 9, bold: true });
  drawText("Returned", marginX + 415, y + 3, { fontSize: 9, bold: true });
  drawText("Charges", marginX + 515, y + 3, { fontSize: 9, bold: true });
  drawText("Net Balance", marginX + 615, y + 3, { fontSize: 9, bold: true });
  y += 22;

  for (const row of matrix.rows) {
    if (y > 540) {
      doc.addPage();
      y = 42;
    }
    drawText(row.name, marginX + 6, y, { fontSize: 9, maxWidth: 152 });
    drawText(row.role, marginX + 165, y, { fontSize: 9 });
    drawText(row.status, marginX + 230, y, { fontSize: 9 });
    drawText(`BDT ${row.totalDeposited.toLocaleString()}`, marginX + 315, y, {
      fontSize: 9,
    });
    drawText(`BDT ${row.totalReturned.toLocaleString()}`, marginX + 415, y, {
      fontSize: 9,
    });
    drawText(
      `BDT ${(row.totalCharges || 0).toLocaleString()}`,
      marginX + 515,
      y,
      { fontSize: 9 },
    );
    drawText(`BDT ${row.netBalance.toLocaleString()}`, marginX + 615, y, {
      fontSize: 9,
    });
    doc.setDrawColor(215, 229, 221);
    doc.line(marginX, y + 6, marginX + 770, y + 6);
    y += 20;
  }

  // Monthly collection breakdown section
  y += 18;
  if (y > 500) {
    doc.addPage();
    y = 42;
  }
  drawText("Month-wise Target vs Collected", marginX, y, {
    fontSize: 10,
    bold: true,
  });
  y += 16;

  for (const m of matrix.months) {
    if (y > 545) {
      doc.addPage();
      y = 42;
    }
    drawText(
      `${formatMonthLabel(m.month)}  |  Target: BDT ${m.targetAmount.toLocaleString()}  |  Collected: BDT ${m.collectedAmount.toLocaleString()} (${m.progressPercent}%)`,
      marginX + 6,
      y,
      { fontSize: 9 },
    );
    y += 16;
  }

  doc.save(`JomaJatra_Monthly_Statement_${yearLabel}.pdf`);
}

/**
 * Exports a single member's complete Audit Trail to Excel (.xlsx).
 */
export function exportMemberAuditExcel(
  member: IMember,
  entries: IMemberAuditTrailEntry[],
) {
  const headers = [
    "Date",
    "Category",
    "Type",
    "Month",
    "Summary",
    "Method",
    "TrxID",
    "Direction",
    "Amount (BDT)",
    "Status",
    "Actioned By",
    "Reviewed By",
  ];

  const rows = entries.map((e) => [
    formatDate(e.date),
    e.eventCategory,
    e.eventType,
    e.month || "—",
    e.summary,
    e.paymentMethod || "—",
    e.trxId || "—",
    e.direction,
    e.amount === null
      ? "—"
      : e.direction === "DEBIT"
        ? -e.amount
        : e.direction === "CREDIT"
          ? e.amount
          : `BDT ${e.amount.toLocaleString()} (Neutral)`,
    e.status || "—",
    e.performedBy?.name || "—",
    e.reviewedBy?.name || "—",
  ]);

  const ws = XLSX.utils.aoa_to_sheet([
    [`JomaJatra Member Statement — ${member.name} (${member.email})`],
    [
      `Total Deposited: ${formatTaka(member.financialSummary.totalDeposited)}`,
      `Total Returned: ${formatTaka(member.financialSummary.totalReturned)}`,
      `Charges Deducted: ${formatTaka(member.financialSummary.totalCharges || 0)}`,
      `Net Balance: ${formatTaka(member.financialSummary.netBalance)}`,
    ],
    [],
    headers,
    ...rows,
  ]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Audit Trail");
  const safeName = member.name.replace(/\s+/g, "_");
  XLSX.writeFile(wb, `JomaJatra_${safeName}_Statement.xlsx`);
}

/**
 * Exports a single member's complete Audit Trail to PDF (.pdf).
 */
export async function exportMemberAuditPdf(
  member: IMember,
  entries: IMemberAuditTrailEntry[],
) {
  await waitForDocumentFonts();

  const doc = new jsPDF({ orientation: "portrait", unit: "pt", format: "a4" });
  const drawText = createPdfTextDrawer(doc);
  const marginX = 36;
  let y = 42;

  drawText("JomaJatra — Member Statement", marginX, y, {
    fontSize: 15,
    bold: true,
    color: LEDGER_DARK,
  });

  y += 18;
  drawText(
    `Member: ${member.name} (${member.email}) | Role: ${member.role}`,
    marginX,
    y,
    { fontSize: 10, color: LEDGER_DARK, maxWidth: 523 },
  );

  y += 15;
  drawText(
    `Saved: BDT ${member.financialSummary.totalDeposited.toLocaleString()}  |  Returned: BDT ${member.financialSummary.totalReturned.toLocaleString()}  |  Charges: BDT ${(member.financialSummary.totalCharges || 0).toLocaleString()}  |  Net: BDT ${member.financialSummary.netBalance.toLocaleString()}`,
    marginX,
    y,
    { fontSize: 10, color: LEDGER_DARK, maxWidth: 523 },
  );

  y += 24;
  doc.setFillColor(239, 245, 241);
  doc.rect(marginX, y - 10, 523, 20, "F");
  drawText("Date", marginX + 4, y + 3, { fontSize: 8.5, bold: true });
  drawText("Type", marginX + 82, y + 3, { fontSize: 8.5, bold: true });
  drawText("Summary", marginX + 150, y + 3, { fontSize: 8.5, bold: true });
  drawText("Amount", marginX + 380, y + 3, { fontSize: 8.5, bold: true });
  drawText("Status", marginX + 460, y + 3, { fontSize: 8.5, bold: true });
  y += 22;

  for (const e of entries) {
    if (y > 780) {
      doc.addPage();
      y = 42;
    }
    const amtText =
      e.amount === null
        ? "—"
        : e.direction === "NEUTRAL"
          ? `BDT ${e.amount.toLocaleString()}`
          : `${e.direction === "DEBIT" ? "-" : "+"}BDT ${e.amount.toLocaleString()}`;

    drawText(formatDate(e.date), marginX + 4, y, { fontSize: 8.5 });
    drawText(e.eventCategory, marginX + 82, y, { fontSize: 8.5 });
    drawText(e.summary, marginX + 150, y, { fontSize: 8.5, maxWidth: 220 });
    drawText(amtText, marginX + 380, y, { fontSize: 8.5 });
    drawText(e.status || "—", marginX + 460, y, { fontSize: 8.5 });
    doc.setDrawColor(220, 232, 225);
    doc.line(marginX, y + 5, marginX + 523, y + 5);
    y += 18;
  }

  const safeName = member.name.replace(/\s+/g, "_");
  doc.save(`JomaJatra_${safeName}_Statement.pdf`);
}
