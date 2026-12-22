// src/features/auth/components/SessionsTab.tsx
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { format, formatDistanceToNow } from "date-fns";
import { Laptop, LogOut, Monitor, Smartphone, Tablet, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import ConfirmDialog from "@/components/common/ConfirmDialog";
import EmptyState from "@/components/common/EmptyState";
import ErrorState from "@/components/common/ErrorState";

import { useDeleteSession, useRevokeAllSessions, useSessions } from "@/features/auth/auth.query";
import type { Session } from "@/features/auth/auth.api";
import { parseUserAgent } from "@/features/auth/utils/user-agent";
import type { DeviceKind } from "@/features/auth/utils/user-agent";
import { ROUTES } from "@/constants/route.constant";

const DEVICE_ICONS: Record<DeviceKind, typeof Laptop> = { desktop: Monitor, mobile: Smartphone, tablet: Tablet };

function toDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function SessionRow({ session, onRevoke }: { session: Session; onRevoke: (session: Session) => void }) {
  const { label, device } = parseUserAgent(session.userAgent);
  const Icon = DEVICE_ICONS[device];
  const loginAt = toDate(session.loginAt);
  const expiresAt = toDate(session.expiresAt);

  return (
    <li className="flex items-center gap-4 px-6 py-4">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">
        <Icon className="size-5 text-muted-foreground" aria-hidden />
      </div>

      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium">{label}</p>
          {session.isCurrent && <Badge variant="secondary">This device</Badge>}
        </div>
        <p className="truncate text-xs text-muted-foreground">
          {session.ipAddress ?? "Unknown IP"}
          {loginAt && (
            <>
              {" · "}
              <span title={format(loginAt, "PPp")}>Signed in {formatDistanceToNow(loginAt, { addSuffix: true })}</span>
            </>
          )}
        </p>
        {expiresAt && <p className="truncate text-xs text-muted-foreground">Stays signed in until {format(expiresAt, "PP")} unless used again.</p>}
      </div>

      {!session.isCurrent && (
        <Button variant="ghost" size="sm" className="shrink-0 text-muted-foreground hover:text-destructive" onClick={() => onRevoke(session)}>
          <Trash2 className="mr-1.5 size-4" />
          Sign out
        </Button>
      )}
    </li>
  );
}

export default function SessionsTab() {
  const navigate = useNavigate();
  const { data, isLoading, isError, error, refetch } = useSessions();
  const deleteSession = useDeleteSession();
  const revokeAll = useRevokeAllSessions();
  const [revokeAllOpen, setRevokeAllOpen] = useState(false);
  const [sessionToRevoke, setSessionToRevoke] = useState<Session | null>(null);

  // The session in use goes first so it is always easy to spot; the rest keep the server order.
  const sessions = useMemo(() => [...(data ?? [])].sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent)), [data]);
  const otherCount = sessions.filter((s) => !s.isCurrent).length;

  function handleRevokeOne() {
    if (!sessionToRevoke) return;
    deleteSession.mutate(sessionToRevoke.id, { onSettled: () => setSessionToRevoke(null) });
  }

  function handleRevokeAll() {
    revokeAll.mutate(undefined, { onSuccess: () => navigate(ROUTES.LOGIN, { replace: true }) });
  }

  return (
    <div className="max-w-3xl space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <CardTitle>Active Sessions</CardTitle>
            <CardDescription>
              {isLoading ? "Devices and browsers where your account is signed in." : `${sessions.length} ${sessions.length === 1 ? "device is" : "devices are"} signed in to your account.`} If you don&apos;t recognise one, sign it out and change your password.
            </CardDescription>
          </div>
          <Button variant="destructive" size="sm" className="shrink-0" onClick={() => setRevokeAllOpen(true)} disabled={revokeAll.isPending || isLoading || isError}>
            <LogOut className="mr-2 size-4" />
            Sign out everywhere
          </Button>
        </CardHeader>

        <CardContent className="p-0">
          {isLoading ? (
            <ul className="divide-y" aria-busy="true">
              {Array.from({ length: 3 }).map((_, i) => (
                <li key={i} className="flex items-center gap-4 px-6 py-4">
                  <Skeleton className="size-10 shrink-0 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3 w-60" />
                  </div>
                </li>
              ))}
            </ul>
          ) : isError ? (
            <ErrorState message={(error as { message?: string } | null)?.message ?? "We couldn't load your sessions."} onRetry={() => refetch()} />
          ) : sessions.length === 0 ? (
            <EmptyState title="No active sessions" description="There are no signed-in devices to show." />
          ) : (
            <ul className="divide-y">
              {sessions.map((session) => (
                <SessionRow key={session.id} session={session} onRevoke={setSessionToRevoke} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={sessionToRevoke !== null}
        onOpenChange={(open) => !open && !deleteSession.isPending && setSessionToRevoke(null)}
        title="Sign out this device?"
        description={`${sessionToRevoke ? parseUserAgent(sessionToRevoke.userAgent).label : "This device"} will be signed out and must sign in again to continue.`}
        confirmLabel="Sign out device"
        variant="destructive"
        onConfirm={handleRevokeOne}
        loading={deleteSession.isPending}
      />

      <ConfirmDialog
        open={revokeAllOpen}
        onOpenChange={setRevokeAllOpen}
        title="Sign out everywhere?"
        description={otherCount > 0 ? `This signs you out of this device and ${otherCount} other ${otherCount === 1 ? "device" : "devices"}. You will be taken to the login page.` : "This signs you out of this device. You will be taken to the login page."}
        confirmLabel="Sign out everywhere"
        variant="destructive"
        onConfirm={handleRevokeAll}
        loading={revokeAll.isPending}
      />
    </div>
  );
}
