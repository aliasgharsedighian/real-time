import { clearNotificationSession } from "@/features/notifications/browser-push";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { Button } from "@/shared/ui/button";
import { revokeSession } from "../api";
import { displayName } from "@/shared/lib/types";
import { useSessionStore } from "../session-store";
import { useSession } from "../session-context";

export default function UserButton() {
  const { user } = useSession();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const name = displayName(user);
  async function logout() {
    const sessionId = useSessionStore.getState().sessionId;
    if (!sessionId) return;
    setPending(true);
    try {
      await clearNotificationSession().catch(() => {});
      await revokeSession(sessionId);
    } catch {
      toast.info("Signed out on this device. Server sign-out could not be confirmed.");
    } finally {
      setPending(false);
      if (!useSessionStore.getState().sessionId) navigate("/", { replace: true });
    }
  }
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Account"
          className="rounded-full"
        >
          <IdentityAvatar
            avatarId={user?.profile?.avatarId}
            name={name}
            className="size-9"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-3">
        <Link
          to="/dashboard/profile"
          className="mb-3 flex flex-col border-b pb-3"
        >
          <span className="font-semibold">{name}</span>
          <span className="text-sm text-muted-foreground">{user?.email}</span>
          <span className="mt-2 text-sm text-brand">Edit profile</span>
        </Link>
        <Button
          variant="outline"
          className="w-full"
          disabled={pending}
          onClick={() => void logout()}
        >
          Logout
        </Button>
      </PopoverContent>
    </Popover>
  );
}
