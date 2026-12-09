import { ConversationPreview } from "./ConversationPreview";
import { useHorizontalSwipe } from "../hooks/use-horizontal-swipe";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  Bell,
  BellOff,
  Eye,
  MoreHorizontal,
  MoreVertical,
  Pin,
  PinOff,
  Trash2,
  UserRound,
} from "lucide-react";
import { useMatch } from "react-router-dom";
import { useDashboardNavigate } from "@/app/dashboard-navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { DeleteOptions } from "./DeleteOptions";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { chatTitle, deletedPeer } from "../chat-identity";
import { Button } from "@/shared/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { errorMessage } from "@/shared/lib/api";
import { useSessionStore } from "@/features/auth/session-store";
import { chatKeys, deleteChat, muteChat, setChatPin } from "../api";
import { useChatList } from "../hooks/use-chat-list";
import { useSession } from "@/features/auth/session-context";
import type { Chat, ChatDetails, History } from "../types";

export interface MenuAction {
  label: string;
  icon: ReactNode;
  run: () => void;
  destructive?: boolean;
  disabled?: boolean;
}
export function ActionMenu({
  position,
  actions,
  onClose,
  footer,
  header,
  headerOnly = false,
}: {
  position: { x: number; y: number };
  actions: MenuAction[];
  onClose: () => void;
  footer?: ReactNode;
  header?: ReactNode;
  headerOnly?: boolean;
}) {
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const element = menu.current;
    element?.querySelector<HTMLButtonElement>("button:enabled")?.focus({ preventScroll: true });
    return () => {
      // Reply/Edit may already have moved focus to the composer synchronously.
      // Restore the trigger only when dismissal leaves focus in the menu/body.
      const active = document.activeElement;
      if (
        previous?.isConnected &&
        (active === document.body || element?.contains(active))
      )
        previous.focus({ preventScroll: true });
    };
  }, []);
  const width = header ? Math.min(352, window.innerWidth - 16) : 208;
  const height = headerOnly
    ? 288
    : actions.length * 44 + (footer ? 64 : 0) + (header ? 68 : 16);
  return createPortal(
    <div
      data-message-menu
      className="fixed inset-0 z-50"
      onPointerDown={onClose}
      onContextMenu={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div
        ref={menu}
        role="menu"
        aria-label="Chat actions"
        style={{
          width,
          left: Math.max(
            8,
            Math.min(position.x, window.innerWidth - width - 8),
          ),
          top: Math.max(
            8,
            Math.min(position.y, window.innerHeight - height - 8),
          ),
        }}
        className="absolute flex max-h-[calc(100dvh-16px)] flex-col gap-2"
        onPointerDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.defaultPrevented) return;
          if (event.key === "Escape" || event.key === "Tab") {
            if (event.key === "Escape") event.preventDefault();
            onClose();
            return;
          }
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const items = [...(menu.current?.querySelectorAll<HTMLButtonElement>("button:enabled") ?? [])];
            const i = items.indexOf(
              document.activeElement as HTMLButtonElement,
            );
            items[
              (i + (event.key === "ArrowDown" ? 1 : items.length - 1)) %
                items.length
            ]?.focus();
          }
        }}
      >
        {header && <div className="shrink-0">{header}</div>}
        {!headerOnly && (
          <div className="w-52 max-w-full overflow-y-auto rounded-xl border border-border bg-popover p-1.5 shadow-xl">
            {actions.map((action) => (
              <button
                key={action.label}
                role="menuitem"
                disabled={action.disabled}
                type="button"
                className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm hover:bg-muted focus:bg-muted focus:outline-none disabled:opacity-50 ${action.destructive ? "text-destructive" : ""}`}
                onClick={() => {
                  onClose();
                  action.run();
                }}
              >
                {action.icon}
                {action.label}
              </button>
            ))}
            {footer && (
              <div className="mt-1 border-t border-border pt-1">{footer}</div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function useConversationMute(chat: Pick<ChatDetails, "id" | "muted">) {
  const [busy, setBusy] = useState(false);
  const cache = useQueryClient();
  const identity = useSessionStore((state) => state.tokens?.sessionId);

  async function toggleMute() {
    const muted = !chat.muted;
    setBusy(true);
    try {
      await muteChat(chat.id, muted);
      const listKey = chatKeys.list(identity);
      cache.setQueryData<Chat[]>(listKey, (list) =>
        list?.map((item) => item.id === chat.id ? { ...item, muted } : item),
      );
      cache.setQueryData<History>(chatKeys.history(identity, chat.id), (history) =>
        history?.chat ? { ...history, chat: { ...history.chat, muted } } : history,
      );
      await cache.invalidateQueries({ queryKey: listKey });
      return true;
    } catch (error) {
      toast.error(errorMessage(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { busy, toggleMute };
}

export function DeleteConversation({
  chat,
  onClose,
  onDeleted,
}: {
  chat: ChatDetails;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const cache = useQueryClient();
  const navigate = useDashboardNavigate();
  const openChat = useMatch("/dashboard/websocket/:chatId");
  const name = chatTitle(chat);
  const canDeleteForEveryone = !chat.isGroup || chat.myRole === "OWNER";

  return (
    <DeleteOptions
      variant="chat"
      title={chat.channelVisibility ? "Delete channel" : chat.isGroup ? "Delete group chat" : "Delete chat"}
      description={
        <>Delete your conversation with <strong>{name}</strong>?</>
      }
      avatar={
        <IdentityAvatar
          name={name}
          deleted={deletedPeer(chat)}
          avatarId={chat.isGroup ? chat.avatarId : chat.participants[0]?.user.profile?.avatarId}
          className="size-16"
        />
      }
      everyoneLabel={canDeleteForEveryone
        ? chat.isGroup ? "Delete for everyone" : `Delete for me and ${name}`
        : undefined}
      onClose={onClose}
      onConfirm={async (scope) => {
        await deleteChat(chat.id, scope);
        cache.removeQueries({
          queryKey: ["messages"],
          predicate: (query) => query.queryKey[2] === chat.id,
        });
        await cache.invalidateQueries({ queryKey: ["chats"] });
        for (const key of Object.keys(sessionStorage))
          if (key.startsWith("beam-draft:") && key.endsWith(`:${chat.id}`))
            sessionStorage.removeItem(key);
        onDeleted?.();
        if (openChat?.params.chatId === String(chat.id))
          navigate("/dashboard");
      }}
    />
  );
}

export function ChatHeaderActions({
  chat,
  infoLabel,
  allowDelete = true,
  onViewProfile,
}: {
  chat: ChatDetails;
  infoLabel: string;
  allowDelete?: boolean;
  onViewProfile: () => void;
}) {
  const { user } = useSession();
  const chats = useChatList();
  const listedChat = chats.data?.find((item) => item.id === chat.id);
  const membership = chat.participants.find((member) => member.userId === user?.id);
  const muted = listedChat?.muted ?? chat.muted ?? membership?.muted;
  const { busy, toggleMute } = useConversationMute({ id: chat.id, muted });
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const openingDialog = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);

  function showDialog(show: () => void) {
    openingDialog.current = true;
    setOpen(false);
    show();
  }

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            ref={trigger}
            variant="ghost"
            size="icon"
            className="size-11"
            aria-label="Chat actions"
          >
            <MoreVertical />
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="end"
          aria-label="Chat actions"
          className="w-48 rounded-xl p-1.5"
          onCloseAutoFocus={(event) => {
            if (openingDialog.current) event.preventDefault();
            openingDialog.current = false;
          }}
        >
          {allowDelete && (
            <Button
              variant="ghost"
              className="h-11 w-full justify-start text-destructive hover:text-destructive"
              onClick={() => showDialog(() => setConfirm(true))}
            >
              <Trash2 />
              Delete chat
            </Button>
          )}
          <Button
            variant="ghost"
            className="h-11 w-full justify-start"
            disabled={busy || muted === undefined}
            onClick={() => {
              setOpen(false);
              void toggleMute();
            }}
          >
            {muted ? <Bell /> : <BellOff />}
            {muted ? "Unmute chat" : "Mute chat"}
          </Button>
          <Button
            variant="ghost"
            className="h-11 w-full justify-start"
            onClick={() => showDialog(onViewProfile)}
          >
            <UserRound />
            {infoLabel}
          </Button>
        </PopoverContent>
      </Popover>
      {confirm && (
        <DeleteConversation
          chat={{
            ...chat,
            myRole: listedChat?.myRole ?? chat.myRole ?? membership?.role,
          }}
          onClose={() => {
            setConfirm(false);
            trigger.current?.focus({ preventScroll: true });
          }}
        />
      )}
    </>
  );
}

export function ConversationActions({
  chat,
  children,
}: {
  chat: Chat;
  children: ReactNode;
}) {
  const [position, setPosition] = useState<{ x: number; y: number }>();
  const [preview, setPreview] = useState<"touch" | "menu">();
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const start = useRef<{ x: number; y: number } | undefined>(undefined);
  const held = useRef(false);
  function cancelHold() {
    clearTimeout(hold.current);
    start.current = undefined;
  }
  useEffect(() => cancelHold, []);
  const [swiped, setSwiped] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const { busy, toggleMute } = useConversationMute(chat);
  const canDelete = !chat.savedOwnerId;
  const cache = useQueryClient();
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  const pin = useMutation({
    mutationFn: () => setChatPin(chat.id, !chat.pinnedAt),
    onSuccess: () => cache.invalidateQueries({ queryKey: chatKeys.list(identity) }),
    onError: (error) => toast.error(errorMessage(error)),
  });
  const pinLabel = chat.pinnedAt ? "Unpin chat" : "Pin chat";
  const PinIcon = chat.pinnedAt ? PinOff : Pin;
  const swipe = useHorizontalSwipe({
    restingOffset: swiped ? -(canDelete ? 144 : 76) : 0,
    minOffset: -(canDelete ? 144 : 76),
    maxOffset: 0,
    threshold: 45,
    enabled: canDelete && !position && !confirm && !preview,
    onCommit: (direction) => setSwiped(direction === "left"),
  });
  async function toggleRowMute() {
    if (await toggleMute()) setSwiped(false);
  }
  return (
    <>
      <div
        className="relative overflow-hidden rounded-2xl"
        onContextMenu={(event) => {
          event.preventDefault();
          if (
            (event.nativeEvent as PointerEvent).pointerType === "touch" ||
            start.current ||
            held.current
          )
            return;
          setPosition({ x: event.clientX, y: event.clientY });
        }}
      >
        <div
          aria-hidden={!swiped}
          className={`absolute inset-y-0 right-0 flex items-stretch gap-1 p-1 ${swiped ? "" : "pointer-events-none"}`}
        >
          {canDelete && (
            <>
              <Button
                tabIndex={swiped ? 0 : -1}
                className="h-full w-16 flex-col gap-1 bg-amber-500 text-white hover:bg-amber-600"
                disabled={busy}
                onClick={() => void toggleRowMute()}
              >
                {chat.muted ? <Bell /> : <BellOff />}
                <span className="text-xs">{chat.muted ? "Unmute" : "Mute"}</span>
              </Button>
              <Button
                tabIndex={swiped ? 0 : -1}
                variant="destructive"
                className="h-full w-16 flex-col gap-1"
                onClick={() => setConfirm(true)}
              >
                <Trash2 />
                <span className="text-xs">Delete</span>
              </Button>
            </>
          )}
        </div>
        <div
          className={`relative bg-sidebar [touch-action:pan-y] ${swipe.dragging ? "transition-none" : "transition-transform duration-200 ease-out motion-reduce:transition-none"}`}
          style={{ transform: `translateX(${swipe.offset}px)` }}
          {...swipe.handlers}
          onPointerDown={(event) => {
            swipe.handlers.onPointerDown(event);
            held.current = false;
            cancelHold();
            if (
              event.pointerType !== "touch" ||
              event.isPrimary === false ||
              swiped ||
              position ||
              confirm ||
              preview ||
              (event.target as HTMLElement).closest("button")
            )
              return;
            start.current = { x: event.clientX, y: event.clientY };
            hold.current = setTimeout(() => {
              held.current = true;
              setPreview("touch");
            }, 500);
          }}
          onPointerMove={(event) => {
            swipe.handlers.onPointerMove(event);
            if (
              start.current &&
              Math.hypot(
                event.clientX - start.current.x,
                event.clientY - start.current.y,
              ) > 8
            )
              cancelHold();
          }}
          onPointerUp={(event) => {
            cancelHold();
            swipe.handlers.onPointerUp(event);
          }}
          onPointerCancel={(event) => {
            cancelHold();
            swipe.handlers.onPointerCancel(event);
          }}
          onLostPointerCapture={(event) => {
            cancelHold();
            swipe.handlers.onLostPointerCapture(event);
          }}
          onClickCapture={(event) => {
            if (held.current || swipe.suppressClick.current || swiped) {
              event.preventDefault();
              event.stopPropagation();
              if (!swipe.suppressClick.current) setSwiped(false);
            }
          }}
        >
          {children}
          <button
            type="button"
            aria-label="Conversation actions"
            className="absolute right-2 bottom-3 rounded p-1 text-muted-foreground hover:bg-muted"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              const box = event.currentTarget.getBoundingClientRect();
              setPosition({ x: box.left, y: box.bottom });
            }}
          >
            <MoreHorizontal className="size-4" />
          </button>
        </div>
        {position && (
          <ActionMenu
            position={position}
            onClose={() => setPosition(undefined)}
            actions={[
              {
                label: "Preview message",
                icon: <Eye className="size-4" />,
                run: () => setPreview("menu"),
              },
              {
                label: pinLabel,
                icon: <PinIcon className="size-4" />,
                disabled: pin.isPending,
                run: () => pin.mutate(),
              },
              ...(canDelete
                ? [
                    {
                      label: chat.muted ? "Unmute notifications" : "Mute notifications",
                      icon: <BellOff className="size-4" />,
                      run: () => void toggleRowMute(),
                    },
                    {
                      label: chat.channelVisibility ? "Delete channel" : chat.isGroup ? "Delete group" : "Delete chat",
                      icon: <Trash2 className="size-4" />,
                      destructive: true,
                      run: () => setConfirm(true),
                    },
                  ]
                : []),
            ]}
          />
        )}
        {confirm && (
          <DeleteConversation chat={chat} onClose={() => setConfirm(false)} />
        )}
      </div>
      {preview && (
        <ConversationPreview
          chat={chat}
          onClose={() => setPreview(undefined)}
          actions={
            preview === "touch" ? (
              <>
                <Button
                  variant="ghost"
                  className="w-full justify-start"
                  disabled={pin.isPending}
                  onClick={() => {
                    setPreview(undefined);
                    pin.mutate();
                  }}
                >
                  <PinIcon />
                  {pinLabel}
                </Button>
                {canDelete && (
                  <>
                    <Button
                      variant="ghost"
                      className="w-full justify-start"
                      disabled={busy}
                      onClick={() => void toggleRowMute()}
                    >
                      {chat.muted ? <Bell /> : <BellOff />}
                      {chat.muted ? "Unmute" : "Mute"}
                    </Button>
                    <Button
                      variant="ghost"
                      className="w-full justify-start text-destructive"
                      onClick={() => {
                        setPreview(undefined);
                        setConfirm(true);
                      }}
                    >
                      <Trash2 />
                      Delete
                    </Button>
                  </>
                )}
              </>
            ) : undefined
          }
        />
      )}
    </>
  );
}
