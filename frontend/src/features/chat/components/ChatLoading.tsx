import { Skeleton } from "@/shared/ui/skeleton";

export function ChatListSkeleton() {
  return (
    <div role="status" className="space-y-1">
      <span className="sr-only">Loading chats…</span>
      {["w-3/4", "w-1/2", "w-2/3", "w-3/5"].map((width) => (
        <div key={width} aria-hidden="true" className="flex min-h-[70px] items-center gap-3 px-3 py-2">
          <Skeleton className="size-11 shrink-0 rounded-full motion-reduce:animate-none" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className={`h-3 ${width} motion-reduce:animate-none`} />
            <Skeleton className="h-2.5 w-2/5 motion-reduce:animate-none" />
          </div>
          <Skeleton className="h-2 w-10 self-start rounded-full motion-reduce:animate-none" />
        </div>
      ))}
    </div>
  );
}

export function ChatHeaderSkeleton() {
  return (
    <div aria-hidden="true" className="flex min-w-0 flex-1 items-center gap-3">
      <Skeleton className="size-10 shrink-0 rounded-full motion-reduce:animate-none" />
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-3 w-32 max-w-full motion-reduce:animate-none" />
        <Skeleton className="h-2.5 w-16 max-w-full motion-reduce:animate-none" />
      </div>
    </div>
  );
}

export function ChatMessageSkeleton({ message }: { message: string }) {
  return (
    <div role="status" className="flex items-end gap-2 px-3 py-2 sm:px-6">
      <span className="sr-only">{message}</span>
      <Skeleton aria-hidden="true" className="size-7 shrink-0 rounded-full motion-reduce:animate-none" />
      <Skeleton aria-hidden="true" className="h-10 w-36 max-w-[65%] rounded-2xl motion-reduce:animate-none" />
    </div>
  );
}

const messageShapes = [
  { width: "w-44", sent: true },
  { width: "w-56", sent: false },
  { width: "w-28", sent: false },
  { width: "w-48", sent: true },
  { width: "w-36", sent: false },
  { width: "w-40", sent: true },
];

export function ChatRoomSkeleton() {
  return (
    <div role="status" className="chat-scene flex min-h-0 flex-1 flex-col overflow-hidden">
      <span className="sr-only">Loading messages…</span>
      <div aria-hidden="true" className="flex min-h-0 flex-1 flex-col justify-end gap-4 overflow-hidden px-3 py-4 sm:px-6">
        {messageShapes.map(({ width, sent }) => (
          <div key={width} className={`flex shrink-0 items-end gap-2 ${sent ? "flex-row-reverse" : ""}`}>
            <Skeleton className="size-7 shrink-0 rounded-full motion-reduce:animate-none" />
            <Skeleton className={`h-13 max-w-[65%] rounded-2xl motion-reduce:animate-none ${width}`} />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="flex shrink-0 items-center gap-2 border-t border-border bg-card/90 p-3 pb-[max(.75rem,var(--chat-safe-bottom,env(safe-area-inset-bottom)))]">
        <Skeleton className="size-11 shrink-0 rounded-full motion-reduce:animate-none" />
        <Skeleton className="h-11 min-w-0 flex-1 rounded-2xl motion-reduce:animate-none" />
        <Skeleton className="size-11 shrink-0 rounded-full motion-reduce:animate-none" />
      </div>
    </div>
  );
}
