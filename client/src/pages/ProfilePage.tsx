// src/pages/ProfilePage.tsx
import { useState } from "react";
import { format, formatDistanceToNow } from "date-fns";
import { Laptop, LogOut, Shield, Trash2, User } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import PageHeader from "@/components/common/PageHeader";
import ConfirmDialog from "@/components/common/ConfirmDialog";

import SecurityTab from "@/features/auth/components/SecurityTab";
import ProfileTab from "@/features/auth/components/ProfileTab";
import {
  useSessions,
  useDeleteSession,
  useRevokeAllSessions,
} from "@/features/auth/auth.query";
import { ROUTES } from "@/constants/route.constant";

// ── Sessions tab ──────────────────────────────────────────────────────────────

function parseUserAgent(ua: string | null): string {
  if (!ua) return "Unknown device";
  if (/mobile/i.test(ua)) return "Mobile browser";
  if (/chrome/i.test(ua)) return "Chrome";
  if (/firefox/i.test(ua)) return "Firefox";
  if (/safari/i.test(ua)) return "Safari";
  if (/edge/i.test(ua)) return "Edge";
  return "Browser";
}

function SessionsTab() {
  const navigate = useNavigate();
  const { data: sessions, isLoading } = useSessions();
  const deleteSessionMutation = useDeleteSession();
  const revokeAllMutation = useRevokeAllSessions();
  const [revokeAllOpen, setRevokeAllOpen] = useState(false);

  function handleRevokeAll() {
    revokeAllMutation.mutate(undefined, {
      onSuccess: () => navigate(ROUTES.LOGIN, { replace: true }),
    });
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between gap-4">
          <div>
            <CardTitle>Active Sessions</CardTitle>
            <CardDescription>
              Devices and browsers where your account is currently signed in.
            </CardDescription>
          </div>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => setRevokeAllOpen(true)}
            disabled={revokeAllMutation.isPending}
          >
            <LogOut className="size-4 mr-2" />
            Revoke All
          </Button>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="divide-y">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="px-6 py-4 flex items-center gap-4">
                  <Skeleton className="size-9 rounded-full shrink-0" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-40" />
                    <Skeleton className="h-3 w-60" />
                  </div>
                </div>
              ))}
            </div>
          ) : !sessions?.length ? (
            <div className="py-12 text-center text-muted-foreground">
              <Laptop className="size-8 mx-auto mb-3 opacity-40" />
              <p>No active sessions found</p>
            </div>
          ) : (
            <div className="divide-y">
              {sessions.map((session) => (
                <div key={session.id} className="px-6 py-4 flex items-center gap-4">
                  <div className="size-9 rounded-full bg-muted flex items-center justify-center shrink-0">
                    <Laptop className="size-4 text-muted-foreground" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium">{parseUserAgent(session.userAgent)}</p>
                      {session.isCurrent && (
                        <Badge variant="secondary" className="text-xs">Current</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {session.ipAddress ?? "Unknown IP"} ·{" "}
                      {session.lastUsedAt && !isNaN(new Date(session.lastUsedAt).getTime())
                        ? `Last active ${formatDistanceToNow(new Date(session.lastUsedAt), { addSuffix: true })}`
                        : session.createdAt && !isNaN(new Date(session.createdAt).getTime())
                          ? `Created ${format(new Date(session.createdAt), "PP")}`
                          : "Recently active"}
                    </p>
                  </div>
                  {!session.isCurrent && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-destructive shrink-0"
                      disabled={deleteSessionMutation.isPending}
                      onClick={() => deleteSessionMutation.mutate(session.id)}
                    >
                      <Trash2 className="size-4" />
                      <span className="sr-only">Revoke session</span>
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={revokeAllOpen}
        onOpenChange={setRevokeAllOpen}
        title="Revoke All Sessions"
        description="This will sign you out from all devices including this one. You will be redirected to the login page."
        confirmLabel="Revoke All & Sign Out"
        variant="destructive"
        onConfirm={handleRevokeAll}
        loading={revokeAllMutation.isPending}
      />
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function ProfilePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Profile"
        description="Manage your personal information, password, and active sessions."
      />
      <Separator />

      <Tabs defaultValue="profile" className="space-y-6">
        <TabsList>
          <TabsTrigger value="profile" className="gap-2">
            <User className="size-4" />
            Profile
          </TabsTrigger>
          <TabsTrigger value="security" className="gap-2">
            <Shield className="size-4" />
            Security
          </TabsTrigger>
          <TabsTrigger value="sessions" className="gap-2">
            <Laptop className="size-4" />
            Sessions
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile">
          <ProfileTab />
        </TabsContent>
        <TabsContent value="security">
          <SecurityTab />
        </TabsContent>
        <TabsContent value="sessions">
          <SessionsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
