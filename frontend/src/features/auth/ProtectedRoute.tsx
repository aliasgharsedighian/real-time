import { Navigate, Outlet, useLocation, useMatch } from "react-router-dom";
import { completeProfilePath, legacyCompleteProfilePath } from "@/app/dashboard-navigation";
import { useSession } from "./session-context";
import { useSessionStore } from "./session-store";
import { Button } from "@/shared/ui/button";
import { errorMessage, isConnectionError } from "@/shared/lib/api";
import { useConnectionWait } from "@/shared/lib/connection";
import { BrandLoading } from "@/shared/components/BrandLoading";
import { ConnectionStatus } from "@/shared/components/ConnectionStatus";

export function ProtectedRoute() {
  const { user, checking, error, retry } = useSession();
  const waiting = useConnectionWait(error);
  const sessionId = useSessionStore((state) => state.sessionId);
  const location = useLocation();
  const completing = useMatch(completeProfilePath);
  const legacyCompleting = useMatch(legacyCompleteProfilePath);
  if (!sessionId)
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}${location.hash}` }}
      />
    );
  if (checking || (!user && waiting))
    return (
      <>
        <BrandLoading message="Checking your session…" />
        <ConnectionStatus className="fixed bottom-[max(.75rem,env(safe-area-inset-bottom))] left-3" />
      </>
    );
  if (!user || (error && !isConnectionError(error, true)))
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
  if (user.profileComplete === false && !completing && !legacyCompleting) {
    return <Navigate to={completeProfilePath} replace
      state={{ from: `${location.pathname}${location.search}${location.hash}` }} />;
  }
  return <Outlet />;
}
