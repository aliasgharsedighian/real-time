import { readLocation } from "../location/coordinates";
import { ReactionPicker } from "./ReactionPicker";
import { useHorizontalSwipe } from "../hooks/use-horizontal-swipe";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  MoreHorizontal,
  Reply,
  Pencil,
  Forward,
  Trash2,
  CheckCircle,
  Copy,
  Pin,
  PinOff,
  Bookmark,
} from "lucide-react";
import { toast } from "sonner";
import { MessageReaders } from "./MessageReaders";
import { ActionMenu } from "./ChatActions";
import { Button } from "@/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { useChatList } from "../hooks/use-chat-list";
import { canPublish, chatTitle, deletedPeer } from "../chat-identity";
import { SavedMessagesAvatar } from "./SavedMessagesAvatar";
import { errorMessage } from "@/shared/lib/api";
import type { Message } from "../types";

export function messageSummary(
  message: Pick<Message, "content" | "attachments">,
) {
  if (message.content) return readLocation(message.content) ? "📍 Location" : message.content;
  const file = message.attachments?.[0];
  switch (file?.kind) {
    case "DOCUMENT":
      return file.title || "File";
    case "MUSIC":
      return file.title || "Music";
    case "AUDIO":
      return "Voice message";
    case "VIDEO":
      return "Video";
    default:
      return "Photo";
  }
}
export function MessageInteraction({
  message,
  own = false,
  canDelete = false,
  showReaders = own,
  selecting = false,
  selected = false,
  onToggle,
  onReply,
  onEdit,
  onDelete,
  onForward,
  onPin,
  animationAction,
  pinned,
  onReact,
  ownReaction,
  children,
}: {
  message: Message;
  own?: boolean;
  canDelete?: boolean;
  showReaders?: boolean;
  selecting?: boolean;
  selected?: boolean;
  onToggle?: () => void;
  onReply?: () => void;
  onEdit?: () => void;
  onDelete?: (anchor: HTMLElement) => void;
  onForward?: () => void;
  onPin?: () => void;
  animationAction?: { label: string; run: () => void };
  pinned?: boolean;
  onReact?: (emoji: string) => void;
  ownReaction?: string;
  children: ReactNode;
}) {
  const [position, setPosition] = useState<{ x: number; y: number }>();
  const [expandedReactions, setExpandedReactions] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const held = useRef(false);
  const bubble = useRef<HTMLDivElement>(null);
  const swipe = useHorizontalSwipe({
    minOffset: -96,
    maxOffset: 0,
    threshold: 64,
    enabled: !!onReply && !selecting && !position,
    onCommit: () => onReply?.(),
  });
  const replyReady = swipe.offset <= -64;
  function cancel() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  return (
    <div
      className={`group relative min-w-0 max-w-full [touch-action:pan-y] select-none rounded-2xl sm:select-text ${selected ? "ring-2 ring-primary bg-primary/10" : ""}`}
      onContextMenu={(event) => {
        event.preventDefault();
        if (!selecting && !swipe.dragging)
          setPosition({ x: event.clientX, y: event.clientY });
      }}
      onPointerDown={(event) => {
        held.current = false;
        swipe.handlers.onPointerDown(event);
        if (
          event.pointerType !== "touch" ||
          selecting ||
          (event.target as HTMLElement).closest("button,a,video,audio")
        )
          return;
        origin.current = { x: event.clientX, y: event.clientY };
        timer.current = setTimeout(() => {
          held.current = true;
          setPosition({ x: event.clientX, y: event.clientY });
        }, 1000);
      }}
      onPointerMove={(event) => {
        swipe.handlers.onPointerMove(event);
        if (
          swipe.suppressClick.current ||
          (origin.current &&
            Math.hypot(
              event.clientX - origin.current.x,
              event.clientY - origin.current.y,
            ) > 10)
        )
          cancel();
      }}
      onPointerUp={(event) => {
        cancel();
        origin.current = null;
        swipe.handlers.onPointerUp(event);
      }}
      onPointerCancel={(event) => {
        cancel();
        origin.current = null;
        swipe.handlers.onPointerCancel(event);
      }}
      onLostPointerCapture={(event) => {
        cancel();
        origin.current = null;
        swipe.handlers.onLostPointerCapture(event);
      }}
      onClickCapture={(event) => {
        if ((event.target as HTMLElement).closest("[data-message-menu]"))
          return;
        if (held.current || swipe.suppressClick.current || selecting) {
          event.preventDefault();
          event.stopPropagation();
          if (!held.current && !swipe.suppressClick.current) onToggle?.();
        }
      }}
    >
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute top-1/2 right-0 grid size-8 -translate-y-1/2 place-items-center rounded-full border ${swipe.dragging ? "transition-none" : "transition-[opacity,scale] duration-200 ease-out motion-reduce:transition-none"} ${replyReady ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-brand"}`}
        style={{
          opacity: Math.min(-swipe.offset / 48, 1),
          scale: replyReady ? "1.1" : "1",
        }}
      >
        <Reply className="size-4" />
      </div>
      <div
        ref={bubble}
        data-swipe-content
        className={
          swipe.dragging
            ? "relative transition-none"
            : "relative transition-transform duration-200 ease-out motion-reduce:transition-none"
        }
        style={{ transform: `translateX(${swipe.offset}px)` }}
      >
        {selecting && (
          <button
            type="button"
            aria-label={`Select message ${message.id}`}
            aria-pressed={selected}
            className="absolute -left-8 top-3 grid size-6 place-items-center rounded-full border border-primary bg-card text-brand"
          >
            {selected && <CheckCircle className="size-5" />}
          </button>
        )}
        {children}
        {!selecting && (
          <button
            type="button"
            aria-label={`Message actions ${message.id}`}
            className="absolute -right-1 -top-3 rounded-full border border-border bg-card p-1 text-muted-foreground opacity-0 focus:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-70"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              setPosition({ x: rect.left, y: rect.bottom });
            }}
          >
            <MoreHorizontal className="size-4" />
          </button>
        )}
      </div>
      {position && (
        <ActionMenu
          position={position}
          onClose={() => {
            setPosition(undefined);
            setExpandedReactions(false);
          }}
          headerOnly={expandedReactions}
          header={
            onReact && (
              <ReactionPicker
                selected={ownReaction}
                expanded={expandedReactions}
                onExpand={() => setExpandedReactions((value) => !value)}
                onPick={(emoji) => {
                  setPosition(undefined);
                  setExpandedReactions(false);
                  onReact(emoji);
                }}
              />
            )
          }
          footer={
            showReaders ? <MessageReaders message={message} /> : undefined
          }
          actions={[
            ...(onReply
              ? [
                  {
                    label: "Reply",
                    icon: <Reply className="size-4" />,
                    run: onReply,
                  },
                ]
              : []),
            ...(own && onEdit
              ? [
                  {
                    label: "Edit",
                    icon: <Pencil className="size-4" />,
                    run: onEdit,
                  },
                ]
              : []),
            ...(message.content && !message.animationId && !message.customAnimationId
              ? [
                  {
                    label: "Copy text",
                    icon: <Copy className="size-4" />,
                    run: () => {
                      void navigator.clipboard
                        .writeText(message.content)
                        .catch(() => toast.error("Could not copy text."));
                    },
                  },
                ]
              : []),
            ...(animationAction
              ? [{ ...animationAction, icon: <Bookmark className="size-4" /> }]
              : []),
            ...(onForward
              ? [
                  {
                    label: "Forward",
                    icon: <Forward className="size-4" />,
                    run: onForward,
                  },
                ]
              : []),
            ...(onPin
              ? [
                  {
                    label: pinned ? "Unpin message" : "Pin message",
                    icon: pinned ? (
                      <PinOff className="size-4" />
                    ) : (
                      <Pin className="size-4" />
                    ),
                    run: onPin,
                  },
                ]
              : []),
            ...(canDelete && onDelete
              ? [
                  {
                    label: "Delete",
                    icon: <Trash2 className="size-4" />,
                    destructive: true,
                    run: () => {
                      if (bubble.current) onDelete(bubble.current);
                    },
                  },
                ]
              : []),
            ...(onToggle
              ? [
                  {
                    label: "Select",
                    icon: <CheckCircle className="size-4" />,
                    run: onToggle,
                  },
                ]
              : []),
          ]}
        />
      )}
    </div>
  );
}

