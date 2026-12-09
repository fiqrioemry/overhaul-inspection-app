// src/components/fields/InlineAutoSaveField.tsx
import { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

// How long an edit waits before it is saved. Typing again inside this window restarts the timer,
// so there is no submit button — the same behaviour as the process status cell.
export const INLINE_AUTO_SAVE_DELAY_MS = 1500;

interface InlineAutoSaveFieldProps {
  /** The value the server holds (already in the shape shown to the user). */
  value: string;
  /** Persist the normalized text. Reject to keep the draft and flag the cell. */
  onSave: (next: string) => Promise<unknown>;
  multiline?: boolean;
  required?: boolean;
  maxLength?: number;
  placeholder?: string;
  ariaLabel: string;
  readOnly?: boolean;
  className?: string;
}

function normalize(text: string, multiline: boolean): string {
  if (!multiline) return text.trim();
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

// Spreadsheet-style text cell: edit in place, it saves by itself shortly after you stop typing
// (or immediately on blur). Escape discards the unsaved edit.
export default function InlineAutoSaveField({ value, onSave, multiline = false, required = false, maxLength, placeholder, ariaLabel, readOnly = false, className }: InlineAutoSaveFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "saving" | "error">("idle");
  // When the server value changes (our save landed, or someone else edited) the draft is obsolete.
  // Adjusting state during render is React's pattern for resetting on a prop change.
  const [seenValue, setSeenValue] = useState(value);
  if (seenValue !== value) {
    setSeenValue(value);
    setDraft(null);
    setStatus("idle");
  }

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The timer fires later than the render that scheduled it; read the live value from a ref.
  const valueRef = useRef(value);

  function clearTimer() {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }

  useEffect(() => {
    valueRef.current = value;
    // A pending save was made against a value that is gone — never overwrite a newer one with it.
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, [value]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  function save(text: string) {
    timerRef.current = null;
    const next = normalize(text, multiline);
    if (next === valueRef.current) return; // nothing changed
    if (required && !next) {
      setStatus("error");
      return;
    }
    setStatus("saving");
    onSave(next).then(
      // On success the draft stays shown until the refetched row carries it (no flicker back).
      () => setStatus("idle"),
      () => setStatus("error"),
    );
  }

  function handleChange(text: string) {
    setDraft(text);
    setStatus("idle");
    clearTimer();
    if (normalize(text, multiline) === valueRef.current) return;
    timerRef.current = setTimeout(() => save(text), INLINE_AUTO_SAVE_DELAY_MS);
  }

  function handleBlur() {
    if (!timerRef.current || draft === null) return;
    clearTimer();
    save(draft);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (e.key === "Escape") {
      clearTimer();
      setDraft(null);
      setStatus("idle");
      e.currentTarget.blur();
    } else if (e.key === "Enter" && (!multiline || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      e.currentTarget.blur();
    }
  }

  if (readOnly) {
    return <p className={cn("whitespace-pre-line px-2.5 py-1.5 text-sm", !value && "text-muted-foreground", className)}>{value || "—"}</p>;
  }

  const shown = draft ?? value;
  const dirty = draft !== null && normalize(draft, multiline) !== value;
  const isSaving = status === "saving";
  const fieldClass = cn(
    "border-transparent bg-transparent shadow-none hover:border-input",
    dirty && !isSaving && status !== "error" && "border-amber-300 bg-amber-50/60 dark:bg-amber-900/10",
    className,
  );
  const common = {
    value: shown,
    placeholder,
    maxLength,
    disabled: isSaving,
    "aria-label": ariaLabel,
    "aria-invalid": status === "error" || undefined,
    onBlur: handleBlur,
    onKeyDown: handleKeyDown,
  };

  return (
    <div className="relative">
      {multiline ? (
        <Textarea {...common} rows={1} className={cn("min-h-9 resize-none py-1.5 pr-7", fieldClass)} onChange={(e) => handleChange(e.target.value)} />
      ) : (
        <Input {...common} className={cn("h-9 pr-7", fieldClass)} onChange={(e) => handleChange(e.target.value)} />
      )}
      {isSaving && <Loader2 className="absolute right-2 top-2.5 h-3.5 w-3.5 animate-spin text-muted-foreground" aria-label="Saving" />}
    </div>
  );
}
