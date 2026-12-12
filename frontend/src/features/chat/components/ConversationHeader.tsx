import { useState, type ReactNode } from "react";
import { skipToken, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { useSessionStore } from "@/features/auth/session-store";
import { CallButton } from "@/features/calls/CallButton";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { isResourceUnavailable } from "@/shared/lib/api";
import { useConnectionWait } from "@/shared/lib/connection";
import { displayName } from "@/shared/lib/types";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/shared/ui/dialog";
import { chatKeys } from "../api";
import { conversationKind, savedMessagesTitle, subscriberCount } from "../chat-identity";
import { useMessageSearch } from "../message-search-context";
import type { ChatDetails, History } from "../types";
import { ChatHeaderActions } from "./ChatActions";
import { ChatHeaderSkeleton } from "./ChatLoading";
import { ChatStatus } from "./ChatStatus";
import { GroupInfoDialog } from "./GroupInfoDialog";
import { SavedMessagesAvatar } from "./SavedMessagesAvatar";
import { SharedContentSection } from "./SharedContentSection";
import { UserInfoDialog } from "./UserInfoDialog";

export function ConversationHeader({ chatId }: { chatId: number }) {
  const identity = useSessionStore((state) => state.tokens?.sessionId);
  const history = useQuery<History>({
    queryKey: chatKeys.history(identity, chatId),
    queryFn: skipToken,
    enabled: false,
  });
  const waiting = useConnectionWait(history.error);
  if ((history.isPending || (!history.data && waiting)) && Number.isSafeInteger(chatId) && chatId > 0) {
    return <ChatHeaderSkeleton />;
  }

  const room = isResourceUnavailable(history.error) ? undefined : history.data;
  const chat = room?.chat;
  if (chat) {
    switch (conversationKind(chat)) {
      case "group":
        return <GroupChatHeader chat={chat} />;
      case "saved":
        return <SavedMessagesHeader chat={chat} />;
    }
  }
  return <DirectChatHeader chatId={chatId} room={room} />;
}

function DirectChatHeader({ chatId, room }: { chatId: number; room?: History }) {
  const [infoOpen, setInfoOpen] = useState(false);
  const participant = room?.users[0];
  const peer = participant?.user;
  const title = displayName(peer);
  const deleted = !!peer?.deletedAt;
  return (
    <>
      <UserInfoDialog
        userId={participant?.userId ?? 0}
        presenceChatId={chatId}
        open={infoOpen}
        onOpenChange={setInfoOpen}
        label="User info"
        className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-2 text-left hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <IdentityAvatar avatarId={peer?.profile?.avatarId} name={title} deleted={deleted} className="size-10" />
        <div className="min-w-0">
          <h1 className="truncate text-sm font-semibold">{title}</h1>
          {deleted ? (
            <p className="text-xs text-muted-foreground">Last seen a long time ago</p>
          ) : (
            <ChatStatus chatId={chatId} peerId={participant?.userId} />
          )}
        </div>
      </UserInfoDialog>
      <HeaderActions chat={room?.chat} infoLabel="View profile" showSearch={!!room} onViewProfile={() => setInfoOpen(true)}>
        {room?.chat && !deleted && <CallButton chatId={chatId} />}
      </HeaderActions>
    </>
  );
}

function GroupChatHeader({ chat }: { chat: ChatDetails }) {
  const [infoOpen, setInfoOpen] = useState(false);
  const title = chat.name || "Group";
  return (
    <>
      <GroupInfoDialog
        chat={chat}
        open={infoOpen}
        onOpenChange={setInfoOpen}
        trigger={(
          <>
            <IdentityAvatar avatarId={chat.avatarId} name={title} className="size-10" />
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold">{title}</h1>
              {chat.channelVisibility ? <p className="text-xs text-muted-foreground">{subscriberCount(chat.subscriberCount ?? chat.participants.length)}</p>
                : <ChatStatus chatId={chat.id} groupLabel={`${chat.participants.length} members · Group info`} />}
            </div>
          </>
        )}
      />
      <HeaderActions chat={chat} infoLabel={chat.channelVisibility ? "View channel info" : "View group info"} onViewProfile={() => setInfoOpen(true)} />
    </>
  );
}

function SavedMessagesHeader({ chat }: { chat: ChatDetails }) {
  const [infoOpen, setInfoOpen] = useState(false);
  return (
    <>
      <Dialog open={infoOpen} onOpenChange={setInfoOpen}>
        <DialogTrigger className="flex min-w-0 items-center gap-3 rounded-xl py-2 text-left hover:bg-muted/60">
          <SavedMessagesAvatar className="size-10" />
          <h1 className="truncate text-sm font-semibold">{savedMessagesTitle}</h1>
        </DialogTrigger>
        <DialogContent aria-describedby={undefined} className="max-h-[85dvh] overflow-y-auto">
          <DialogTitle>{savedMessagesTitle}</DialogTitle>
          <SharedContentSection chatId={chat.id} onClose={() => setInfoOpen(false)} />
        </DialogContent>
      </Dialog>
      <HeaderActions chat={chat} infoLabel="View saved messages" allowDelete={false} onViewProfile={() => setInfoOpen(true)} />
    </>
  );
}

function HeaderActions({ chat, infoLabel, allowDelete, showSearch = true, onViewProfile, children }: {
  chat?: ChatDetails;
  infoLabel: string;
  allowDelete?: boolean;
  showSearch?: boolean;
  onViewProfile: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="ml-auto flex shrink-0 items-center gap-1">
      {children}
      {showSearch && <SearchMessagesButton />}
      {chat && <ChatHeaderActions chat={chat} infoLabel={infoLabel} allowDelete={allowDelete} onViewProfile={onViewProfile} />}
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
