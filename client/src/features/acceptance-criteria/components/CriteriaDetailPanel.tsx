// src/features/acceptance-criteria/components/CriteriaDetailPanel.tsx
import StatusBadge from "@/components/common/StatusBadge";
import type { AcceptanceCriteria } from "@/features/acceptance-criteria/acceptance-criteria.api";

interface CriteriaDetailPanelProps {
  criteria: AcceptanceCriteria;
}

export default function CriteriaDetailPanel({ criteria }: CriteriaDetailPanelProps) {
  return (
    <div className="grid grid-cols-2 gap-4 text-sm">
      <div>
        <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Code</p>
        <p className="font-mono font-medium">{criteria.code}</p>
      </div>
      <div>
        <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Status</p>
        <StatusBadge status={criteria.status} />
      </div>
      <div>
        <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Acceptance Type</p>
        <p>{criteria.acceptanceType}</p>
      </div>
      <div>
        <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Required</p>
        <p>{criteria.isRequired ? "Yes" : "No"}</p>
      </div>
      {criteria.method && (
        <div>
          <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Method</p>
          <p>{criteria.method}</p>
        </div>
      )}
      {criteria.tools && (
        <div>
          <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Tools</p>
          <p>{criteria.tools}</p>
        </div>
      )}
      {criteria.minValue !== null && (
        <div>
          <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Min Value</p>
          <p>{criteria.minValue} {criteria.unit}</p>
        </div>
      )}
      {criteria.maxValue !== null && (
        <div>
          <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Max Value</p>
          <p>{criteria.maxValue} {criteria.unit}</p>
        </div>
      )}
      {criteria.acceptanceText && (
        <div className="col-span-2">
          <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Acceptance Text</p>
          <p>{criteria.acceptanceText}</p>
        </div>
      )}
      {criteria.description && (
        <div className="col-span-2">
          <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">Description</p>
          <p className="text-muted-foreground">{criteria.description}</p>
        </div>
      )}
    </div>
  );
}
