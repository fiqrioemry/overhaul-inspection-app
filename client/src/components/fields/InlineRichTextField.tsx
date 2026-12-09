// src/components/fields/InlineRichTextField.tsx
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import RichTextEditor from "@/components/fields/RichTextEditor";
import { INLINE_AUTO_SAVE_DELAY_MS } from "@/components/fields/InlineAutoSaveField";
import { htmlToPlainText } from "@/utils/richText";
import { cn } from "@/lib/utils";

interface InlineRichTextFieldProps {
  /** The HTML the server holds. */
  value: string;
  /**
   * Persist the edited HTML. Reject to keep the editor open and flag the cell. For an optional
   * field cleared by the user this is called with "" (never an empty "<p></p>").
   */
  onSave: (html: string) => Promise<unknown>;
  required?: boolean;
  placeholder?: string;
  ariaLabel: string;
  readOnly?: boolean;
}

// Spreadsheet-style rich-text cell. At rest it shows the formatted content; click (or Enter on
// it) to edit in place — the cell grows downward with the content. Edits save by themselves
// 1.5 seconds after typing stops, and immediately when focus leaves the cell. Escape discards.
export default function InlineRichTextField({ value, onSave, required = false, placeholder, ariaLabel, readOnly = false }: InlineRichTextFieldProps) {
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState<"idle" | "saving" | "error">("idle");
  const [errorText, setErrorText] = useState("");
  // The HTML we just saved, shown until the refetched row carries it (no flicker back to the old
  // content). Cleared when the server value changes.
  const [saved, setSaved] = useState<string | null>(null);
  const [seenValue, setSeenValue] = useState(value);
  if (seenValue !== value) {
    setSeenValue(value);
    setSaved(null);
    setStatus("idle");
  }
  const current = saved ?? value;
  const hasText = Boolean(htmlToPlainText(current));

  const wrapperRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The latest unsaved HTML; null when the editor holds nothing newer than the server.
  const pendingRef = useRef<string | null>(null);
  const valueRef = useRef(current);

  function clearTimer() {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }

  useEffect(() => {
    valueRef.current = current;
  }, [current]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function flush(): Promise<boolean> {
    clearTimer();
    const edited = pendingRef.current;
    pendingRef.current = null;
    if (edited === null) return Promise.resolve(true);
    // An optional field with no text left is empty, not "<p></p>".
    const html = !required && !htmlToPlainText(edited) ? "" : edited;
    if (html === valueRef.current) return Promise.resolve(true);
    if (required && !htmlToPlainText(html)) {
      pendingRef.current = html;
      setErrorText("Description cannot be empty.");
      setStatus("error");
      return Promise.resolve(false);
    }
    setStatus("saving");
    return onSave(html).then(
      () => {
        setSaved(html);
        setStatus("idle");
        return true;
      },
      () => {
        // Keep the user's text: put it back as pending so the next blur / pause retries.
        pendingRef.current = html;
        setErrorText("Not saved. Click away to retry.");
        setStatus("error");
        return false;
      },
    );
  }

  function handleChange(html: string) {
    pendingRef.current = html;
    setStatus("idle");
    clearTimer();
    timerRef.current = setTimeout(() => void flush(), INLINE_AUTO_SAVE_DELAY_MS);
  }

  function handleBlur(e: React.FocusEvent<HTMLDivElement>) {
    // Moving between the toolbar and the editor stays inside the cell.
    if (wrapperRef.current?.contains(e.relatedTarget as Node | null)) return;
    void flush().then((ok) => {
      if (ok) setEditing(false);
    });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") {
      clearTimer();
      pendingRef.current = null;
      setStatus("idle");
      setEditing(false);
    }
  }

  if (readOnly) {
    return hasText ? <div className="rich-text px-2.5 py-1.5 text-sm" dangerouslySetInnerHTML={{ __html: current }} /> : <p className="px-2.5 py-1.5 text-sm text-muted-foreground">—</p>;
  }

  if (!editing) {
    return (
      <div
        role="button"
        tabIndex={0}
        aria-label={`Edit ${ariaLabel}`}
        onClick={() => setEditing(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter") setEditing(true);
        }}
        className={cn(
          "min-h-9 cursor-text rounded-md border border-transparent px-2.5 py-1.5 text-sm hover:border-input focus-visible:border-ring focus-visible:outline-none",
          status === "error" && "border-destructive",
        )}
      >
        {hasText ? <div className="rich-text" dangerouslySetInnerHTML={{ __html: current }} /> : <span className="text-muted-foreground">{placeholder ?? "—"}</span>}
      </div>
    );
  }

  return (
    <div ref={wrapperRef} onBlur={handleBlur} onKeyDown={handleKeyDown} className="relative" aria-label={ariaLabel}>
      <RichTextEditor
        autoFocus
        initialContent={current}
        placeholder={placeholder}
        onChange={handleChange}
        contentClassName="min-h-9"
        className={cn(status === "error" ? "border-destructive" : "border-amber-300")}
      />
      {status === "saving" && <Loader2 className="absolute right-2 top-2 h-3.5 w-3.5 animate-spin text-muted-foreground" aria-label="Saving" />}
      {status === "error" && <p className="mt-1 text-xs text-destructive">{errorText}</p>}
    </div>
  );
}
