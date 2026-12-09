// src/features/dashboard/components/InProcessRequestsSection.tsx
import { Link, useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import SectionHeader from "@/components/common/SectionHeader";
import { ROUTES } from "@/constants/route.constant";
import type { DashboardInspectionRequestObject, InProcessInspectionRequests } from "../dashboard.api";
import { VIEW_ALL_LINK } from "./ActivityTimeline";

const TH = "px-2 py-2 text-left text-xs font-medium text-muted-foreground";

// "Manhole 24 - 2 Unit - Shell plate course 1" — object · qty+unit · location, skipping blanks.
function formatRequestObject(item: DashboardInspectionRequestObject): string {
  const name = item.objectName?.trim() || item.objectType.replace(/_/g, " ");
  const qty = `${item.quantity} ${item.unit?.trim() || "Pcs"}`;
  return [name, qty, item.locationDetail?.trim()].filter(Boolean).join(" - ");
}

// Inspection requests currently being executed. Hidden when there are none.
export default function InProcessRequestsSection({ requests }: { requests: InProcessInspectionRequests | undefined }) {
  const navigate = useNavigate();
  if (!requests || requests.items.length === 0) return null;

  return (
    <section aria-label="Inspection requests in process" className="space-y-3">
      <SectionHeader
        title="Inspection requests in process"
        description={`${requests.total} ${requests.total === 1 ? "request" : "requests"} being executed`}
        action={
          <Link to={ROUTES.INSPECTION_REQUESTS} className={VIEW_ALL_LINK}>
            View all <ChevronRight className="h-3 w-3" />
          </Link>
        }
      />
      <div className="overflow-x-auto border-y">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className={TH}>Request No.</th>
              <th className={TH}>Test type</th>
              <th className={`${TH} hidden md:table-cell`}>Tank</th>
              <th className={`${TH} hidden md:table-cell`}>Object &amp; location</th>
              <th className={`${TH} text-right`}>Requested</th>
            </tr>
          </thead>
          <tbody className="divide-y border-t">
            {requests.items.map((req) => {
              const detailPath = ROUTES.INSPECTION_REQUEST_DETAIL.replace(":id", req.id);
              return (
                <tr key={req.id} className="cursor-pointer transition-colors hover:bg-muted/40" onClick={() => navigate(detailPath)}>
                  <td className="px-2 py-2.5">
                    <Link to={detailPath} onClick={(e) => e.stopPropagation()} className="rounded font-mono text-sm font-semibold hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                      {req.requestNo}
                    </Link>
                    {req.tank && <p className="mt-0.5 font-mono text-xs text-muted-foreground md:hidden">{req.tank.tankNo}</p>}
                  </td>
                  <td className="px-2 py-2.5 text-xs font-medium">{req.testType.replace(/_/g, " ")}</td>
                  <td className="hidden px-2 py-2.5 md:table-cell">
                    {req.tank ? <span className="font-mono text-xs">{req.tank.tankNo}</span> : <span className="text-xs text-muted-foreground">—</span>}
                  </td>
                  <td className="hidden px-2 py-2.5 md:table-cell">
                    {req.items.length > 0 ? (
                      <div className="space-y-0.5">
                        {req.items.map((item) => (
                          <p key={item.id} className="line-clamp-1 text-xs text-muted-foreground">
                            {formatRequestObject(item)}
                          </p>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-2 py-2.5 text-right">
                    <span className="whitespace-nowrap text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(req.createdAt), {
                        addSuffix: true,
                      })}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
