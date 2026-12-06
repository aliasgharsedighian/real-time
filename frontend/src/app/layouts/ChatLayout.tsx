import { applyReactionUpdate } from "@/features/chat/message-cache";
import { useChatViewport } from "@/shared/hooks/use-chat-viewport";
import { UserInfoDialog } from "@/features/chat/components/UserInfoDialog";
import NotificationProvider from "@/features/notifications/NotificationProvider";
import { Suspense, useEffect, useRef, useState } from "react";
import { Outlet, useMatch } from "react-router-dom";
import { DashboardLink, dashboardHome, useDashboardHistory, useDashboardNavigate } from "@/app/dashboard-navigation";
import { ArrowLeft, Search } from "lucide-react";
import {
  MessageSearchProvider,
  useMessageSearch,
} from "@/features/chat/message-search-context";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { GroupInfoDialog } from "@/features/chat/components/GroupInfoDialog";
import { ChatList } from "@/features/chat/components/ChatList";
import { ChatMenu } from "@/features/chat/components/ChatMenu";
import { getSocket } from "@/features/chat/socket";
import { chatKeys } from "@/features/chat/api";
import type { History, ReactionUpdate } from "@/features/chat/types";
import { useSessionStore } from "@/features/auth/session-store";
import { displayName } from "@/shared/lib/types";
import { ChatHeaderActions } from "@/features/chat/components/ChatActions";
import {
  ChatHeaderSkeleton,
  ChatRoomSkeleton,
} from "@/features/chat/components/ChatLoading";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { Button } from "@/shared/ui/button";
import CallProvider from "@/features/calls/CallProvider";
import { CallButton } from "@/features/calls/CallButton";
import { ChatStatus } from "@/features/chat/components/ChatStatus";
import { SavedMessagesAvatar } from "@/features/chat/components/SavedMessagesAvatar";
import { SharedContentSection } from "@/features/chat/components/SharedContentSection";
import { savedMessagesTitle } from "@/features/chat/chat-identity";
import { isResourceUnavailable } from "@/shared/lib/api";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui/dialog";

import { useSession } from "@/features/auth/session-context";
import {
  VoicePlaybackBar,
  VoicePlaybackProvider,
} from "@/features/chat/components/VoicePlayback";
import { MusicPlaybackBar } from "@/features/chat/components/MusicPlayback";

const roomQueries = new Set([
  "messages",
  "message-readers",
  "pinned-messages",
  "message-search",
  "message-days",
  "shared-content",
  "conversation-preview",
]);

export default function ChatLayout() {
  useDashboardHistory();
  const { user } = useSession();
  const inbox = useMatch("/dashboard");
  const chat = useMatch("/dashboard/websocket/:chatId");
  const activeCall = useMatch("/dashboard/calls/active");
  const realtime = !!(inbox || chat || activeCall);
  const content = <ChatLayoutContent realtime={realtime} />;
  return (
    <NotificationProvider realtime={realtime}>
      <VoicePlaybackProvider key={user?.id}>
        {realtime ? <CallProvider>{content}</CallProvider> : content}
      </VoicePlaybackProvider>
    </NotificationProvider>
  );
}

