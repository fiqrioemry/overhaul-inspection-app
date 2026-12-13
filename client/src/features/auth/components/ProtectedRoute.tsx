// src/features/auth/components/ProtectedRoute.tsx
import { Navigate, Outlet } from "react-router-dom";
import { useAuthStore } from "@/stores/auth.store";
import { isAuthRejection, useMe } from "@/features/auth/auth.query";
import AuthLoading from "@/components/common/AuthLoading";
import ErrorState from "@/components/common/ErrorState";

export default function ProtectedRoute() {
  const { isLoading, isError, error, refetch } = useMe();
  const isBootstrapped = useAuthStore((s) => s.isBootstrapped);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  if (isLoading || !isBootstrapped) {
    // The session check kept failing for a reason other than a rejected session (the server is
    // unreachable, e.g. mid-deploy): say so and let the user retry, rather than showing a login.
    if (isError && !isAuthRejection(error)) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background">
          <ErrorState message="Cannot reach the server right now. Your session is kept, please try again in a moment." onRetry={() => void refetch()} />
        </div>
      );
    }
    return <AuthLoading />;
  }

  if (!isAuthenticated) {
    const path = window.location.pathname + window.location.search;
    const redirectTo = encodeURIComponent(path);
    return <Navigate to={`/login?redirectTo=${redirectTo}`} replace />;
  }

  return <Outlet />;
}
