import { useSession } from "@/features/auth/session-context";
import { ChatRoom, type ChatViewProps } from "../ChatRoom";

export function GroupChat(props: ChatViewProps) {
  const { user } = useSession();
  const { chatId, history, inboxChat } = props;
  const chat = history.data?.chat;
  const title = chat?.name;
  const name = title || "Group";
  const role = inboxChat?.myRole ?? chat?.participants?.find((member) => member.userId === user?.id)?.role;

  function everyoneLabel(ids: number[]) {
    const ownsAllMessages = ids.every((id) =>
      history.data?.messages.some((message) => message.id === id && message.senderId === user?.id),
    );
    return role === "OWNER" || ownsAllMessages ? "Delete for everyone" : undefined;
  }

  return (
    <ChatRoom
      chatId={chatId}
      history={history}
      attention={inboxChat?.attention}
      showSenderNames
      mentionParticipants={inboxChat?.participants ?? history.data?.users}
      searchTitle={title || "This group"}
      deletionOptions={{
        description: <>Delete from your chat with <strong>{name}</strong>?</>,
        avatar: { name, avatarId: chat?.avatarId },
        everyoneLabel,
      }}
    />
  );
}