function ChatLayoutContent({ realtime }: { realtime: boolean }) {
  const viewport = useChatViewport();
  const inbox = useMatch("/dashboard");
  const match = useMatch("/dashboard/websocket/:chatId");
  const chatId = Number(match?.params.chatId);
  const currentChatId = useRef<number>(NaN);
  useEffect(() => {
    currentChatId.current = chatId;
  }, [chatId]);
  const profile = useMatch("/dashboard/profile");
  const devices = useMatch("/dashboard/profile/devices");
  const settings = useMatch("/dashboard/settings");
  const storage = useMatch("/dashboard/settings/storage");
  const subscriptions = useMatch("/dashboard/settings/subscriptions");
  const tickets = useMatch("/dashboard/tickets/:ticketId?");
  const accountTitle = devices ? "Devices" : profile ? "My profile" : storage ? "Storage & Usage Management" : subscriptions ? "Subscriptions" : settings ? "Settings" : tickets ? "Tickets" : undefined;
  const activeCall = useMatch("/dashboard/calls/active");
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  const history = useQuery<History>({
    queryKey: chatKeys.history(identity, chatId),
    queryFn: skipToken,
    enabled: false,
  });
  const cache = useQueryClient();
  const navigate = useDashboardNavigate();
  const chatOpen = !!match;
  useEffect(() => {
    if (!chatOpen) return;
    function closeChat(event: KeyboardEvent) {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat
      ) return;
      event.preventDefault();
      void navigate(dashboardHome);
    }

    // Let dialogs, menus and other focused controls handle Escape first.
    window.addEventListener("keydown", closeChat);
    return () => window.removeEventListener("keydown", closeChat);
  }, [chatOpen, navigate]);
  const room = isResourceUnavailable(history.error) ? undefined : history.data;
  const group = room?.chat?.isGroup ? room.chat : undefined;
  const saved = !!room?.chat?.savedOwnerId;
  const [infoChatId, setInfoChatId] = useState<number>();
  const infoOpen = infoChatId === chatId;
  useEffect(() => setInfoChatId(undefined), [chatId]);
  function setInfoOpen(open: boolean) {
    setInfoChatId(open ? chatId : undefined);
  }
  const participants = room?.users ?? [];
  const peer = participants[0]?.user;
  const deleted = !saved && !group && !!peer?.deletedAt;
  const title = saved
    ? savedMessagesTitle
    : group
      ? group.name || "Group"
      : displayName(peer);
  useEffect(() => {
    if (!realtime) return;
    const socket = getSocket();
    const inboxKey = chatKeys.list(identity);
    let inboxTimer: ReturnType<typeof setTimeout> | undefined;
    const belongsToRoom = (key: readonly unknown[], chatId?: number) =>
      roomQueries.has(String(key[0])) &&
      key[1] === identity &&
      (chatId === undefined || key[2] === chatId);
    const refreshInbox = () => {
      if (inboxTimer !== undefined) return;
      inboxTimer = setTimeout(() => {
        inboxTimer = undefined;
        if (!socket.connected) return;
        if (cache.isFetching({ queryKey: inboxKey })) refreshInbox();
        else void cache.invalidateQueries({ queryKey: inboxKey });
      }, 350);
    };
    const reconnected = () => {
      refreshInbox();
      void cache.invalidateQueries({
        predicate: ({ queryKey }) =>
          belongsToRoom(queryKey) && queryKey[0] !== "messages",
      });
    };
    const disconnected = () => {
      void cache.cancelQueries({ queryKey: inboxKey });
      void cache.invalidateQueries({
        predicate: ({ queryKey }) => belongsToRoom(queryKey),
        refetchType: "none",
      });
    };
    const inboxUpdated = ({ chatId }: { chatId: number }) => {
      refreshInbox();
      if (chatId !== currentChatId.current)
        void cache.invalidateQueries({
          queryKey: chatKeys.history(identity, chatId),
          refetchType: "none",
        });
    };
    const updated = ({ chatId, messageId }: { chatId: number; messageId?: number }) => {
      refreshInbox();
      const historyKey = chatKeys.history(identity, chatId);
      const received = messageId !== undefined && cache
        .getQueryData<History>(historyKey)?.messages.some(({ id }) => id === messageId);
      void cache.invalidateQueries({
        predicate: ({ queryKey }) => belongsToRoom(queryKey, chatId) &&
          (messageId === undefined || !["pinned-messages", "message-readers"].includes(String(queryKey[0]))) &&
          (queryKey[0] !== "messages" || !received),
      });
      if (messageId === undefined)
        void cache.invalidateQueries({ queryKey: ["user-profile", identity] });
    };
    const pinsChanged = ({ chatId }: { chatId: number }) => {
      void cache.invalidateQueries({ queryKey: chatKeys.pins(identity, chatId) });
    };
    const removed = ({ chatId }: { chatId: number }) => {
      cache.removeQueries({
        predicate: ({ queryKey }) => belongsToRoom(queryKey, chatId),
      });
      for (const key of Object.keys(sessionStorage))
        if (key.startsWith("beam-draft:") && key.endsWith(`:${chatId}`))
          sessionStorage.removeItem(key);
      refreshInbox();
      if (currentChatId.current === chatId)
        void navigate(dashboardHome);
    };
    const permanentlyRemoved = (event: { chatId: number }) => {
      void cache.invalidateQueries({ queryKey: ["calls", identity] });
      removed(event);
    };
    const reactionsChanged = (update: ReactionUpdate) => {
      const queryKey = chatKeys.history(identity, update.chatId);
      const state = cache.getQueryState(queryKey);
      cache.setQueryData<History>(
        queryKey,
        (old) => applyReactionUpdate(old, update),
        { updatedAt: state?.dataUpdatedAt },
      );
      if (state?.isInvalidated)
        void cache.invalidateQueries({ queryKey, refetchType: "none" });
    };
    socket.on("connect", reconnected);
    socket.on("disconnect", disconnected);
    socket.on("message:new", refreshInbox);
    socket.on("chat:inbox-updated", inboxUpdated);
    socket.on("message:pins", pinsChanged);
    socket.on("message:reactions", reactionsChanged);
    socket.on("chat:updated", updated);
    socket.on("chat:removed", permanentlyRemoved);
    socket.on("chat:hidden", removed);
    return () => {
      clearTimeout(inboxTimer);
      socket.off("connect", reconnected);
      socket.off("disconnect", disconnected);
      socket.off("message:new", refreshInbox);
      socket.off("chat:inbox-updated", inboxUpdated);
      socket.off("message:pins", pinsChanged);
      socket.off("message:reactions", reactionsChanged);
      socket.off("chat:updated", updated);
      socket.off("chat:removed", permanentlyRemoved);
      socket.off("chat:hidden", removed);
    };
  }, [cache, identity, navigate, realtime]);
  const back = devices ? { to: "/dashboard/profile", label: "Back to profile" }
    : activeCall ? { to: "/dashboard/calls", label: "Back to calls" }
    : subscriptions ? { to: "/dashboard/settings/storage", label: "Back to storage" }
    : storage ? { to: "/dashboard/settings", label: "Back to settings" }
    : { to: dashboardHome, label: "Back to chats" };
  return (
    <div ref={viewport} className="chat-viewport flex min-h-0 flex-col bg-background md:flex-row">
      {realtime && <aside
        aria-label="Chat inbox"
        className={`min-h-0 min-w-0 flex-1 flex-col bg-sidebar text-sidebar-foreground md:order-first md:flex md:w-[clamp(20rem,31vw,34rem)] md:flex-none md:border-r md:border-sidebar-border ${inbox ? "order-last flex" : "hidden"}`}
      >
        <ChatList />
      </aside>}
      <MessageSearchProvider scope={match?.params.chatId}>
        <main className={`flex min-h-0 min-w-0 flex-col overflow-hidden md:flex-1 ${inbox ? "max-md:shrink-0" : "flex-1"}`}>
          {!inbox && !tickets?.params.ticketId && (
            <header className="flex min-h-16 shrink-0 items-center gap-3 border-b border-border bg-card/50 px-3 pt-[env(safe-area-inset-top)] sm:px-5">
              {!realtime && <ChatMenu />}
              <Button
                asChild
                variant="ghost"
                size="icon"
                className={`size-11 shrink-0 ${match ? "md:hidden" : ""}`}
              >
                <DashboardLink to={back.to} aria-label={back.label}>
                  <ArrowLeft />
                </DashboardLink>
              </Button>
              {match ? (
                history.isPending && Number.isSafeInteger(chatId) && chatId > 0 ? (
                  <ChatHeaderSkeleton />
                ) : saved ? (
                  <Dialog open={infoOpen} onOpenChange={setInfoOpen}>
                    <DialogTrigger className="flex min-w-0 items-center gap-3 rounded-xl py-2 text-left hover:bg-muted/60">
                      <SavedMessagesAvatar className="size-10" />
                      <h1 className="truncate text-sm font-semibold">{title}</h1>
                    </DialogTrigger>
                    <DialogContent
                      aria-describedby={undefined}
                      className="max-h-[85dvh] overflow-y-auto"
                    >
                      <DialogTitle>{savedMessagesTitle}</DialogTitle>
                      <SharedContentSection
                        chatId={chatId}
                        onClose={() => setInfoOpen(false)}
                      />
                    </DialogContent>
                  </Dialog>
                ) : group ? (
                  <GroupInfoDialog
                    chat={group}
                    open={infoOpen}
                    onOpenChange={setInfoOpen}
                    trigger={
                      <>
                        <IdentityAvatar
                          avatarId={group.avatarId}
                          name={title}
                          className="size-10"
                        />
                        <div className="min-w-0">
                          <h1 className="truncate text-sm font-semibold">
                            {title}
                          </h1>
                          <ChatStatus
                            key={group.id}
                            chatId={group.id}
                            groupLabel={`${group.participants.length} members · Group info`}
                          />
                        </div>
                      </>
                    }
                  />
                ) : (
                  <UserInfoDialog
                    userId={participants[0]?.userId ?? 0}
                    presenceChatId={chatId}
                    open={infoOpen}
                    onOpenChange={setInfoOpen}
                    label="User info"
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-2 text-left hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <IdentityAvatar
                      avatarId={peer?.profile?.avatarId}
                      name={title}
                      deleted={deleted}
                      className="size-10"
                    />
                    <div className="min-w-0">
                      <h1 className="truncate text-sm font-semibold">{title}</h1>
                      {deleted ? (
                        <p className="text-xs text-muted-foreground">Last seen a long time ago</p>
                      ) : (
                        <ChatStatus
                          key={match.params.chatId}
                          chatId={chatId}
                          peerId={participants[0]?.userId}
                        />
                      )}
                    </div>
                  </UserInfoDialog>
                )
              ) : accountTitle ? (
                <h1 className="font-semibold">{accountTitle}</h1>
              ) : null}
              <div className="ml-auto flex shrink-0 items-center gap-1">
                {match && room?.chat && !group && !saved && !deleted && (
                  <CallButton chatId={chatId} />
                )}
                {match && room && <SearchMessagesButton />}
                {match && room?.chat && (
                  <ChatHeaderActions
                    key={room.chat.id}
                    chat={room.chat}
                    onViewProfile={() => setInfoOpen(true)}
                  />
                )}
              </div>
            </header>
          )}
          <VoicePlaybackBar />
          <MusicPlaybackBar realtime={realtime} />
          <div
            key={accountTitle ?? "dashboard"}
            className={`min-h-0 flex-1 flex-col ${inbox ? "hidden md:flex" : "flex"} ${match ? "overflow-hidden" : "overflow-y-auto"}`}
          >
            {match ? (
              <Suspense fallback={<ChatRoomSkeleton />}>
                <Outlet />
              </Suspense>
            ) : (
              <Outlet />
            )}
          </div>
        </main>
      </MessageSearchProvider>
    </div>
  );
}

function SearchMessagesButton() {
  const search = useMessageSearch();
  return (
    <Button
      variant="ghost"
      size="icon"
      className="size-11"
      aria-label="Search this conversation"
      aria-expanded={search.open}
      aria-controls="message-search-panel"
      onClick={() => search.setOpen(!search.open)}
    >
      <Search />
    </Button>
  );
}
