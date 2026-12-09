// src/components/common/FilterPills.tsx
import { cn } from "@/lib/utils";

export interface FilterPill<T extends string> {
  value: T;
  label: string;
  /** Number of matching rows, shown after the label when known. */
  count?: number;
}

interface FilterPillsProps<T extends string> {
  pills: FilterPill<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}

// Rounded filter pills with counts — the same look as the Tank Progress status filter on the dashboard.
export default function FilterPills<T extends string>({ pills, value, onChange, ariaLabel, className }: FilterPillsProps<T>) {
  return (
    <div role="group" aria-label={ariaLabel} className={cn("flex flex-wrap gap-1.5", className)}>
      {pills.map((pill) => {
        const active = pill.value === value;
        return (
          <button
            key={pill.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(pill.value)}
            className={cn(
              "rounded-full px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
              active ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70",
            )}
          >
            {pill.label}
            {pill.count !== undefined && <span className="ml-1 tabular-nums opacity-70">{pill.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
