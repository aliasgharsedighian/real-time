import { messageSummary } from "./MessageActions";
import { AppleEmojiText } from "./AppleEmojiText";
import { ConversationActions } from "./ChatActions";
import { useRef, useState } from "react";
import { useMatch } from "react-router-dom";
import { DashboardLink } from "@/app/dashboard-navigation";
import {
  AtSign,
  BellOff,
  Heart,
  Megaphone,
  MessageSquareReply,
  Pin,
  Users,
  MessageCircle,
  SquarePen,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import UserButton from "@/features/auth/components/UserButton";
import { ChatListSkeleton } from "./ChatLoading";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { deletedAccountName } from "@/shared/lib/types";
import { activityContent, chatTitle, deletedPeer } from "../chat-identity";
import { SavedMessagesAvatar } from "./SavedMessagesAvatar";
import { formatDateBasedOnToday } from "@/shared/lib/date";
import { errorMessage } from "@/shared/lib/api";
import { useConnectionWait } from "@/shared/lib/connection";
import { useChatList } from "../hooks/use-chat-list";
import { NewChatDialog } from "./NewChatDialog";
import { ChatMenu } from "./ChatMenu";
import { SidebarSearch } from "./SidebarSearch";
import { useInboxTyping } from "../hooks/use-inbox-typing";
import type { Chat } from "../types";

function hasUnread(chat: Chat) {
  return !!(
    chat._count?.messages ||
    chat.attention?.replies ||
    chat.attention?.reactions ||
    chat.attention?.mentions
  );
}

export function ChatList() {
  const activeChat = useMatch("/dashboard/websocket/:chatId");
  const [newChat, setNewChat] = useState<"combined" | "direct" | "group" | "channel">();
  const composeButton = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [composing, setComposing] = useState(false);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const chats = useChatList();
  const waiting = useConnectionWait(chats.error);
  const typing = useInboxTyping();
  const term = search.trim();
  const visible = chats.data?.filter((chat) => filter === "all" || hasUnread(chat)) ?? [];
  const unread =
    chats.data?.filter(hasUnread).length ?? 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <NewChatDialog
        open={newChat !== undefined}
        fixedMode={newChat === "combined" ? undefined : newChat}
        onOpenChange={(open) => { if (!open) setNewChat(undefined); }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          composeButton.current?.focus({ preventScroll: true });
        }}
      />
      <div className="shrink-0 space-y-2 border-b border-sidebar-border px-3 pt-[max(.75rem,env(safe-area-inset-top))] pb-2">
        <div className="flex items-center gap-2">
          <ChatMenu
            savedChatId={chats.data?.find((chat) => chat.savedOwnerId)?.id}
            openConversation={setNewChat}
          />
          <div className="relative min-w-0 flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute top-3.5 left-3 size-4 text-muted-foreground" />
            <Input
              ref={searchInput}
              onKeyDown={(event) => {
                if (event.key === "Escape" && !event.nativeEvent.isComposing && !event.defaultPrevented && search) {
                  event.preventDefault();
                  setSearch("");
                }
              }}
              className="h-11 rounded-xl border-sidebar-border bg-background/60 pr-10 pl-9 dark:bg-background/50"
              aria-label="Search chats, people and messages"
              placeholder="Search chats"
              value={search}
              maxLength={100}
              dir="auto"
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={(event) => {
                setComposing(false);
                setSearch(event.currentTarget.value);
              }}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && (
              <button
                type="button"
                className="absolute top-0 right-0 grid size-11 place-items-center text-muted-foreground"
                aria-label="Clear search"
                onClick={() => {
                  setSearch("");
                  searchInput.current?.focus();
                }}
              >
                <X className="size-4" />
              </button>
            )}
          </div>
          <UserButton />
        </div>
        {!term && <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1" role="group" aria-label="Conversation filters">
            {(["all", "unread"] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                onClick={() => setFilter(value)}
                className={`min-h-10 whitespace-nowrap rounded-lg px-2.5 text-xs font-medium transition-colors ${filter === value ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-muted-foreground hover:bg-muted"}`}
              >
                {value === "all" ? "All chats" : "Unread"}
                {value === "unread" && unread > 0 && (
                  <span className="ml-2 rounded-full bg-primary/15 px-1.5 py-0.5 text-brand">
                    {unread}
                  </span>
                )}
              </button>
            ))}
          </div>
          <Button
            ref={composeButton}
            variant="ghost"
            size="icon"
            className="size-10 shrink-0 text-brand"
            aria-label="Start new chat"
              onClick={() => setNewChat("combined")}
          >
            <SquarePen />
          </Button>
        </div>}
      </div>
      <div
        key={term ? "search" : "inbox"}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-1 pb-[max(.75rem,var(--chat-safe-bottom,env(safe-area-inset-bottom)))]"
      >
        {term ? <SidebarSearch input={term} composing={composing} /> : <>
        {(chats.isPending || (!chats.data && waiting)) && <ChatListSkeleton />}
        {chats.isError && !waiting && (
          <div className="space-y-3 p-4 text-center text-sm">
            <p role="alert">{errorMessage(chats.error)}</p>
            <Button variant="outline" onClick={() => void chats.refetch()}>
              <RefreshCw />
              Try again
            </Button>
          </div>
        )}
        {chats.data && visible.length === 0 && (
          <div className="flex flex-col items-center gap-4 px-4 py-12 text-center">
            <MessageCircle className="size-10 text-brand/50" />
            <h3 className="font-medium">
              {filter === "unread"
                  ? "You’re all caught up"
                  : "No conversations yet"}
            </h3>
            <p className="text-sm leading-6 text-muted-foreground">
              {filter === "unread"
                  ? "No unread conversations right now."
                  : "Find a contact to start a conversation."}
            </p>
            {filter === "all" && (
              <Button onClick={() => setNewChat("direct")}>
                <SquarePen />
                New conversation
              </Button>
            )}
          </div>
        )}
        <nav aria-label="Conversations" className="flex flex-col gap-1">
          {visible.map((chat) => {
            const title = chatTitle(chat);
            const lastMessage = chat.messages?.[0];
            const deleted = deletedPeer(chat);
            const typists = deleted ? [] : typing.filter((entry) => entry.chatId === chat.id);
            const typingText = typists.length
              ? chat.isGroup
                ? `${typists.map((entry) => entry.username || "Someone").join(", ")} is typing`
                : "is typing"
              : "";
            const path = `/dashboard/websocket/${chat.id}`;
            const row = (
              <div className="relative grid min-h-[72px] min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 rounded-2xl border border-transparent px-3 py-2 transition-colors has-[a[aria-current=page]]:border-primary/25 has-[a[aria-current=page]]:bg-primary/10 has-[a[aria-current=page]]:shadow-[inset_3px_0_0_var(--primary)] has-[a:focus-visible]:border-ring hover:bg-muted/60">
                <DashboardLink
                  to={path}
                  aria-current={activeChat?.params.chatId === String(chat.id) ? "page" : undefined}
                  className="col-span-3 col-start-1 row-span-2 row-start-1 grid grid-cols-subgrid grid-rows-subgrid rounded-2xl outline-none after:absolute after:inset-0 after:rounded-2xl"
                >
                  {chat.savedOwnerId ? (
                    <SavedMessagesAvatar className="row-span-2 size-12 self-center" />
                  ) : (
                    <IdentityAvatar
                      avatarId={
                        chat.isGroup
                          ? chat.avatarId
                          : chat.participants[0]?.user.profile?.avatarId
                      }
                      name={title}
                      deleted={deleted}
                      className="row-span-2 size-12 self-center"
                    />
                  )}
                  <span dir="auto" className="col-start-2 row-start-1 self-end truncate text-start text-[0.9375rem] font-semibold">
                    {chat.channelVisibility ? <Megaphone className="mr-1 inline size-3.5" />
                      : chat.isGroup && <Users className="mr-1 inline size-3.5" />}
                    {title}
                    {chat.muted && (
                      <BellOff
                        aria-label="Muted"
                        className="ml-1 inline size-3 text-muted-foreground"
                      />
                    )}
                  </span>
                  {lastMessage && (
                    <time
                      className="col-start-3 row-start-1 self-end justify-self-end whitespace-nowrap text-xs text-muted-foreground"
                      dateTime={lastMessage.createdAt}
                    >
                      {formatDateBasedOnToday(lastMessage.createdAt)}
                    </time>
                  )}
                  <p
                    className={`col-start-2 row-start-2 self-start truncate text-start text-[0.8125rem] leading-6 col-end-3 ${typingText ? "text-brand" : "text-muted-foreground"}`}
                    title={typingText || undefined}
                    aria-live="polite"
                    dir="auto"
                  >
                    <AppleEmojiText text={typingText ||
                      (lastMessage &&
                      (lastMessage.content || lastMessage.attachments?.length)
                        ? (chat.isGroup && lastMessage.sender?.deletedAt
                            ? `${deletedAccountName}: ` : "") + messageSummary({
                              ...lastMessage,
                              content: activityContent(lastMessage, !!chat.channelVisibility),
                            })
                        : chat.savedOwnerId
                          ? "Save messages and media here"
                          : deleted ? "Read-only conversation" : "Start the conversation")} />
                  </p>
                </DashboardLink>
                <div className="pointer-events-none z-10 col-start-3 row-start-2 flex min-h-6 min-w-0 items-center justify-end gap-1 self-start pr-6">
                  {([
                    [chat.attention?.reactions, Heart, "unread reactions"],
                    [chat.attention?.replies, MessageSquareReply, "unread replies"],
                    [chat.attention?.mentions, AtSign, "unread mentions"],
                  ] as const).map(([activity, Icon, label]) =>
                    activity && (
                      <DashboardLink
                        key={label}
                        to={path}
                        state={{ activityTarget: { ...activity, mention: label === "unread mentions" ? true : undefined } }}
                        aria-label={`${label} (${activity.count})`}
                        title={`${label} (${activity.count})`}
                        className={`pointer-events-auto flex min-h-6 min-w-6 items-center justify-center rounded-full px-1.5 ${label === "unread mentions" ? "bg-teal-500/15 text-teal-800 hover:bg-teal-500/25 dark:text-teal-300" : "bg-primary/10 text-brand hover:bg-primary/20"}`}
                      >
                        <Icon aria-hidden="true" className="size-3.5" />
                      </DashboardLink>
                    ),
                  )}
                  {chat.pinnedAt && (
                    <Pin role="img" aria-label="Pinned chat" className="size-3.5 shrink-0 text-muted-foreground" />
                  )}
                  {!!chat._count?.messages && (
                    <span
                      aria-label={`${chat._count.messages} unread messages`}
                      className={`flex min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold ${chat.attention?.mentions ? "bg-teal-700 text-white dark:bg-teal-300 dark:text-teal-950" : chat.muted ? "bg-neutral-500 text-white dark:bg-neutral-700" : "bg-primary text-primary-foreground"}`}
                    >
                      {chat._count.messages}
                    </span>
                  )}
                </div>
              </div>
            );
            return (
              <ConversationActions key={chat.id} chat={chat}>
                {row}
              </ConversationActions>
            );
          })}
        </nav>
        </>}
      </div>
    </div>
  );
}
