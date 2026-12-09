// src/utils/richText.ts
// Helpers for showing/editing stored rich-text (HTML) as plain text in spreadsheet-style cells.

const BLOCK_END = /<\/(p|div|li|h[1-6]|ul|ol)>|<br\s*\/?>/gi;

/** HTML -> plain text, one block (paragraph / list item) per line; list items get a "- " prefix. */
export function htmlToPlainText(html: string | null | undefined): string {
  if (!html) return "";
  const withBreaks = html.replace(/<li[^>]*>/gi, "- ").replace(BLOCK_END, "\n");
  const text = new DOMParser().parseFromString(withBreaks, "text/html").body.textContent ?? "";
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

/** Plain text -> HTML, one <p> per non-empty line; null when there is no text. */
export function plainTextToHtml(text: string): string | null {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return null;
  return lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
}
