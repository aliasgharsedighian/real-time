import { Eye } from "lucide-react";

export function ChannelViewCount({ count }: { count: number | undefined }) {
  if (count === undefined) return null;
  const total = count.toLocaleString();
  const label = `${total} ${count === 1 ? "view" : "views"}`;
  return (
    <span role="img" aria-label={label} title={label} className="inline-flex items-center gap-1 tabular-nums">
      <Eye aria-hidden="true" className="size-3" />
      {total}
    </span>
  );
}
