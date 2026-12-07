import {
  IDeposit,
  IDepositReturn,
  IMember,
  IMemberAuditTrailEntry,
  IMonthlyMatrixData,
} from "@/types/global";
import {
  buildReceiptVerifyPath,
  buildStatementVerifyPath,
  extractStatementSealShort,
  resolveDepositReceiptNo,
  resolveReturnReceiptNo,
} from "@/lib/receipt";
import type jsPDF from "jspdf";
import type * as XLSX from "xlsx";
import { formatDate } from "./formatDate";
import {
  formatMonthLabel,
  getPaymentMethodLabel,
  roundCurrency,
} from "./formatMoney";

const INK_DARK: [number, number, number] = [17, 24, 39];
const INK_BODY: [number, number, number] = [51, 65, 85];
const INK_MUTED: [number, number, number] = [115, 125, 138];
const INK_EMERALD: [number, number, number] = [4, 108, 78];
const INK_DEBIT: [number, number, number] = [161, 92, 7];
const INK_REJECTED: [number, number, number] = [185, 28, 28];
const LINE_SUBTLE: [number, number, number] = [218, 226, 222];
const HEADER_BG: [number, number, number] = [244, 246, 245];

interface PdfTextOptions {
  fontSize: number;
  bold?: boolean;
  color?: [number, number, number];
  maxWidth?: number;
  align?: "left" | "right";
  lineHeight?: number;
}

interface ExportTimeMeta {
  timestampText: string;
  fileDate: string;
}

export interface ExportBrandConfig {
  siteName?: string;
  tagline?: string;
  iconLogoUrl?: string;
}

const DEFAULT_EXPORT_BRAND: Required<ExportBrandConfig> = {
  siteName: "JomaJatra",
  tagline: "Group Savings & Money Management Ledger",
  iconLogoUrl: "/joma-jatra-icononly.png",
};

function resolveExportBrand(brand?: ExportBrandConfig): Required<ExportBrandConfig> {
  return {
    siteName: brand?.siteName?.trim() || DEFAULT_EXPORT_BRAND.siteName,
    tagline: brand?.tagline?.trim() || DEFAULT_EXPORT_BRAND.tagline,
    iconLogoUrl: brand?.iconLogoUrl?.trim() || DEFAULT_EXPORT_BRAND.iconLogoUrl,
  };
}

function makeFilePrefix(siteName: string): string {
  const safe = siteName.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return safe || "JomaJatra";
}

const cachedLogoDataUrls = new Map<string, string | null>();

/**
 * Generates a high-contrast QR PNG data URL lazily when exporting signed PDFs.
 */
async function buildQrDataUrl(text?: string | null): Promise<string | null> {
  if (!text || typeof window === "undefined") return null;
  try {
    const QRCode = await import("qrcode");
    return await QRCode.toDataURL(text, {
      width: 360,
      margin: 2,
      errorCorrectionLevel: "L",
      color: { dark: "#000000", light: "#FFFFFF" },
    });
  } catch {
    return null;
  }
}

/**
 * Formats consistent Asia/Dhaka (BDT) timestamp strings & dated file suffixes
 * regardless of the user's browser timezone.
 */
function getExportTimeMeta(now = new Date()): ExportTimeMeta {
  const datePart = now.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Dhaka",
  });
  const timePart = now.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Dhaka",
  });
  const fileDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);

  return {
    timestampText: `${datePart}, ${timePart} BDT`,
    fileDate,
  };
}