export function ForwardDialog({
  open,
  count,
  onClose,
  onForward,
}: {
  open: boolean;
  count: number;
  onClose: () => void;
  onForward: (id: number) => Promise<void>;
}) {
  const chats = useChatList();
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value && !busy) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            Forward {count} message{count === 1 ? "" : "s"}
          </DialogTitle>
          <DialogDescription>Choose a conversation to forward to.</DialogDescription>
        </DialogHeader>
        <Input
          aria-label="Search forwarding destination"
          placeholder="Search conversations"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="max-h-80 space-y-1 overflow-y-auto">
          {chats.isPending && <p role="status">Loading conversations…</p>}
          {chats.isError && (
            <Button onClick={() => void chats.refetch()}>
              Retry conversations
            </Button>
          )}
          {chats.data
            ?.filter((chat) =>
              !deletedPeer(chat) && canPublish(chat, chat.myRole) && chatTitle(chat)
                .toLocaleLowerCase()
                .includes(query.toLocaleLowerCase()),
            )
            .map((chat) => (
              <Button
                key={chat.id}
                variant="ghost"
                className="w-full justify-start"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onForward(chat.id);
                    onClose();
                  } catch (error) {
                    toast.error(errorMessage(error));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                {chat.savedOwnerId && (
                  <SavedMessagesAvatar className="size-7" />
                )}
                {chatTitle(chat)}
              </Button>
            ))}
          {chats.isSuccess && !chats.data?.length && (
            <p className="text-sm text-muted-foreground">
              Start a conversation to forward messages to it.
            </p>
          )}
        </div>
        {busy && <p role="status">Forwarding…</p>}
      </DialogContent>
    </Dialog>
  );
}
