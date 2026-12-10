import { Navigate, Outlet, useLocation, useMatch } from "react-router-dom";
import { useSession } from "./session-context";
import { useSessionStore } from "./session-store";
import { Button } from "@/shared/ui/button";
import { errorMessage } from "@/shared/lib/api";
import { BrandLoading } from "@/shared/components/BrandLoading";

export function ProtectedRoute() {
  const { user, checking, error, retry } = useSession();
  const sessionId = useSessionStore((state) => state.sessionId);
  const location = useLocation();
  const completing = useMatch("/dashboard/complete-profile");
  if (!sessionId)
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}${location.hash}` }}
      />
    );
  if (checking)
    return (
      <BrandLoading message="Checking your session…" />
    );
  if (error || !user)
    return (
      <div className="grid min-h-dvh place-items-center p-6">
        <div className="space-y-4 text-center">
          <p role="alert">{errorMessage(error)}</p>
          <Button onClick={retry}>Try again</Button>
          <Button
            variant="outline"
            onClick={() => useSessionStore.getState().clear()}
          >
            Sign in again
          </Button>
        </div>
      </div>
    );
  if (user.profileComplete === false && !completing) {
    return <Navigate to="/dashboard/complete-profile" replace
      state={{ from: `${location.pathname}${location.search}${location.hash}` }} />;
  }
  return <Outlet />;
}
