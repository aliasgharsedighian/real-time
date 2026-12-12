import { useParams } from "react-router-dom";
import { useSession } from "@/features/auth/session-context";
import NotFoundPage from "@/pages/NotFoundPage";
import { errorMessage, isResourceUnavailable } from "@/shared/lib/api";
import { useConnectionWait } from "@/shared/lib/connection";
import { Button } from "@/shared/ui/button";
import { conversationKind } from "./chat-identity";
import { ChatRoomSkeleton } from "./components/ChatLoading";
import { DirectChat } from "./conversations/DirectChat";
import { GroupChat } from "./conversations/GroupChat";
import { SavedMessagesChat } from "./conversations/SavedMessagesChat";
import { useChatHistory } from "./hooks/use-chat-history";
import { useChatList } from "./hooks/use-chat-list";

export default function ChatPage() {
  const { chatId } = useParams();
  const id = Number(chatId);
  if (!Number.isSafeInteger(id) || id <= 0) return <NotFoundPage />;
  return <Conversation key={id} chatId={id} />;
}

function Conversation({ chatId }: { chatId: number }) {
  const { user } = useSession();
  const history = useChatHistory(chatId, user?.id);
  const waiting = useConnectionWait(history.error);
  const chat = history.data?.chat;
  const kind = conversationKind(chat);
  const chats = useChatList(!!chat && kind !== "saved");
  const inboxChat = chats.data?.find((entry) => entry.id === chatId);

  if (history.isPending || history.opening || (!history.data && waiting)) return <ChatRoomSkeleton />;
  if (history.isError && (!history.data || isResourceUnavailable(history.error))) {
    return (
      <div className="space-y-4 p-6 text-center">
        <h1 className="text-xl font-semibold">Unable to load this conversation</h1>
        <p role="alert">{errorMessage(history.error)}</p>
        <Button onClick={() => void history.refetch()}>Try again</Button>
      </div>
    );
  }

  const props = { chatId, history, inboxChat };
  switch (kind) {
    case "saved":
      return <SavedMessagesChat {...props} />;
    case "group":
      return <GroupChat {...props} />;
    case "direct":
      return <DirectChat {...props} />;
  }
}
