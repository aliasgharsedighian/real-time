import { Ban } from "lucide-react";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { errorMessage } from "@/shared/lib/api";
import { displayName } from "@/shared/lib/types";
import { Button } from "@/shared/ui/button";
import { useBlockedUsers, useBlockUser } from "../hooks/use-blocked-users";

export function BlockedUsersSettings() {
  const users = useBlockedUsers();
  const block = useBlockUser();
  return (
    <section className="brand-panel mx-auto mt-5 max-w-xl rounded-3xl p-6" aria-labelledby="blocked-users-title">
      <h2 id="blocked-users-title" className="flex items-center gap-2 font-semibold">
        <Ban className="size-5 text-brand" /> Blocked users
      </h2>
      {users.isPending && <p className="mt-3 text-sm text-muted-foreground" role="status">Loading blocked users…</p>}
      {users.isError && (
        <div role="alert" className="mt-3 text-sm">
          {errorMessage(users.error)}
          <Button variant="link" onClick={() => void users.refetch()}>Retry</Button>
        </div>
      )}
      {users.data?.length === 0 && <p className="mt-3 text-sm text-muted-foreground">You haven’t blocked anyone.</p>}
      {!!users.data?.length && (
        <ul className="mt-3 divide-y divide-border">
          {users.data.map((user) => {
            const name = displayName(user);
            return (
              <li key={user.id} className="flex items-center gap-3 py-2">
                <IdentityAvatar avatarId={user.profile?.avatarId} name={name} className="size-9" />
                <span dir="auto" className="min-w-0 flex-1 truncate text-sm">{name}</span>
                <Button
                  variant="outline"
                  disabled={block.isPending}
                  aria-label={`Unblock ${name}`}
                  onClick={() => block.mutate({ user, blocked: false })}
                >
                  Unblock
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      {block.isError && <p role="alert" className="mt-3 text-sm text-destructive">{errorMessage(block.error)}</p>}
    </section>
  );
}
