// src/features/users/components/AuditLogDetails.tsx
import { Badge } from "@/components/ui/badge";
import { describeAuditEntry } from "../audit-log.format";
import type { UserActivityLogItem } from "../users.api";

interface AuditLogDetailsProps {
  log: UserActivityLogItem;
  // The user whose audit log is open: an entry kept under someone else names that user.
  pageUserId: string;
}

// Keys that only identify who acted; the "Performed by" column already shows that by name.
const HIDDEN_METADATA_KEYS = new Set(["actorUserId"]);

function RawMetadata({ metadata }: { metadata: UserActivityLogItem["metadata"] }) {
  const entries = Object.entries(metadata ?? {}).filter(([key]) => !HIDDEN_METADATA_KEYS.has(key));
  if (entries.length === 0) return <span className="text-muted-foreground">—</span>;

  return (
    <div className="flex max-w-md flex-wrap gap-1">
      {entries.map(([key, value]) => {
        const text = `${key}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`;
        return (
          <Badge key={key} variant="outline" title={text} className="max-w-full text-xs font-normal">
            <span className="truncate">{text}</span>
          </Badge>
        );
      })}
    </div>
  );
}

export default function AuditLogDetails({ log, pageUserId }: AuditLogDetailsProps) {
  const lines = describeAuditEntry(log);
  const aboutOtherUser = log.user && log.user.id !== pageUserId;

  return (
    <div className="space-y-1">
      {aboutOtherUser && (
        <p className="text-xs text-muted-foreground">
          User: <span className="font-medium text-foreground">{log.user!.name}</span> ({log.user!.email})
        </p>
      )}
      {lines ? (
        <ul className="space-y-0.5 text-sm">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : (
        <RawMetadata metadata={log.metadata} />
      )}
    </div>
  );
}
