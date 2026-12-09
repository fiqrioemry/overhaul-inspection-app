// src/components/common/SheetTabs.tsx
import { useRef } from "react";
import { cn } from "@/lib/utils";

export interface SheetTab<T extends string> {
  value: T;
  label: string;
}

interface SheetTabsProps<T extends string> {
  tabs: SheetTab<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  /** id of the element the tabs control (the grid below them), for assistive tech. */
  controls?: string;
  className?: string;
}

// Spreadsheet-style sheet tabs: a strip above the grid, the active "sheet" lifted to the grid's
// background (it covers the strip's bottom border) with an accent line on top. Arrow keys / Home / End move between tabs.
export default function SheetTabs<T extends string>({ tabs, value, onChange, ariaLabel, controls, className }: SheetTabsProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  function handleKeyDown(e: React.KeyboardEvent, index: number) {
    const last = tabs.length - 1;
    const targets: Record<string, number> = {
      ArrowRight: index === last ? 0 : index + 1,
      ArrowLeft: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    const next = targets[e.key];
    if (next === undefined) return;
    e.preventDefault();
    onChange(tabs[next].value);
    refs.current[next]?.focus();
  }

  return (
    <div role="tablist" aria-label={ariaLabel} className={cn("flex items-end gap-px overflow-x-auto border-b bg-muted/50 px-2 pt-1.5", className)}>
      {tabs.map((tab, index) => {
        const active = tab.value === value;
        return (
          <button
            key={tab.value}
            ref={(el) => {
              refs.current[index] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={controls}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.value)}
            onKeyDown={(e) => handleKeyDown(e, index)}
            className={cn(
              "-mb-px whitespace-nowrap rounded-t-md border-x border-t px-4 py-1.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-ring",
              active ? "border-t-2 border-t-primary border-x-border bg-background font-semibold text-foreground" : "border-transparent text-muted-foreground hover:bg-background/60 hover:text-foreground",
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
