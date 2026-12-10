import { Link, Navigate, useLocation } from "react-router-dom";
import { useSession } from "@/features/auth/session-context";
import { PhoneLoginForm } from "@/features/auth/components/PhoneLoginForm";
import { Button } from "@/shared/ui/button";
import { errorMessage } from "@/shared/lib/api";
import { useSessionStore } from "@/features/auth/session-store";
import { Brand } from "@/shared/components/Brand";
import { BrandLoading } from "@/shared/components/BrandLoading";

export default function LoginPage() {
  const { user, checking, error, retry } = useSession();
  const location = useLocation();
  const from: unknown = location.state?.from;
  const destination = typeof from === "string" && /^\/dashboard(?:[/?#]|$)/.test(from)
    ? from
    : "/dashboard";
  if (checking) return <BrandLoading message="Checking your session…" />;
  if (user) return <Navigate to={destination} replace />;
  return (
    <main className="brand-scene grid min-h-dvh place-items-center p-5">
      <div className="brand-panel flex w-full max-w-md flex-col items-center gap-6 rounded-[2rem] p-6 py-10 text-center sm:p-10">
        <Link to="/" aria-label="BatGram home">
          <Brand variant="vertical" className="w-56" />
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">
          Sign in with your phone
        </h1>
        <p className="text-muted-foreground">
          Enter your number to continue to your chats.
        </p>
        {error ? (
          <>
            <p role="alert">{errorMessage(error)}</p>
            <Button onClick={retry}>Try again</Button>
            <Button
              variant="outline"
              onClick={() => useSessionStore.getState().clear()}
            >
              Use another account
            </Button>
          </>
        ) : (
          <PhoneLoginForm />
        )}
      </div>
    </main>
  );
}
