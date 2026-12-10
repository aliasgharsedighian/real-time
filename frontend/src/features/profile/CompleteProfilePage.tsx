import { useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { dashboardProfile, useDashboardNavigate } from "@/app/dashboard-navigation";
import { useQueryClient } from "@tanstack/react-query";
import { revokeSession } from "@/features/auth/api";
import { useSession } from "@/features/auth/session-context";
import { useSessionStore } from "@/features/auth/session-store";
import { chatDestination } from "@/features/auth/phone-flow";
import { Brand } from "@/shared/components/Brand";
import type { ApiResponse, User } from "@/shared/lib/types";
import { api, errorMessage, unwrap } from "@/shared/lib/api";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

export default function CompleteProfilePage() {
  const { user } = useSession();
  const identity = useSessionStore((state) => state.sessionId);
  const location = useLocation();
  const navigate = useNavigate();
  const navigateDashboard = useDashboardNavigate();
  const cache = useQueryClient();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || !identity) return;
    const values = new FormData(event.currentTarget);
    const firstname = String(values.get("firstname")).trim();
    const lastname = String(values.get("lastname")).trim();
    if (!firstname || !lastname) {
      setError("Enter your first and last names.");
      return;
    }
    setError("");
    setPending(true);
    try {
      const response = await api.put<ApiResponse<User>>("auth/profile/details", {
        firstname,
        lastname,
        username: String(values.get("username")),
        birthDate: values.get("birthDate") || null,
        bio: values.get("bio") || null,
      }, { _sessionIdentity: identity });
      if (identity !== useSessionStore.getState().sessionId) return;
      const updated = unwrap(response.data);
      cache.setQueryData(["session", identity], updated);
      void cache.invalidateQueries({ queryKey: ["chats", identity] });
      if (!active.current) return;
      if (user?.profileComplete) void navigateDashboard(dashboardProfile);
      else void navigate(chatDestination(location.state?.from), { replace: true });
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="brand-scene flex-1 p-4 py-8 sm:p-8">
      <section className="brand-panel mx-auto max-w-lg rounded-3xl p-6 sm:p-8">
        {!user?.profileComplete && (
          <>
            <Brand className="mb-5 w-40" />
            <h1 className="mb-6 text-2xl font-semibold">Complete your profile</h1>
          </>
        )}
        <form className="grid gap-5" onSubmit={(event) => void submit(event)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="complete-firstname">First name</Label>
              <Input id="complete-firstname" name="firstname" autoComplete="given-name"
                defaultValue={user?.profile?.firstname ?? ""} maxLength={80} required readOnly={pending} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="complete-lastname">Last name</Label>
              <Input id="complete-lastname" name="lastname" autoComplete="family-name"
                defaultValue={user?.profile?.lastname ?? ""} maxLength={80} required readOnly={pending} />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="complete-username">Username</Label>
            <Input id="complete-username" name="username" autoComplete="username" autoCapitalize="none"
              spellCheck={false} minLength={3} maxLength={32} pattern="[A-Za-z0-9_]{3,32}"
              defaultValue={user?.username ?? ""} aria-describedby="complete-username-help" required readOnly={pending} />
            <p id="complete-username-help" className="text-sm text-muted-foreground">Use 3–32 letters, numbers, or underscores.</p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="complete-birth">Date of birth (optional)</Label>
            <Input id="complete-birth" name="birthDate" type="date" autoComplete="bday"
              max={new Date().toISOString().slice(0, 10)} defaultValue={user?.profile?.birthDate?.slice(0, 10)}
              readOnly={pending} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="complete-bio">Bio (optional)</Label>
            <textarea id="complete-bio" name="bio" maxLength={500} rows={3}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
              defaultValue={user?.profile?.bio ?? ""} readOnly={pending} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="min-h-11" disabled={pending}>{pending ? "Saving…" : "Save profile"}</Button>
        </form>
        {!user?.profileComplete && (
          <Button type="button" className="mt-3" variant="ghost" disabled={pending}
            onClick={() => { if (identity) void revokeSession(identity).catch(() => {}); }}>
            Sign out
          </Button>
        )}
      </section>
    </div>
  );
}
