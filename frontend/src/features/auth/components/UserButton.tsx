import { useState } from "react";
import { DashboardLink } from "@/app/dashboard-navigation";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { Button } from "@/shared/ui/button";
import { displayName } from "@/shared/lib/types";
import { useSession } from "../session-context";

export default function UserButton() {
  const { user } = useSession();
  const [open, setOpen] = useState(false);
  const name = displayName(user);
  return (
    <Popover open={open} onOpenChange={setOpen}>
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
        <DashboardLink
          to="/dashboard/profile"
          className="flex flex-col"
          onClick={() => setOpen(false)}
        >
          <span className="font-semibold">{name}</span>
          <span className="text-sm text-muted-foreground">{user?.username && `@${user.username}`}</span>
          <span className="mt-2 text-sm text-brand">Edit profile</span>
        </DashboardLink>
      </PopoverContent>
    </Popover>
  );
}