function formatLedgerMoney(amount: number): string {
  const rounded = roundCurrency(amount);
  const hasDecimals = Math.abs(rounded % 1) > 0.001;
  return `BDT ${rounded.toLocaleString("en-IN", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Loads `/joma-jatra-icononly.png` into a crisp PNG data URL once per session.
 * Times out safely so offline/PWA exports never stall if the asset is unreachable.
 */
async function loadBrandLogoDataUrl(
  logoUrl = "/joma-jatra-icononly.png",
): Promise<string | null> {
  if (cachedLogoDataUrls.has(logoUrl)) {
    return cachedLogoDataUrls.get(logoUrl) ?? null;
  }
  if (typeof window === "undefined" || typeof document === "undefined") {
    return null;
  }

  return new Promise((resolve) => {
    const img = new window.Image();
    let settled = false;
    const finish = (result: string | null) => {
      if (settled) return;
      settled = true;
      cachedLogoDataUrls.set(logoUrl, result);
      resolve(result);
    };

    const timer = setTimeout(() => finish(null), 1500);
    img.crossOrigin = "anonymous";
    img.onload = () => {
      clearTimeout(timer);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 160;
        canvas.height = 160;
        const ctx = canvas.getContext("2d");
        if (!ctx) return finish(null);
        ctx.drawImage(img, 0, 0, 160, 160);
        finish(canvas.toDataURL("image/png"));
      } catch {
        finish(null);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      finish(null);
    };
    img.src = logoUrl;
  });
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
 * Wraps normalized text into multiple lines that each fit within `maxWidth`
 * without ever chopping characters with "...". Splits on spaces first and falls
 * back to grapheme-cluster splitting only when a single token exceeds `maxWidth`.
 */
export function wrapTextToLines(
  text: string,
  maxWidth: number | undefined,
  measure: (candidate: string) => number,
): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  if (!maxWidth || maxWidth <= 0 || measure(normalized) <= maxWidth) {
    return [normalized];
  }

  const lines: string[] = [];
  let currentLine = "";

  const pushWrappedToken = (token: string) => {
    const graphemes = splitGraphemes(token);
    let chunk = "";
    for (const g of graphemes) {
      const nextChunk = `${chunk}${g}`;
      if (chunk && measure(nextChunk) > maxWidth) {
        lines.push(chunk);
        chunk = g;
      } else {
        chunk = nextChunk;
      }
    }
    if (chunk) {
      currentLine = chunk;
    }
  };

  for (const word of normalized.split(" ")) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (measure(candidate) <= maxWidth) {
      currentLine = candidate;
      continue;
    }

    if (currentLine) {
      lines.push(currentLine);
      currentLine = "";
    }

    if (measure(word) <= maxWidth) {
      currentLine = word;
    } else {
      pushWrappedToken(word);
    }
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines.length > 0 ? lines : [normalized];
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
 * When `maxWidth` is provided, long text wraps cleanly onto additional lines
 * instead of truncating with "...".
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

  const measureTextWidth = (
    text: string,
    fontSize: number,
    bold: boolean,
  ): number => {
    if (isWinAnsiSafe(text) || !canvas || !ctx) {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(fontSize);
      return doc.getTextWidth(text);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = `${bold ? "600" : "400"} ${fontSize}px ${resolvedFontFamily}`;
    return ctx.measureText(text).width;
  };

  const getWrappedLines = (
    rawText: string,
    maxWidth: number | undefined,
    fontSize: number,
    bold = false,
  ): string[] => {
    const normalized = rawText.replace(/\s+/g, " ").trim();
    if (!normalized) return [];
    return wrapTextToLines(normalized, maxWidth, (s) =>
      measureTextWidth(s, fontSize, bold),
    );
  };

  const drawSingleLine = (
    line: string,
    x: number,
    y: number,
    {
      fontSize,
      bold = false,
      color = INK_BODY,
      align = "left",
    }: Omit<PdfTextOptions, "maxWidth" | "lineHeight">,
  ) => {
    if (!line) return;

    if (isWinAnsiSafe(line) || !canvas || !ctx) {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(fontSize);
      doc.setTextColor(color[0], color[1], color[2]);
      doc.text(line, x, y, align === "right" ? { align: "right" } : undefined);
      return;
    }

    const fontSpec = `${bold ? "600" : "400"} ${fontSize}px ${resolvedFontFamily}`;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.font = fontSpec;

    const metrics = ctx.measureText(line);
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
    ctx.fillText(line, 0, baselineOffset);

    const drawX = align === "right" ? x - widthPt : x;
    doc.addImage(
      canvas.toDataURL("image/png"),
      "PNG",
      drawX,
      y - baselineOffset,
      widthPt,
      boxHeight,
    );
  };

  const drawText = (
    rawText: string,
    x: number,
    y: number,
    options: PdfTextOptions,
  ) => {
    const lines = getWrappedLines(
      rawText,
      options.maxWidth,
      options.fontSize,
      options.bold,
    );
    if (lines.length === 0) return 0;

    const lineStep = options.lineHeight ?? options.fontSize * 1.32;
    lines.forEach((line, index) => {
      drawSingleLine(line, x, y + index * lineStep, options);
    });
    return lines.length;
  };

  return Object.assign(drawText, {
    measureWidth: measureTextWidth,
    getWrappedLines,
  });
}

type DrawTextFn = ReturnType<typeof createPdfTextDrawer>;

/**
 * Draws a restrained, lightly weighted editorial statement header with real
 * JomaJatra emblem and authentic metadata (zero decorative pills or dummy REF IDs).
 */
function drawEditorialHeader(
  doc: jsPDF,
  drawText: DrawTextFn,
  opts: {
    marginX: number;
    pageWidth: number;
    logoDataUrl: string | null;
    qrDataUrl?: string | null;
    brandName: string;
    brandTagline: string;
    documentTitle: string;
    metaLine: string;
    timestampText: string;
  },
) {
  const {
    marginX,
    pageWidth,
    logoDataUrl,
    qrDataUrl,
    brandName,
    brandTagline,
    documentTitle,
    metaLine,
    timestampText,
  } = opts;
  const rightEdge = pageWidth - marginX;
  const textStartX = logoDataUrl ? marginX + 34 : marginX;
  const headerTextRightX = qrDataUrl ? rightEdge - 58 : rightEdge;

  if (logoDataUrl) {
    doc.addImage(logoDataUrl, "PNG", marginX, 34, 26, 26);
  }
  if (qrDataUrl) {
    doc.setDrawColor(LINE_SUBTLE[0], LINE_SUBTLE[1], LINE_SUBTLE[2]);
    doc.setLineWidth(0.5);
    doc.rect(rightEdge - 50, 26, 50, 50);
    doc.addImage(qrDataUrl, "PNG", rightEdge - 49, 27, 48, 48);
  }

  drawText(brandName, textStartX, 46, {
    fontSize: 13.5,
    bold: true,
    color: INK_DARK,
  });
  drawText(brandTagline, textStartX, 58, {
    fontSize: 8,
    color: INK_MUTED,
  });

  drawText(documentTitle, headerTextRightX, 44, {
    fontSize: 10.5,
    bold: true,
    color: INK_DARK,
    align: "right",
  });
  drawText(metaLine, headerTextRightX, 55.5, {
    fontSize: 8,
    color: INK_BODY,
    align: "right",
  });
  drawText(`Generated: ${timestampText}`, headerTextRightX, 66.5, {
    fontSize: 7.5,
    color: INK_MUTED,
    align: "right",
  });

  const dividerY = qrDataUrl ? 82 : 76;
  doc.setDrawColor(LINE_SUBTLE[0], LINE_SUBTLE[1], LINE_SUBTLE[2]);
  doc.setLineWidth(0.6);
  doc.line(marginX, dividerY, rightEdge, dividerY);
}

/**
 * Draws one unified, hairline-divided 4-column summary strip instead of
 * heavy floating rounded dashboard cards.
 */
function drawFourColumnSummaryStrip(
  doc: jsPDF,
  drawText: DrawTextFn,
  marginX: number,
  topY: number,
  totalWidth: number,
  items: Array<{ label: string; value: string; accent?: boolean }>,
) {
  const height = 40;
  const colW = totalWidth / items.length;

  doc.setDrawColor(LINE_SUBTLE[0], LINE_SUBTLE[1], LINE_SUBTLE[2]);
  doc.setLineWidth(0.6);
  doc.rect(marginX, topY, totalWidth, height);

  items.forEach((item, idx) => {
    const cellX = marginX + idx * colW;
    if (idx > 0) {
      doc.line(cellX, topY + 6, cellX, topY + height - 6);
    }
    drawText(item.label, cellX + 10, topY + 14.5, {
      fontSize: 7,
      color: item.accent ? INK_EMERALD : INK_MUTED,
    });
    // Shrink large monetary totals gently instead of wrapping or truncating digits
    let valueFontSize = 10.5;
    const maxValWidth = colW - 18;
    while (
      valueFontSize > 7.5 &&
      drawText.measureWidth(item.value, valueFontSize, Boolean(item.accent)) >
        maxValWidth
    ) {
      valueFontSize -= 0.5;
    }
    drawText(item.value, cellX + 10, topY + 30.5, {
      fontSize: valueFontSize,
      bold: Boolean(item.accent),
      color: item.accent ? INK_EMERALD : INK_DARK,
    });
  });
}

/**
 * Adds a subtle, low-contrast running footer across every generated PDF page.
 */
function drawRunningFooters(
  doc: jsPDF,
  drawText: DrawTextFn,
  marginX: number,
  pageWidth: number,
  footerY: number,
  timestampText: string,
  brandName = "JomaJatra",
  sealShort?: string | null,
) {
  const totalPages = doc.getNumberOfPages();
  const rightEdge = pageWidth - marginX;

  for (let page = 1; page <= totalPages; page++) {
    doc.setPage(page);
    doc.setDrawColor(LINE_SUBTLE[0], LINE_SUBTLE[1], LINE_SUBTLE[2]);
    doc.setLineWidth(0.5);
    doc.line(marginX, footerY - 12, rightEdge, footerY - 12);

    drawText(
      `${brandName}  •  System-generated statement  •  ${timestampText}${sealShort ? `  •  Verify /verify (Seal ${sealShort})` : ""}`,
      marginX,
      footerY,
      { fontSize: 7.5, color: INK_MUTED },
    );
    drawText(`Page ${page} of ${totalPages}`, rightEdge, footerY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
  }
}

/**
 * Estimates single-line visual spreadsheet width, giving wider allowance to
 * non-ASCII scripts (Bangla, ৳, emojis) so Excel columns fit without clipping.
 */
function estimateSingleExcelLineWidth(line: string): number {
  let width = 0;
  for (const ch of splitGraphemes(line)) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 0x1f000) {
      width += 2.2;
    } else if (code > 0x024f) {
      // Multi-codepoint conjuncts/matras render wider in Excel than single glyphs
      width += Array.from(ch).length > 1 ? 1.85 : 1.35;
    } else {
      width += 1;
    }
  }
  return Math.ceil(width);
}

/**
 * Estimates visual spreadsheet display width across any newlines in a cell.
 */
function estimateExcelCellWidth(cell: unknown): number {
  if (cell === null || cell === undefined) return 0;
  const text = String(cell);
  if (!text) return 0;

  return text
    .split(/\r?\n/)
    .reduce((max, line) => Math.max(max, estimateSingleExcelLineWidth(line)), 0);
}

/**
 * Soft-wraps unusually long text cells with line breaks only when needed so
 * Excel/LibreOffice/Google Sheets display the entire summary safely.
 */
function wrapLongExcelText(text: string, maxCharsPerLine = 95): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized || estimateSingleExcelLineWidth(normalized) <= maxCharsPerLine) {
    return normalized;
  }

  return wrapTextToLines(
    normalized,
    maxCharsPerLine,
    estimateSingleExcelLineWidth,
  ).join("\n");
}

/**
 * Computes auto-fitted Excel column widths (`{ wch }[]`) from table rows starting at
 * `startRowIndex` so top merged banner titles do not over-stretch Column A.
 */
export function computeExcelColumnWidths(
  aoa: unknown[][],
  startRowIndex = 0,
  minWidth = 10,
  maxWidth = 105,
): Array<{ wch: number }> {
  const tableRows = aoa.slice(startRowIndex);
  const colCount = tableRows.reduce((max, row) => Math.max(max, row.length), 0);
  const widths: number[] = Array.from({ length: colCount }, () => minWidth);

  for (const row of tableRows) {
    for (let c = 0; c < row.length; c++) {
      const estimated = estimateExcelCellWidth(row[c]) + 3;
      if (estimated > widths[c]) {
        widths[c] = estimated;
      }
    }
  }

  return widths.map((w) => ({ wch: Math.min(maxWidth, Math.max(minWidth, w)) }));
}

/**
 * Builds an Excel worksheet with merged top banner rows, auto-fitted column
 * widths, and proportional row heights for multi-line cells.
 */
type XlsxModule = typeof import("xlsx");

function buildAutoSizedWorksheet(
  xlsx: XlsxModule,
  aoa: unknown[][],
  headerRowIndex: number,
  colCount: number,
  mergedBannerRows: number[],
): XLSX.WorkSheet {
  const preparedAoa = aoa.map((row, rowIndex) =>
    rowIndex < headerRowIndex
      ? row
      : row.map((cell) =>
          typeof cell === "string" ? wrapLongExcelText(cell, 95) : cell,
        ),
  );

  const ws = xlsx.utils.aoa_to_sheet(preparedAoa);
  ws["!cols"] = computeExcelColumnWidths(preparedAoa, headerRowIndex);
  ws["!rows"] = preparedAoa.map((row) => {
    const maxLines = row.reduce<number>((max, cell) => {
      if (typeof cell !== "string" || !cell.includes("\n")) return max;
      return Math.max(max, cell.split("\n").length);
    }, 1);
    return maxLines > 1 ? { hpt: maxLines * 16 + 6 } : {};
  });

  if (colCount > 1 && mergedBannerRows.length > 0) {
    ws["!merges"] = mergedBannerRows.map((r) => ({
      s: { r, c: 0 },
      e: { r, c: colCount - 1 },
    }));
  }
  return ws;
}

/**
 * Exports the Member × Month flexible savings matrix to an Excel (.xlsx) file.
 */
export async function exportMonthlyMatrixExcel(
  matrix: IMonthlyMatrixData,
  yearLabel = "All",
  brand?: ExportBrandConfig,
) {
  const xlsx = await import("xlsx");
  const resolvedBrand = resolveExportBrand(brand);
  const filePrefix = makeFilePrefix(resolvedBrand.siteName);
  const meta = getExportTimeMeta();
  const headers = [
    "SL.",
    "Member",
    "Role",
    "Status",
    "Member ID",
    ...matrix.months.map((m) => formatMonthLabel(m.month)),
    "All-Time Saved (BDT)",
    "Cash Returned (BDT)",
    "Donated / Waived (BDT)",
    "All-Time Charges (BDT)",
    "All-Time Net (BDT)",
  ];

  const rows = matrix.rows.map((row, idx) => [
    idx + 1,
    row.name,
    row.role,
    row.status,
    row.id ? row.id.slice(-8).toUpperCase() : "—",
    ...matrix.months.map((m) => {
      const cell = row.monthlyBreakdown[m.month];
      return cell === null ? "—" : roundCurrency(cell.amount);
    }),
    roundCurrency(row.totalDeposited),
    roundCurrency(Math.max(0, row.totalReturned - (row.totalDonatedWaived || 0))),
    roundCurrency(row.totalDonatedWaived || 0),
    roundCurrency(row.totalCharges || 0),
    roundCurrency(row.netBalance),
  ]);

  // Append monthly totals footer row with 2-decimal rounding
  rows.push([
    "",
    "Monthly Collected Total",
    "",
    "",
    "",
    ...matrix.months.map((m) => roundCurrency(m.collectedAmount)),
    roundCurrency(matrix.rows.reduce((sum, r) => sum + r.totalDeposited, 0)),
    roundCurrency(
      matrix.rows.reduce(
        (sum, r) =>
          sum + Math.max(0, r.totalReturned - (r.totalDonatedWaived || 0)),
        0,
      ),
    ),
    roundCurrency(
      matrix.rows.reduce((sum, r) => sum + (r.totalDonatedWaived || 0), 0),
    ),
    roundCurrency(matrix.rows.reduce((sum, r) => sum + (r.totalCharges || 0), 0)),
    roundCurrency(matrix.rows.reduce((sum, r) => sum + r.netBalance, 0)),
  ]);

  const sheetAoa = [
    [`${resolvedBrand.siteName} — Monthly Savings Statement (${yearLabel})`],
    [
      `Generated: ${meta.timestampText}  •  Active/Listed Members: ${matrix.rows.length}  •  Currency: BDT`,
    ],
    [],
    headers,
    ...rows,
  ];
  const worksheet = buildAutoSizedWorksheet(
    xlsx,
    sheetAoa,
    3,
    headers.length,
    [0, 1],
  );
  // Keep SL. column compact
  if (worksheet["!cols"]?.[0]) worksheet["!cols"][0] = { wch: 6 };

  // Second sheet: Month-wise Target vs Collected summary (matches PDF breakdown)
  const targetHeaders = [
    "SL.",
    "Month",
    "Target (BDT)",
    "Collected (BDT)",
    "Deposits",
    "Progress (%)",
  ];
  const targetRows = matrix.months.map((m, idx) => [
    idx + 1,
    formatMonthLabel(m.month),
    roundCurrency(m.targetAmount),
    roundCurrency(m.collectedAmount),
    m.depositCount,
    `${m.progressPercent}%`,
  ]);
  const targetsAoa = [
    [`${resolvedBrand.siteName} — Month-wise Target vs Collected (${yearLabel})`],
    [`Generated: ${meta.timestampText}`],
    [],
    targetHeaders,
    ...targetRows,
  ];
  const targetsSheet = buildAutoSizedWorksheet(
    xlsx,
    targetsAoa,
    3,
    targetHeaders.length,
    [0, 1],
  );
  if (targetsSheet["!cols"]?.[0]) targetsSheet["!cols"][0] = { wch: 6 };

  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, worksheet, "Monthly Savings");
  xlsx.utils.book_append_sheet(workbook, targetsSheet, "Monthly Targets");
  xlsx.writeFile(
    workbook,
    `${filePrefix}_Monthly_Sheet_${yearLabel}_${meta.fileDate}.xlsx`,
  );
}

/**
 * Exports the Monthly Savings summary to a clean editorial ledger PDF (.pdf).
 */
export async function exportMonthlyMatrixPdf(
  matrix: IMonthlyMatrixData,
  yearLabel = "All",
  brand?: ExportBrandConfig,
) {
  const resolvedBrand = resolveExportBrand(brand);
  const filePrefix = makeFilePrefix(resolvedBrand.siteName);
  const verifyTargetUrl =
    matrix.statementToken && typeof window !== "undefined"
      ? `${window.location.origin}${buildStatementVerifyPath(matrix.statementToken)}`
      : null;
  const statementSeal = extractStatementSealShort(matrix.statementToken);
  const [, logoDataUrl, qrDataUrl, { default: JsPdfCtor }] = await Promise.all([
    waitForDocumentFonts(),
    loadBrandLogoDataUrl(resolvedBrand.iconLogoUrl),
    buildQrDataUrl(verifyTargetUrl),
    import("jspdf"),
  ]);

  const meta = getExportTimeMeta();
  const doc = new JsPdfCtor({ orientation: "landscape", unit: "pt", format: "a4" });
  const drawText = createPdfTextDrawer(doc);
  const marginX = 36;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - marginX * 2;
  const maxContentBottom = 540;

  drawEditorialHeader(doc, drawText, {
    marginX,
    pageWidth,
    logoDataUrl,
    qrDataUrl,
    brandName: resolvedBrand.siteName,
    brandTagline: resolvedBrand.tagline,
    documentTitle: "MONTHLY STATEMENT",
    metaLine: `Period: ${yearLabel}`,
    timestampText: meta.timestampText,
  });

  const grandSaved = roundCurrency(
    matrix.rows.reduce((sum, r) => sum + r.totalDeposited, 0),
  );
  const grandCashReturned = roundCurrency(
    matrix.rows.reduce(
      (sum, r) =>
        sum + Math.max(0, r.totalReturned - (r.totalDonatedWaived || 0)),
      0,
    ),
  );
  const grandDonated = roundCurrency(
    matrix.rows.reduce((sum, r) => sum + (r.totalDonatedWaived || 0), 0),
  );
  const grandCharges = roundCurrency(
    matrix.rows.reduce((sum, r) => sum + (r.totalCharges || 0), 0),
  );
  const grandNet = roundCurrency(
    matrix.rows.reduce((sum, r) => sum + r.netBalance, 0),
  );

  // Unified 4-column summary strip
  drawFourColumnSummaryStrip(doc, drawText, marginX, 90, contentWidth, [
    { label: "TOTAL SAVED", value: formatLedgerMoney(grandSaved) },
    {
      label: "CASH RETURNED",
      value: formatLedgerMoney(grandCashReturned),
    },
    grandDonated > 0 && grandCharges === 0
      ? { label: "DONATED RESERVE", value: formatLedgerMoney(grandDonated) }
      : { label: "TOTAL CHARGES", value: formatLedgerMoney(grandCharges) },
    { label: "NET BALANCE", value: formatLedgerMoney(grandNet), accent: true },
  ]);

  let y = 150;
  drawText("MEMBER SUMMARY", marginX, y, {
    fontSize: 8,
    bold: true,
    color: INK_BODY,
  });
  y += 8;

  const drawMemberHeader = (topY: number) => {
    doc.setFillColor(HEADER_BG[0], HEADER_BG[1], HEADER_BG[2]);
    doc.rect(marginX, topY, contentWidth, 19, "F");
    doc.setDrawColor(LINE_SUBTLE[0], LINE_SUBTLE[1], LINE_SUBTLE[2]);
    doc.setLineWidth(0.5);
    doc.line(marginX, topY, marginX + contentWidth, topY);
    doc.line(marginX, topY + 19, marginX + contentWidth, topY + 19);

    const textY = topY + 12.5;
    drawText("MEMBER", marginX + 6, textY, { fontSize: 7.5, color: INK_MUTED });
    drawText("ROLE", marginX + 170, textY, { fontSize: 7.5, color: INK_MUTED });
    drawText("STATUS", marginX + 235, textY, { fontSize: 7.5, color: INK_MUTED });
    drawText("SAVED", marginX + 385, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
    drawText("RETURNED", marginX + 480, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
    drawText("DONATED", marginX + 575, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
    drawText("CHARGES", marginX + 665, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
    drawText("NET BALANCE", marginX + contentWidth - 6, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
  };

  drawMemberHeader(y);
  y += 19;

  for (const row of matrix.rows) {
    const nameLines = drawText.getWrappedLines(row.name, 155, 8.5, false);
    const rowLineHeight = 11.5;
    const rowHeight = Math.max(
      19,
      nameLines.length <= 1 ? 19 : nameLines.length * rowLineHeight + 8,
    );

    if (y + rowHeight > maxContentBottom) {
      doc.addPage();
      y = 42;
      drawMemberHeader(y);
      y += 19;
    }

    const rowDonated = roundCurrency(row.totalDonatedWaived || 0);
    const rowCashReturned = roundCurrency(
      Math.max(0, row.totalReturned - rowDonated),
    );
    const textY = y + 13;
    drawText(row.name, marginX + 6, textY, {
      fontSize: 8.5,
      color: INK_DARK,
      maxWidth: 155,
      lineHeight: rowLineHeight,
    });
    drawText(row.role, marginX + 170, textY, { fontSize: 8, color: INK_BODY });
    drawText(row.status, marginX + 235, textY, {
      fontSize: 8,
      color: row.status === "ACTIVE" ? INK_EMERALD : INK_MUTED,
    });
    drawText(formatLedgerMoney(row.totalDeposited), marginX + 385, textY, {
      fontSize: 8.5,
      color: INK_BODY,
      align: "right",
    });
    drawText(formatLedgerMoney(rowCashReturned), marginX + 480, textY, {
      fontSize: 8.5,
      color: INK_BODY,
      align: "right",
    });
    drawText(formatLedgerMoney(rowDonated), marginX + 575, textY, {
      fontSize: 8.5,
      color: INK_BODY,
      align: "right",
    });
    drawText(formatLedgerMoney(row.totalCharges || 0), marginX + 665, textY, {
      fontSize: 8.5,
      color: INK_BODY,
      align: "right",
    });
    drawText(
      formatLedgerMoney(row.netBalance),
      marginX + contentWidth - 6,
      textY,
      {
        fontSize: 8.5,
        color: INK_DARK,
        align: "right",
      },
    );

    doc.setDrawColor(230, 236, 233);
    doc.setLineWidth(0.45);
    doc.line(marginX, y + rowHeight, marginX + contentWidth, y + rowHeight);
    y += rowHeight;
  }

  // Monthly collection breakdown section
  y += 22;
  if (y + 40 > maxContentBottom) {
    doc.addPage();
    y = 42;
  }
  drawText("MONTH-WISE TARGET VS COLLECTED", marginX, y, {
    fontSize: 8,
    bold: true,
    color: INK_BODY,
  });
  y += 8;

  const drawMonthHeader = (topY: number) => {
    doc.setFillColor(HEADER_BG[0], HEADER_BG[1], HEADER_BG[2]);
    doc.rect(marginX, topY, contentWidth, 19, "F");
    doc.setDrawColor(LINE_SUBTLE[0], LINE_SUBTLE[1], LINE_SUBTLE[2]);
    doc.setLineWidth(0.5);
    doc.line(marginX, topY, marginX + contentWidth, topY);
    doc.line(marginX, topY + 19, marginX + contentWidth, topY + 19);

    const textY = topY + 12.5;
    drawText("MONTH", marginX + 6, textY, { fontSize: 7.5, color: INK_MUTED });
    drawText("TARGET", marginX + 340, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
    drawText("COLLECTED", marginX + 500, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
    drawText("DEPOSITS", marginX + 630, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
    drawText("PROGRESS", marginX + contentWidth - 6, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
  };

  drawMonthHeader(y);
  y += 19;

  for (const m of matrix.months) {
    if (y + 19 > maxContentBottom) {
      doc.addPage();
      y = 42;
      drawMonthHeader(y);
      y += 19;
    }
    const textY = y + 13;
    drawText(formatMonthLabel(m.month), marginX + 6, textY, {
      fontSize: 8.5,
      color: INK_DARK,
    });
    drawText(formatLedgerMoney(m.targetAmount), marginX + 340, textY, {
      fontSize: 8.5,
      color: INK_BODY,
      align: "right",
    });
    drawText(formatLedgerMoney(m.collectedAmount), marginX + 500, textY, {
      fontSize: 8.5,
      color: INK_BODY,
      align: "right",
    });
    drawText(String(m.depositCount), marginX + 630, textY, {
      fontSize: 8.5,
      color: INK_BODY,
      align: "right",
    });
    drawText(`${m.progressPercent}%`, marginX + contentWidth - 6, textY, {
      fontSize: 8.5,
      color: m.progressPercent >= 100 ? INK_EMERALD : INK_BODY,
      align: "right",
    });

    doc.setDrawColor(230, 236, 233);
    doc.setLineWidth(0.45);
    doc.line(marginX, y + 19, marginX + contentWidth, y + 19);
    y += 19;
  }

  drawRunningFooters(
    doc,
    drawText,
    marginX,
    pageWidth,
    566,
    meta.timestampText,
    resolvedBrand.siteName,
    statementSeal,
  );
  doc.save(`${filePrefix}_Monthly_Statement_${yearLabel}_${meta.fileDate}.pdf`);
}

/**
 * Exports a single member's complete Audit Trail to Excel (.xlsx).
 */
export async function exportMemberAuditExcel(
  member: IMember,
  entries: IMemberAuditTrailEntry[],
  brand?: ExportBrandConfig,
) {
  const xlsx = await import("xlsx");
  const resolvedBrand = resolveExportBrand(brand);
  const filePrefix = makeFilePrefix(resolvedBrand.siteName);
  const meta = getExportTimeMeta();
  const shortId = member.id ? member.id.slice(-8).toUpperCase() : "—";
  const headers = [
    "SL.",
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

  const rows = entries.map((e, idx) => [
    idx + 1,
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
        ? -roundCurrency(e.amount)
        : roundCurrency(e.amount),
    e.status || "—",
    e.performedBy?.name || "—",
    e.reviewedBy?.name || "—",
  ]);

  const sheetAoa = [
    [
      `${resolvedBrand.siteName} — Member Statement  |  ${member.name} (${member.role} • ${member.status})`,
    ],
    [
      `Member ID: ${shortId}  •  Email: ${member.email}${member.phone ? `  •  Phone: ${member.phone}` : ""}  •  Joined: ${formatDate(member.joinedAt)}  •  Generated: ${meta.timestampText}`,
    ],
    [
      `Summary: Saved ${formatLedgerMoney(member.financialSummary.totalDeposited)}  •  Returned ${formatLedgerMoney(member.financialSummary.totalReturned)}  •  Charges ${formatLedgerMoney(member.financialSummary.totalCharges || 0)}  •  Net Balance ${formatLedgerMoney(member.financialSummary.netBalance)}`,
    ],
    [],
    headers,
    ...rows,
  ];

  const ws = buildAutoSizedWorksheet(
    xlsx,
    sheetAoa,
    4,
    headers.length,
    [0, 1, 2],
  );
  if (ws["!cols"]?.[0]) ws["!cols"][0] = { wch: 6 };

  const wb = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(wb, ws, "Audit Trail");
  const safeName = member.name.replace(/\s+/g, "_");
  xlsx.writeFile(
    wb,
    `${filePrefix}_${safeName}_Statement_${meta.fileDate}.xlsx`,
  );
}

/**
 * Exports a single member's complete Audit Trail to a restrained, human-designed
 * editorial bank statement PDF (.pdf) with real metadata and running footer.
 */
export async function exportMemberAuditPdf(
  member: IMember,
  entries: IMemberAuditTrailEntry[],
  brand?: ExportBrandConfig,
) {
  const resolvedBrand = resolveExportBrand(brand);
  const filePrefix = makeFilePrefix(resolvedBrand.siteName);
  const verifyTargetUrl =
    member.statementToken && typeof window !== "undefined"
      ? `${window.location.origin}${buildStatementVerifyPath(member.statementToken)}`
      : null;
  const statementSeal = extractStatementSealShort(member.statementToken);
  const [, logoDataUrl, qrDataUrl, { default: JsPdfCtor }] = await Promise.all([
    waitForDocumentFonts(),
    loadBrandLogoDataUrl(resolvedBrand.iconLogoUrl),
    buildQrDataUrl(verifyTargetUrl),
    import("jspdf"),
  ]);

  const meta = getExportTimeMeta();
  const doc = new JsPdfCtor({ orientation: "portrait", unit: "pt", format: "a4" });
  const drawText = createPdfTextDrawer(doc);
  const marginX = 36;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - marginX * 2;
  const rightEdge = pageWidth - marginX;
  const maxContentBottom = 775;

  drawEditorialHeader(doc, drawText, {
    marginX,
    pageWidth,
    logoDataUrl,
    qrDataUrl,
    brandName: resolvedBrand.siteName,
    brandTagline: resolvedBrand.tagline,
    documentTitle: "MEMBER STATEMENT",
    metaLine: `Member ID: ${member.id ? member.id.slice(-8).toUpperCase() : "—"}`,
    timestampText: meta.timestampText,
  });

  // Two-column restrained metadata block (lightweight normal text, zero pills)
  let leftY = 92;
  let rightY = 92;
  drawText("ACCOUNT HOLDER", marginX, leftY, { fontSize: 7, color: INK_MUTED });
  drawText("STATEMENT DETAILS", rightEdge, rightY, {
    fontSize: 7,
    color: INK_MUTED,
    align: "right",
  });

  leftY += 12.5;
  rightY += 12.5;
  const nameLineCount = drawText(`${member.name}  —  ${member.role}`, marginX, leftY, {
    fontSize: 9.5,
    color: INK_DARK,
    maxWidth: 320,
    lineHeight: 12,
  });
  drawText("Currency: BDT (Tk)", rightEdge, rightY, {
    fontSize: 8,
    color: INK_BODY,
    align: "right",
  });

  leftY += Math.max(1, nameLineCount) * 12;
  rightY += 11.5;
  const contactLineCount = drawText(
    `${member.email}${member.phone ? `  •  ${member.phone}` : ""}`,
    marginX,
    leftY,
    { fontSize: 8, color: INK_MUTED, maxWidth: 320, lineHeight: 11 },
  );
  drawText(`Status: ${member.status}`, rightEdge, rightY, {
    fontSize: 8,
    color: INK_BODY,
    align: "right",
  });

  leftY += Math.max(1, contactLineCount) * 11;
  rightY += 11.5;
  drawText(`Joined: ${formatDate(member.joinedAt)}`, marginX, leftY, {
    fontSize: 8,
    color: INK_MUTED,
  });
  drawText(`Entries Shown: ${entries.length}`, rightEdge, rightY, {
    fontSize: 8,
    color: INK_BODY,
    align: "right",
  });

  // Unified hairline-divided 4-column financial summary strip
  let y = Math.max(leftY, rightY) + 14;
  drawFourColumnSummaryStrip(doc, drawText, marginX, y, contentWidth, [
    {
      label: "TOTAL SAVED",
      value: formatLedgerMoney(member.financialSummary.totalDeposited),
    },
    {
      label: "RETURNED",
      value: formatLedgerMoney(member.financialSummary.totalReturned),
    },
    {
      label: "CHARGES",
      value: formatLedgerMoney(member.financialSummary.totalCharges || 0),
    },
    {
      label: "NET BALANCE",
      value: formatLedgerMoney(member.financialSummary.netBalance),
      accent: true,
    },
  ]);

  // Transaction History Table
  y += 58;
  drawText("TRANSACTION HISTORY", marginX, y, {
    fontSize: 8,
    bold: true,
    color: INK_BODY,
  });
  y += 8;

  const drawAuditHeader = (topY: number) => {
    doc.setFillColor(HEADER_BG[0], HEADER_BG[1], HEADER_BG[2]);
    doc.rect(marginX, topY, contentWidth, 19, "F");
    doc.setDrawColor(LINE_SUBTLE[0], LINE_SUBTLE[1], LINE_SUBTLE[2]);
    doc.setLineWidth(0.5);
    doc.line(marginX, topY, rightEdge, topY);
    doc.line(marginX, topY + 19, rightEdge, topY + 19);

    const textY = topY + 12.5;
    drawText("DATE", marginX + 4, textY, { fontSize: 7.5, color: INK_MUTED });
    drawText("TYPE", marginX + 76, textY, { fontSize: 7.5, color: INK_MUTED });
    drawText("SUMMARY", marginX + 142, textY, { fontSize: 7.5, color: INK_MUTED });
    drawText("AMOUNT", marginX + 432, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
    drawText("STATUS", rightEdge - 4, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
  };

  drawAuditHeader(y);
  y += 19;

  for (const e of entries) {
    const summaryMaxWidth = 220;
    const summaryLineHeight = 11.5;
    const summaryLines = drawText.getWrappedLines(
      e.summary,
      summaryMaxWidth,
      8.5,
      false,
    );
    const rowHeight = Math.max(
      19,
      summaryLines.length <= 1
        ? 19
        : summaryLines.length * summaryLineHeight + 8,
    );

    if (y + rowHeight > maxContentBottom) {
      doc.addPage();
      y = 42;
      drawAuditHeader(y);
      y += 19;
    }

    const amtText =
      e.amount === null
        ? "—"
        : e.direction === "NEUTRAL"
          ? formatLedgerMoney(e.amount)
          : `${e.direction === "DEBIT" ? "-" : "+"}${formatLedgerMoney(e.amount)}`;

    const amtColor =
      e.amount === null
        ? INK_MUTED
        : e.direction === "CREDIT"
          ? INK_EMERALD
          : e.direction === "DEBIT"
            ? INK_DEBIT
            : INK_BODY;

    const statusText = e.status || "—";
    const statusColor =
      statusText === "APPROVED" || statusText === "SETTLED"
        ? INK_EMERALD
        : statusText === "REJECTED"
          ? INK_REJECTED
          : INK_MUTED;

    const textY = y + 13;
    drawText(formatDate(e.date), marginX + 4, textY, {
      fontSize: 8,
      color: INK_BODY,
    });
    drawText(e.eventCategory, marginX + 76, textY, {
      fontSize: 8,
      color: INK_BODY,
    });
    drawText(e.summary, marginX + 142, textY, {
      fontSize: 8.5,
      color: INK_DARK,
      maxWidth: summaryMaxWidth,
      lineHeight: summaryLineHeight,
    });
    drawText(amtText, marginX + 432, textY, {
      fontSize: 8.5,
      color: amtColor,
      align: "right",
    });
    drawText(statusText, rightEdge - 4, textY, {
      fontSize: 7.5,
      color: statusColor,
      align: "right",
    });

    doc.setDrawColor(230, 236, 233);
    doc.setLineWidth(0.45);
    doc.line(marginX, y + rowHeight, rightEdge, y + rowHeight);
    y += rowHeight;
  }

  drawRunningFooters(
    doc,
    drawText,
    marginX,
    pageWidth,
    812,
    meta.timestampText,
    resolvedBrand.siteName,
    statementSeal,
  );
  const safeName = member.name.replace(/\s+/g, "_");
  doc.save(`${filePrefix}_${safeName}_Statement_${meta.fileDate}.pdf`);
}

export interface LedgerExportOptions {
  brand?: ExportBrandConfig;
  periodLabel: string;
  filterSummary?: string;
  includeSummaryStrip?: boolean;
  includeReferenceDetails?: boolean;
  includeReviewMeta?: boolean;
  landscape?: boolean;
}

function resolveStatusPdfColor(status: string): [number, number, number] {
  if (status === "APPROVED") return INK_EMERALD;
  if (status === "REJECTED") return INK_REJECTED;
  if (status === "PENDING") return INK_DEBIT;
  return INK_MUTED;
}

function summarizeLedgerStatuses<T extends { status: string; amount: number }>(
  items: T[],
) {
  let approvedAmount = 0;
  let pendingAmount = 0;
  let rejectedAmount = 0;
  for (const item of items) {
    if (item.status === "APPROVED") {
      approvedAmount = roundCurrency(approvedAmount + item.amount);
    } else if (item.status === "PENDING") {
      pendingAmount = roundCurrency(pendingAmount + item.amount);
    } else if (item.status === "REJECTED") {
      rejectedAmount = roundCurrency(rejectedAmount + item.amount);
    }
  }
  return { approvedAmount, pendingAmount, rejectedAmount };
}

/**
 * Exports filtered Deposits (with optional date range & metadata columns) to Excel (.xlsx).
 */
export async function exportDepositsExcel(
  deposits: IDeposit[],
  opts: LedgerExportOptions,
) {
  const xlsx = await import("xlsx");
  const resolvedBrand = resolveExportBrand(opts.brand);
  const filePrefix = makeFilePrefix(resolvedBrand.siteName);
  const meta = getExportTimeMeta();
  const includeRef = opts.includeReferenceDetails !== false;
  const includeReview = opts.includeReviewMeta !== false;

  const headers = [
    "SL.",
    "Deposit Date",
    "Month",
    "Member",
    "Method",
    "Account",
    ...(includeRef ? ["Receipt #", "TrxID", "Note"] : []),
    "Amount (BDT)",
    "Status",
    ...(includeReview ? ["Source", "Reviewed By"] : []),
  ];

  const rows = deposits.map((dep, idx) => {
    const receiptNo = resolveDepositReceiptNo(dep) || "—";
    return [
      idx + 1,
      formatDate(dep.depositDate),
      formatMonthLabel(dep.month),
      dep.memberId?.name || "Member",
      getPaymentMethodLabel(dep.paymentMethod),
      dep.paymentAccountId?.accountName || "Account",
      ...(includeRef
        ? [receiptNo, dep.trxId || "—", dep.note || ""]
        : []),
      roundCurrency(dep.amount),
      dep.status,
      ...(includeReview
        ? [
            dep.entrySource.replace(/_/g, " "),
            dep.reviewedBy?.name || dep.createdBy?.name || "—",
          ]
        : []),
    ];
  });

  const stats = summarizeLedgerStatuses(deposits);
  const totalAmount = roundCurrency(
    deposits.reduce((sum, d) => sum + d.amount, 0),
  );
  rows.push([
    "",
    "Total (Listed)",
    "",
    `${deposits.length} record(s)`,
    "",
    "",
    ...(includeRef ? ["", "", ""] : []),
    totalAmount,
    `Approved: ${formatLedgerMoney(stats.approvedAmount)}`,
    ...(includeReview ? ["", ""] : []),
  ]);

  const sheetAoa = [
    [`${resolvedBrand.siteName} — Deposits Statement (${opts.periodLabel})`],
    [
      `Generated: ${meta.timestampText}${opts.filterSummary ? `  •  ${opts.filterSummary}` : ""}`,
    ],
    [],
    headers,
    ...rows,
  ];

  const worksheet = buildAutoSizedWorksheet(
    xlsx,
    sheetAoa,
    3,
    headers.length,
    [0, 1],
  );
  if (worksheet["!cols"]?.[0]) worksheet["!cols"][0] = { wch: 6 };

  const summaryAoa = [
    [`${resolvedBrand.siteName} — Export Summary`],
    [`Generated: ${meta.timestampText}`],
    [],
    ["Metric", "Value"],
    ["Period", opts.periodLabel],
    ["Applied Filters", opts.filterSummary || "All Records"],
    ["Total Matching Records", deposits.length],
    ["Approved Deposits Total (BDT)", stats.approvedAmount],
    ["Pending Deposits Total (BDT)", stats.pendingAmount],
    ["Rejected Deposits Total (BDT)", stats.rejectedAmount],
  ];
  const summarySheet = buildAutoSizedWorksheet(xlsx, summaryAoa, 3, 2, [0, 1]);

  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, worksheet, "Deposits Ledger");
  xlsx.utils.book_append_sheet(workbook, summarySheet, "Summary");
  xlsx.writeFile(workbook, `${filePrefix}_Deposits_${meta.fileDate}.xlsx`);
}

function resolveLedgerPdfVerification<
  T extends { verificationSig?: string | null },
>(
  items: T[],
  resolveReceiptNo: (item: T) => string | null,
): { verifyUrl: string | null; sealShort: string | null } {
  if (typeof window === "undefined") {
    return { verifyUrl: null, sealShort: null };
  }
  if (items.length === 1) {
    const receiptNo = resolveReceiptNo(items[0]);
    const sig = items[0].verificationSig || null;
    if (receiptNo) {
      return {
        verifyUrl: `${window.location.origin}${buildReceiptVerifyPath(receiptNo, sig)}`,
        sealShort: sig,
      };
    }
  }
  return {
    verifyUrl: `${window.location.origin}/verify`,
    sealShort: null,
  };
}

export function computeLedgerPdfColumns(opts: {
  marginX: number;
  rightEdge: number;
  isLandscape: boolean;
  includeRef: boolean;
  includeReview: boolean;
}) {
  const { marginX, rightEdge, isLandscape, includeRef, includeReview } = opts;
  const colAmountRightX = rightEdge - (isLandscape ? 72 : 62);

  if (isLandscape) {
    const colMemberX = marginX + 86;
    const colChannelX = marginX + 214;
    const colRefX = marginX + 368;
    const colReviewerX = includeRef ? marginX + 528 : marginX + 390;
    return {
      colAmountRightX,
      colMemberX,
      colChannelX,
      colRefX,
      colReviewerX,
      dateWidth: 76,
      memberWidth: 122,
      channelWidth: includeRef || includeReview ? 148 : 260,
      refWidth: includeReview ? 154 : 248,
      reviewerWidth: includeRef ? 92 : 210,
    };
  }

  // Portrait A4 (595pt wide): keep reviewer strictly left of right-aligned amount
  const colMemberX = marginX + 70;
  const colChannelX = marginX + 150;
  const colRefX = marginX + 234;
  const colReviewerX = includeRef ? marginX + 318 : marginX + 256;
  return {
    colAmountRightX,
    colMemberX,
    colChannelX,
    colRefX,
    colReviewerX,
    dateWidth: 62,
    memberWidth: 76,
    channelWidth: includeRef || includeReview ? 78 : 185,
    refWidth: includeReview ? 78 : 132,
    reviewerWidth: includeRef ? 56 : 112,
  };
}

/**
 * Exports filtered Deposits statement to a clean editorial PDF (.pdf).
 */
export async function exportDepositsPdf(
  deposits: IDeposit[],
  opts: LedgerExportOptions,
) {
  const resolvedBrand = resolveExportBrand(opts.brand);
  const filePrefix = makeFilePrefix(resolvedBrand.siteName);
  const { verifyUrl, sealShort } = resolveLedgerPdfVerification(
    deposits,
    resolveDepositReceiptNo,
  );
  const [, logoDataUrl, qrDataUrl, { default: JsPdfCtor }] = await Promise.all([
    waitForDocumentFonts(),
    loadBrandLogoDataUrl(resolvedBrand.iconLogoUrl),
    buildQrDataUrl(verifyUrl),
    import("jspdf"),
  ]);

  const meta = getExportTimeMeta();
  const isLandscape = opts.landscape !== false;
  const doc = new JsPdfCtor({
    orientation: isLandscape ? "landscape" : "portrait",
    unit: "pt",
    format: "a4",
  });
  const drawText = createPdfTextDrawer(doc);
  const marginX = 36;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - marginX * 2;
  const rightEdge = pageWidth - marginX;
  const maxContentBottom = pageHeight - 52;
  const includeRef = opts.includeReferenceDetails !== false;
  const includeReview = opts.includeReviewMeta !== false;

  drawEditorialHeader(doc, drawText, {
    marginX,
    pageWidth,
    logoDataUrl,
    qrDataUrl,
    brandName: resolvedBrand.siteName,
    brandTagline: resolvedBrand.tagline,
    documentTitle: "DEPOSITS STATEMENT",
    metaLine: `${opts.periodLabel}${opts.filterSummary ? ` • ${opts.filterSummary}` : ""}`,
    timestampText: meta.timestampText,
  });

  let y = 90;
  if (opts.includeSummaryStrip !== false) {
    const stats = summarizeLedgerStatuses(deposits);
    drawFourColumnSummaryStrip(doc, drawText, marginX, y, contentWidth, [
      { label: "LISTED DEPOSITS", value: `${deposits.length} entries` },
      {
        label: "APPROVED TOTAL",
        value: formatLedgerMoney(stats.approvedAmount),
        accent: true,
      },
      { label: "PENDING QUEUE", value: formatLedgerMoney(stats.pendingAmount) },
      { label: "REJECTED", value: formatLedgerMoney(stats.rejectedAmount) },
    ]);
    y += 58;
  }

  drawText("TRANSACTION LEDGER", marginX, y, {
    fontSize: 8,
    bold: true,
    color: INK_BODY,
  });
  y += 8;

  const cols = computeLedgerPdfColumns({
    marginX,
    rightEdge,
    isLandscape,
    includeRef,
    includeReview,
  });

  const drawHeader = (topY: number) => {
    doc.setFillColor(HEADER_BG[0], HEADER_BG[1], HEADER_BG[2]);
    doc.rect(marginX, topY, contentWidth, 19, "F");
    doc.setDrawColor(LINE_SUBTLE[0], LINE_SUBTLE[1], LINE_SUBTLE[2]);
    doc.setLineWidth(0.5);
    doc.line(marginX, topY, rightEdge, topY);
    doc.line(marginX, topY + 19, rightEdge, topY + 19);

    const textY = topY + 12.5;
    drawText("DATE", marginX + 4, textY, { fontSize: 7.5, color: INK_MUTED });
    drawText("MEMBER", cols.colMemberX, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
    });
    drawText("CHANNEL", cols.colChannelX, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
    });
    if (includeRef) {
      drawText("REF / TRXID", cols.colRefX, textY, {
        fontSize: 7.5,
        color: INK_MUTED,
      });
    }
    if (includeReview) {
      drawText("REVIEWED BY", cols.colReviewerX, textY, {
        fontSize: 7.5,
        color: INK_MUTED,
      });
    }
    drawText("AMOUNT", cols.colAmountRightX, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
    drawText("STATUS", rightEdge - 4, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
  };

  drawHeader(y);
  y += 19;

  for (const dep of deposits) {
    const memberName = dep.memberId?.name || "Member";
    const channelText = `${getPaymentMethodLabel(dep.paymentMethod)} • ${dep.paymentAccountId?.accountName || "Account"}`;
    const receiptNo = resolveDepositReceiptNo(dep);
    const refText = [receiptNo, dep.trxId, dep.note].filter(Boolean).join(" • ") || "—";
    const reviewerText = dep.reviewedBy?.name || dep.createdBy?.name || "—";

    const lineStep = 10.5;
    const memberLines = drawText.getWrappedLines(
      memberName,
      cols.memberWidth,
      8,
      false,
    );
    const channelLines = drawText.getWrappedLines(
      channelText,
      cols.channelWidth,
      7.5,
      false,
    );
    const refLines = includeRef
      ? drawText.getWrappedLines(refText, cols.refWidth, 7.5, false)
      : [];
    const reviewerLines = includeReview
      ? drawText.getWrappedLines(reviewerText, cols.reviewerWidth, 7.5, false)
      : [];
    const maxLines = Math.max(
      1,
      memberLines.length,
      channelLines.length,
      refLines.length,
      reviewerLines.length,
    );
    const rowHeight = Math.max(20, maxLines * lineStep + 9);

    if (y + rowHeight > maxContentBottom) {
      doc.addPage();
      y = 42;
      drawHeader(y);
      y += 19;
    }

    const textY = y + 13;
    drawText(`${formatDate(dep.depositDate)} (${dep.month})`, marginX + 4, textY, {
      fontSize: 7.5,
      color: INK_BODY,
      maxWidth: cols.dateWidth,
      lineHeight: lineStep,
    });
    drawText(memberName, cols.colMemberX, textY, {
      fontSize: 8,
      color: INK_DARK,
      maxWidth: cols.memberWidth,
      lineHeight: lineStep,
    });
    drawText(channelText, cols.colChannelX, textY, {
      fontSize: 7.5,
      color: INK_BODY,
      maxWidth: cols.channelWidth,
      lineHeight: lineStep,
    });
    if (includeRef) {
      drawText(refText, cols.colRefX, textY, {
        fontSize: 7.5,
        color: INK_MUTED,
        maxWidth: cols.refWidth,
        lineHeight: lineStep,
      });
    }
    if (includeReview) {
      drawText(reviewerText, cols.colReviewerX, textY, {
        fontSize: 7.5,
        color: INK_BODY,
        maxWidth: cols.reviewerWidth,
        lineHeight: lineStep,
      });
    }
    drawText(formatLedgerMoney(dep.amount), cols.colAmountRightX, textY, {
      fontSize: 8.5,
      bold: dep.status === "APPROVED",
      color: dep.status === "APPROVED" ? INK_EMERALD : INK_DARK,
      align: "right",
    });
    drawText(dep.status, rightEdge - 4, textY, {
      fontSize: 7.5,
      color: resolveStatusPdfColor(dep.status),
      align: "right",
    });

    doc.setDrawColor(230, 236, 233);
    doc.setLineWidth(0.45);
    doc.line(marginX, y + rowHeight, rightEdge, y + rowHeight);
    y += rowHeight;
  }

  drawRunningFooters(
    doc,
    drawText,
    marginX,
    pageWidth,
    pageHeight - 30,
    meta.timestampText,
    resolvedBrand.siteName,
    sealShort,
  );
  doc.save(`${filePrefix}_Deposits_${meta.fileDate}.pdf`);
}

/**
 * Exports filtered Returns & Settlements records to Excel (.xlsx).
 */
export async function exportReturnsExcel(
  returnsList: IDepositReturn[],
  opts: LedgerExportOptions,
) {
  const xlsx = await import("xlsx");
  const resolvedBrand = resolveExportBrand(opts.brand);
  const filePrefix = makeFilePrefix(resolvedBrand.siteName);
  const meta = getExportTimeMeta();
  const includeRef = opts.includeReferenceDetails !== false;
  const includeReview = opts.includeReviewMeta !== false;

  const headers = [
    "SL.",
    "Return Date",
    "Member",
    "Type",
    "Method / Destination",
    ...(includeRef ? ["Receipt #", "TrxID", "Reason"] : []),
    "Amount (BDT)",
    "Payout Fee (BDT)",
    "Status",
    ...(includeReview ? ["Source", "Reviewed By"] : []),
  ];

  let approvedCash = 0;
  let approvedWaiver = 0;
  let pendingTotal = 0;

  const rows = returnsList.map((ret, idx) => {
    if (ret.status === "APPROVED") {
      if (ret.returnType === "DONATED_WAIVER") {
        approvedWaiver = roundCurrency(approvedWaiver + ret.amount);
      } else {
        approvedCash = roundCurrency(approvedCash + ret.amount);
      }
    } else if (ret.status === "PENDING") {
      pendingTotal = roundCurrency(pendingTotal + ret.amount);
    }

    const receiptNo = resolveReturnReceiptNo(ret) || "—";
    const destination =
      ret.returnType === "DONATED_WAIVER"
        ? "Donated Group Reserve"
        : [
            ret.paymentMethod ? getPaymentMethodLabel(ret.paymentMethod) : "",
            ret.paymentAccountId?.accountName || "",
            ret.recipientAccount || "",
          ]
            .filter(Boolean)
            .join(" • ") || "—";

    return [
      idx + 1,
      formatDate(ret.returnDate),
      ret.memberId?.name || "Member",
      ret.returnType.replace(/_/g, " "),
      destination,
      ...(includeRef
        ? [receiptNo, ret.trxId || "—", ret.reason || ""]
        : []),
      roundCurrency(ret.amount),
      roundCurrency(ret.payoutFee || 0),
      ret.status,
      ...(includeReview
        ? [
            ret.entrySource.replace(/_/g, " "),
            ret.reviewedBy?.name || ret.createdBy?.name || "—",
          ]
        : []),
    ];
  });

  rows.push([
    "",
    "Total (Listed)",
    "",
    `${returnsList.length} record(s)`,
    "",
    ...(includeRef ? ["", "", ""] : []),
    roundCurrency(returnsList.reduce((sum, r) => sum + r.amount, 0)),
    roundCurrency(returnsList.reduce((sum, r) => sum + (r.payoutFee || 0), 0)),
    `Cash: ${formatLedgerMoney(approvedCash)}`,
    ...(includeReview ? ["", ""] : []),
  ]);

  const sheetAoa = [
    [`${resolvedBrand.siteName} — Returns & Settlements (${opts.periodLabel})`],
    [
      `Generated: ${meta.timestampText}${opts.filterSummary ? `  •  ${opts.filterSummary}` : ""}`,
    ],
    [],
    headers,
    ...rows,
  ];
  const worksheet = buildAutoSizedWorksheet(
    xlsx,
    sheetAoa,
    3,
    headers.length,
    [0, 1],
  );
  if (worksheet["!cols"]?.[0]) worksheet["!cols"][0] = { wch: 6 };

  const summaryAoa = [
    [`${resolvedBrand.siteName} — Returns Summary`],
    [`Generated: ${meta.timestampText}`],
    [],
    ["Metric", "Value"],
    ["Period", opts.periodLabel],
    ["Applied Filters", opts.filterSummary || "All Records"],
    ["Total Matching Records", returnsList.length],
    ["Approved Cash Payouts (BDT)", approvedCash],
    ["Approved Donated Reserve (BDT)", approvedWaiver],
    ["Pending Returns Total (BDT)", pendingTotal],
  ];
  const summarySheet = buildAutoSizedWorksheet(xlsx, summaryAoa, 3, 2, [0, 1]);

  const workbook = xlsx.utils.book_new();
  xlsx.utils.book_append_sheet(workbook, worksheet, "Returns Ledger");
  xlsx.utils.book_append_sheet(workbook, summarySheet, "Summary");
  xlsx.writeFile(workbook, `${filePrefix}_Returns_${meta.fileDate}.xlsx`);
}

/**
 * Exports filtered Returns & Settlements statement to a clean editorial PDF (.pdf).
 */
export async function exportReturnsPdf(
  returnsList: IDepositReturn[],
  opts: LedgerExportOptions,
) {
  const resolvedBrand = resolveExportBrand(opts.brand);
  const filePrefix = makeFilePrefix(resolvedBrand.siteName);
  const { verifyUrl, sealShort } = resolveLedgerPdfVerification(
    returnsList,
    resolveReturnReceiptNo,
  );
  const [, logoDataUrl, qrDataUrl, { default: JsPdfCtor }] = await Promise.all([
    waitForDocumentFonts(),
    loadBrandLogoDataUrl(resolvedBrand.iconLogoUrl),
    buildQrDataUrl(verifyUrl),
    import("jspdf"),
  ]);

  const meta = getExportTimeMeta();
  const isLandscape = opts.landscape !== false;
  const doc = new JsPdfCtor({
    orientation: isLandscape ? "landscape" : "portrait",
    unit: "pt",
    format: "a4",
  });
  const drawText = createPdfTextDrawer(doc);
  const marginX = 36;
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const contentWidth = pageWidth - marginX * 2;
  const rightEdge = pageWidth - marginX;
  const maxContentBottom = pageHeight - 52;
  const includeRef = opts.includeReferenceDetails !== false;
  const includeReview = opts.includeReviewMeta !== false;

  let approvedCash = 0;
  let approvedWaiver = 0;
  let pendingTotal = 0;
  for (const ret of returnsList) {
    if (ret.status === "APPROVED") {
      if (ret.returnType === "DONATED_WAIVER") {
        approvedWaiver = roundCurrency(approvedWaiver + ret.amount);
      } else {
        approvedCash = roundCurrency(approvedCash + ret.amount);
      }
    } else if (ret.status === "PENDING") {
      pendingTotal = roundCurrency(pendingTotal + ret.amount);
    }
  }

  drawEditorialHeader(doc, drawText, {
    marginX,
    pageWidth,
    logoDataUrl,
    qrDataUrl,
    brandName: resolvedBrand.siteName,
    brandTagline: resolvedBrand.tagline,
    documentTitle: "RETURNS & SETTLEMENTS",
    metaLine: `${opts.periodLabel}${opts.filterSummary ? ` • ${opts.filterSummary}` : ""}`,
    timestampText: meta.timestampText,
  });

  let y = 90;
  if (opts.includeSummaryStrip !== false) {
    drawFourColumnSummaryStrip(doc, drawText, marginX, y, contentWidth, [
      { label: "LISTED RECORDS", value: `${returnsList.length} entries` },
      {
        label: "CASH RETURNED",
        value: formatLedgerMoney(approvedCash),
        accent: true,
      },
      { label: "DONATED RESERVE", value: formatLedgerMoney(approvedWaiver) },
      { label: "PENDING QUEUE", value: formatLedgerMoney(pendingTotal) },
    ]);
    y += 58;
  }

  drawText("SETTLEMENT LEDGER", marginX, y, {
    fontSize: 8,
    bold: true,
    color: INK_BODY,
  });
  y += 8;

  const cols = computeLedgerPdfColumns({
    marginX,
    rightEdge,
    isLandscape,
    includeRef,
    includeReview,
  });

  const drawHeader = (topY: number) => {
    doc.setFillColor(HEADER_BG[0], HEADER_BG[1], HEADER_BG[2]);
    doc.rect(marginX, topY, contentWidth, 19, "F");
    doc.setDrawColor(LINE_SUBTLE[0], LINE_SUBTLE[1], LINE_SUBTLE[2]);
    doc.setLineWidth(0.5);
    doc.line(marginX, topY, rightEdge, topY);
    doc.line(marginX, topY + 19, rightEdge, topY + 19);

    const textY = topY + 12.5;
    drawText("DATE", marginX + 4, textY, { fontSize: 7.5, color: INK_MUTED });
    drawText("MEMBER", cols.colMemberX, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
    });
    drawText("TYPE & CHANNEL", cols.colChannelX, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
    });
    if (includeRef) {
      drawText("REF / REASON", cols.colRefX, textY, {
        fontSize: 7.5,
        color: INK_MUTED,
      });
    }
    if (includeReview) {
      drawText("REVIEWED BY", cols.colReviewerX, textY, {
        fontSize: 7.5,
        color: INK_MUTED,
      });
    }
    drawText("AMOUNT", cols.colAmountRightX, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
    drawText("STATUS", rightEdge - 4, textY, {
      fontSize: 7.5,
      color: INK_MUTED,
      align: "right",
    });
  };

  drawHeader(y);
  y += 19;

  for (const ret of returnsList) {
    const memberName = ret.memberId?.name || "Member";
    const typeChannel =
      ret.returnType === "DONATED_WAIVER"
        ? "Donated Waiver (Group Reserve)"
        : `${ret.returnType.replace(/_/g, " ")} • ${ret.paymentMethod ? getPaymentMethodLabel(ret.paymentMethod) : "Account"}`;
    const receiptNo = resolveReturnReceiptNo(ret);
    const refText =
      [receiptNo, ret.trxId, ret.reason].filter(Boolean).join(" • ") || "—";
    const reviewerText = ret.reviewedBy?.name || ret.createdBy?.name || "—";

    const lineStep = 10.5;
    const memberLines = drawText.getWrappedLines(
      memberName,
      cols.memberWidth,
      8,
      false,
    );
    const channelLines = drawText.getWrappedLines(
      typeChannel,
      cols.channelWidth,
      7.5,
      false,
    );
    const refLines = includeRef
      ? drawText.getWrappedLines(refText, cols.refWidth, 7.5, false)
      : [];
    const reviewerLines = includeReview
      ? drawText.getWrappedLines(reviewerText, cols.reviewerWidth, 7.5, false)
      : [];
    const maxLines = Math.max(
      1,
      memberLines.length,
      channelLines.length,
      refLines.length,
      reviewerLines.length,
    );
    const rowHeight = Math.max(20, maxLines * lineStep + 9);

    if (y + rowHeight > maxContentBottom) {
      doc.addPage();
      y = 42;
      drawHeader(y);
      y += 19;
    }

    const textY = y + 13;
    drawText(formatDate(ret.returnDate), marginX + 4, textY, {
      fontSize: 7.5,
      color: INK_BODY,
      maxWidth: cols.dateWidth,
      lineHeight: lineStep,
    });
    drawText(memberName, cols.colMemberX, textY, {
      fontSize: 8,
      color: INK_DARK,
      maxWidth: cols.memberWidth,
      lineHeight: lineStep,
    });
    drawText(typeChannel, cols.colChannelX, textY, {
      fontSize: 7.5,
      color: INK_BODY,
      maxWidth: cols.channelWidth,
      lineHeight: lineStep,
    });
    if (includeRef) {
      drawText(refText, cols.colRefX, textY, {
        fontSize: 7.5,
        color: INK_MUTED,
        maxWidth: cols.refWidth,
        lineHeight: lineStep,
      });
    }
    if (includeReview) {
      drawText(reviewerText, cols.colReviewerX, textY, {
        fontSize: 7.5,
        color: INK_BODY,
        maxWidth: cols.reviewerWidth,
        lineHeight: lineStep,
      });
    }
    drawText(formatLedgerMoney(ret.amount), cols.colAmountRightX, textY, {
      fontSize: 8.5,
      color: INK_DEBIT,
      align: "right",
    });
    drawText(ret.status, rightEdge - 4, textY, {
      fontSize: 7.5,
      color: resolveStatusPdfColor(ret.status),
      align: "right",
    });

    doc.setDrawColor(230, 236, 233);
    doc.setLineWidth(0.45);
    doc.line(marginX, y + rowHeight, rightEdge, y + rowHeight);
    y += rowHeight;
  }

  drawRunningFooters(
    doc,
    drawText,
    marginX,
    pageWidth,
    pageHeight - 30,
    meta.timestampText,
    resolvedBrand.siteName,
    sealShort,
  );
  doc.save(`${filePrefix}_Returns_${meta.fileDate}.pdf`);
}
