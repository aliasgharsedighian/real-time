import { useSession } from "@/features/auth/session-context";
import { IdentityAvatar } from "@/shared/components/IdentityAvatar";
import { localDateKey } from "@/shared/lib/date";
import { displayName } from "@/shared/lib/types";
import { ChatRoom, type ChatViewProps, type MessageLayoutContext } from "../ChatRoom";
import { UserInfoDialog } from "../components/UserInfoDialog";
import type { Message } from "../types";
import { canPublish } from "../chat-identity";

function groupMessageLayout({
  message, previous, next, firstUnread, day, own, sender,
}: MessageLayoutContext) {
  function canGroupWith(neighbor?: Message) {
    return neighbor?.senderId === message.senderId &&
      (!neighbor.kind || neighbor.kind === "TEXT") &&
      localDateKey(neighbor.createdAt) === day;
  }

  const continues = next?.id !== firstUnread && canGroupWith(next);
  if (own) return { continues, avatar: null };

  const name = displayName(sender);
  const startsGroup = message.id === firstUnread || !canGroupWith(previous);
  return {
    continues,
    senderName: startsGroup ? name : undefined,
    avatar: continues ? (
      <span aria-hidden="true" className="size-8 shrink-0" />
    ) : (
      <UserInfoDialog
        userId={message.senderId}
        presenceChatId={message.chatId}
        label={`View profile of ${name}`}
        className="inline-flex size-8 shrink-0 rounded-full focus-visible:ring-2 focus-visible:ring-ring"
      >
        <IdentityAvatar
          name={name}
          avatarId={sender?.profile?.avatarId}
          deleted={!!sender?.deletedAt}
          className="size-8 text-xs"
        />
      </UserInfoDialog>
    ),
  };
}

export function GroupChat(props: ChatViewProps) {
  const { user } = useSession();
  const { chatId, history, inboxChat } = props;
  const chat = history.data?.chat;
  const title = chat?.name;
  const name = title || "Group";
  const role = chat?.participants?.find((member) => member.userId === user?.id)?.role ?? inboxChat?.myRole;
  const channel = chat?.channelVisibility;
  const readOnly = !!chat && !canPublish(chat, role);

  function everyoneLabel(ids: number[]) {
    if (readOnly) return undefined;
    const ownsAllMessages = ids.every((id) =>
      history.data?.messages.some((message) => message.id === id && message.senderId === user?.id),
    );
    return role === "OWNER" || ownsAllMessages ? "Delete for everyone" : undefined;
  }

  return (
    <ChatRoom
      chatId={chatId}
      history={history}
      readOnly={readOnly}
      composerNotice={readOnly ? "Only channel owners and admins can post." : undefined}
      composerPlaceholder={channel ? "Write a channel post…" : undefined}
      attention={inboxChat?.attention}
      messageLayout={channel ? ({ message, previous, next, firstUnread, day }) => {
        function samePostRun(neighbor?: Message) {
          return !!neighbor && (!neighbor.kind || neighbor.kind === "TEXT") &&
            localDateKey(neighbor.createdAt) === day;
        }
        return {
          continues: next?.id !== firstUnread && samePostRun(next),
          senderName: message.id === firstUnread || !samePostRun(previous) ? name : undefined,
          avatar: null,
        };
      } : groupMessageLayout}
      mentionParticipants={inboxChat?.participants ?? history.data?.users}
      searchTitle={title || (channel ? "This channel" : "This group")}
      deletionOptions={{
        description: <>Delete from your chat with <strong>{name}</strong>?</>,
        avatar: { name, avatarId: chat?.avatarId },
        everyoneLabel,
      }}
    />
  );
}
