// src/components/common/EmptyState.tsx
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  title?: string;
  description?: string;
  icon?: LucideIcon;
  action?: ReactNode;
  /** Smaller padding and icon, for an empty list inside a page section. */
  compact?: boolean;
}

export default function EmptyState({ title = "No data found", description, icon: Icon = Inbox, action, compact = false }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-4 text-center gap-3", compact ? "py-8" : "py-16")}>
      <Icon className={cn("text-muted-foreground/40", compact ? "size-8" : "size-12")} />
      <div className="space-y-1">
        <p className="text-sm font-medium">{title}</p>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {action && <div>{action}</div>}
    </div>
  );
}
