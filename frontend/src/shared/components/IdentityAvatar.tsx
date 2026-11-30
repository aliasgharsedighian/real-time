import { Ghost } from "lucide-react";
import { useFileUrl } from "@/features/uploads/Media";
import { cn } from "@/shared/lib/utils";

export function IdentityAvatar({
  name,
  avatarId,
  deleted,
  className,
}: {
  name: string;
  avatarId?: string | null;
  deleted?: boolean;
  className?: string;
}) {
  const media = useFileUrl(deleted ? null : avatarId);
  const initials = name
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join("");
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-sm font-semibold uppercase text-brand",
        deleted && "border-orange-400/40 bg-orange-500/15 text-orange-500 dark:text-orange-300",
        className,
      )}
    >
      {deleted ? (
        <Ghost className="size-1/2" />
      ) : media.url ? (
        <img
          src={media.url}
          alt=""
          className="size-full rounded-full object-cover"
        />
      ) : (
        initials || "?"
      )}
    </span>
  );
}
