import { useState } from "react";
import { useDashboardNavigate } from "@/app/dashboard-navigation";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Image,
  Video,
  Mic,
  Music2,
  Link as LinkIcon,
  ChevronRight,
} from "lucide-react";
import { useSessionStore } from "@/features/auth/session-store";
import { Media } from "@/features/uploads/Media";
import { MessagePhotos, PhotoGallery } from "@/features/uploads/PhotoGallery";
import type { MediaFile } from "@/features/uploads/api";
import { Button } from "@/shared/ui/button";
import { errorMessage } from "@/shared/lib/api";
import { formatMessageTime } from "@/shared/lib/date";
import { MusicMessage } from "./MusicPlayback";
import { getSharedContent, type SharedKind } from "../api";
import type { Message, PhotoMessageAction } from "../types";

const categories = [
  { kind: "IMAGE", label: "Photos", icon: Image },
  { kind: "VIDEO", label: "Videos", icon: Video },
  { kind: "LINK", label: "Link messages", icon: LinkIcon },
  { kind: "AUDIO", label: "Voice messages", icon: Mic },
  { kind: "MUSIC", label: "Music", icon: Music2 },
] as const;
export function SharedContentSection({
  chatId,
  onClose,
  canReply = true,
}: {
  chatId: number;
  onClose: () => void;
  canReply?: boolean;
}) {
  const navigate = useDashboardNavigate();
  const identity = useSessionStore((s) => s.tokens?.sessionId);
  const [kind, setKind] = useState<SharedKind>();
  const counts = useQuery({
    queryKey: ["shared-content", identity, chatId, "counts"],
    queryFn: ({ signal }) =>
      getSharedContent(chatId, undefined, undefined, signal),
  });
  return (
    <section
      aria-label="Shared content"
      className="border-y border-border py-3"
    >
      {kind ? (
        <>
          <Button variant="ghost" onClick={() => setKind(undefined)}>
            <ArrowLeft />
            Shared content
          </Button>
          <SharedItems
            key={kind}
            chatId={chatId}
            kind={kind}
            canReply={canReply}
            onPhotoAction={(photoAction) => {
              onClose();
              navigate(`/dashboard/websocket/${chatId}`, { state: { photoAction } });
            }}
          />
        </>
      ) : (
        <>
          {counts.isPending && (
            <p role="status" className="p-3 text-sm text-muted-foreground">
              Loading shared content…
            </p>
          )}
          {counts.isError && (
            <div role="alert" className="p-3 text-sm">
              {errorMessage(counts.error)}
              <Button variant="link" onClick={() => void counts.refetch()}>
                Retry shared content
              </Button>
            </div>
          )}
          {counts.data &&
            categories.map(({ kind, label, icon: Icon }) => (
              <button
                key={kind}
                type="button"
                className="flex min-h-12 w-full items-center gap-4 rounded-xl px-3 text-left text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => setKind(kind)}
              >
                <Icon className="size-5 text-muted-foreground" />
                <span className="flex-1">{label}</span>
                <span className="text-muted-foreground">
                  {counts.data.counts[kind] ?? 0}
                </span>
                <ChevronRight className="size-4 text-muted-foreground" />
              </button>
            ))}
        </>
      )}
    </section>
  );
}
function SharedItems({
  chatId,
  kind,
  canReply,
  onPhotoAction,
}: {
  chatId: number;
  kind: SharedKind;
  canReply: boolean;
  onPhotoAction: (action: PhotoMessageAction) => void;
}) {
  const identity = useSessionStore((s) => s.tokens?.sessionId);
  const result = useInfiniteQuery({
    queryKey: ["shared-content", identity, chatId, kind],
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam, signal }) =>
      getSharedContent(chatId, kind, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const messages = result.data?.pages.flatMap((page) => page.messages) ?? [];
  const [gallery, setGallery] = useState<{
    message: Message;
    photos: MediaFile[];
    index: number;
    trigger: HTMLButtonElement;
  }>();
  return (
    <div className="space-y-3 pt-3">
      <h3 className="px-3 text-sm font-semibold">
        {categories.find((category) => category.kind === kind)?.label}
      </h3>
      {result.isPending && (
        <p role="status" className="p-3 text-sm">
          Loading…
        </p>
      )}
      {result.isError && (
        <div role="alert" className="text-sm">
          {errorMessage(result.error)}
          <Button variant="link" onClick={() => void result.refetch()}>
            Retry
          </Button>
        </div>
      )}
      {result.isSuccess && !messages.length && (
        <p className="p-3 text-sm text-muted-foreground">
          Nothing shared here yet.
        </p>
      )}
      {messages.map((message) => {
        const files =
          message.attachments?.filter((file) => file.kind === kind && !file.expiredAt) ?? [];
        return (
          <article
            key={message.id}
            className="space-y-2 rounded-xl border border-border bg-muted/30 p-3"
          >
            {kind === "LINK" ? (
              [
                ...new Set(
                  message.content.match(/https?:\/\/[^\s<>]+/gi) ?? [],
                ),
              ].map((url) => (
                <a
                  key={url}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="block break-all text-sm text-brand underline"
                >
                  {url}
                </a>
              ))
            ) : kind === "IMAGE" ? (
              <MessagePhotos
                photos={files}
                open={(index, trigger) =>
                  setGallery({ message, photos: files, index, trigger })
                }
              />
            ) : (
              files.map((file) =>
                file.kind === "MUSIC" ? (
                  <MusicMessage key={file.id} file={file} chatId={chatId} />
                ) : (
                  <Media key={file.id} file={file} />
                ),
              )
            )}
            {message.content && kind !== "LINK" && (
              <p dir="auto" className="whitespace-pre-wrap break-words text-sm">
                {message.content}
              </p>
            )}
            <time
              dateTime={message.createdAt}
              className="block text-xs text-muted-foreground"
            >
              {new Date(message.createdAt).toLocaleDateString()} ·{" "}
              {formatMessageTime(message.createdAt)}
            </time>
          </article>
        );
      })}
      {gallery && (
        <PhotoGallery
          photos={gallery.photos}
          initialIndex={gallery.index}
          canReply={canReply}
          trigger={gallery.trigger}
          onClose={() => setGallery(undefined)}
          onAction={(action, file) =>
            onPhotoAction({ action, message: gallery.message, photoId: file.id })
          }
        />
      )}
      {result.hasNextPage && (
        <Button
          variant="outline"
          disabled={result.isFetchingNextPage}
          onClick={() => void result.fetchNextPage()}
        >
          {result.isFetchingNextPage ? "Loading…" : "Load more"}
        </Button>
      )}
    </div>
  );
}
