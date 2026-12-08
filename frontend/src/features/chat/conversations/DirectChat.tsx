import { displayName } from "@/shared/lib/types";
import { ChatRoom, type ChatViewProps } from "../ChatRoom";
import { deletedPeer } from "../chat-identity";
import { useBlockedUsers } from "../hooks/use-blocked-users";

export function DirectChat(props: ChatViewProps) {
  const { chatId, history, inboxChat } = props;
  const participant = history.data?.users[0];
  const peer = participant?.user;
  const peerId = history.data?.chat
    ? participant?.userId ?? inboxChat?.participants[0]?.userId
    : undefined;
  const blockedUsers = useBlockedUsers(peerId !== undefined);
  const blocked = blockedUsers.data?.some(({ id }) => id === peerId);
  const readOnly = !!((history.data?.chat && peer?.deletedAt) || (inboxChat && deletedPeer(inboxChat)));
  const name = displayName(peer);

  return (
    <ChatRoom
      chatId={chatId}
      history={history}
      attention={inboxChat?.attention}
      peerId={peerId}
      readOnly={readOnly}
      composerNotice={blocked ? "You blocked this user. Unblock them to send messages." : undefined}
      searchTitle={name}
      deletionOptions={{
        description: <>Delete from your chat with <strong>{name}</strong>?</>,
        avatar: { name, avatarId: peer?.profile?.avatarId, deleted: readOnly },
        everyoneLabel: () => `Delete for me and ${name}`,
      }}
    />
  );
}
