import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { useDashboardNavigate } from "@/app/dashboard-navigation";
import { errorMessage } from "@/shared/lib/api";
import { displayName } from "@/shared/lib/types";
import { ChatRoom, type ChatViewProps } from "../ChatRoom";
import { getMessageWindow } from "../api";
import type { Message } from "../types";

export function SavedMessagesChat({ chatId, history, inboxChat }: ChatViewProps) {
  const navigate = useDashboardNavigate();
  const sourceRequest = useRef<AbortController>(null);
  useEffect(() => () => sourceRequest.current?.abort(), []);

  async function openOriginalMessage(
    source: NonNullable<Message["savedFrom"]>,
    focusMessage: (id: number) => Promise<void>,
  ) {
    sourceRequest.current?.abort();
    const request = new AbortController();
    sourceRequest.current = request;
    try {
      await getMessageWindow(source.chatId, { aroundId: source.id }, request.signal);
      if (request.signal.aborted) return;
      if (source.chatId === chatId) await focusMessage(source.id);
      else {
        navigate(`/dashboard/websocket/${source.chatId}`, {
          state: { savedSourceMessageId: source.id },
        });
      }
    } catch (error) {
      if (!request.signal.aborted) toast.error(errorMessage(error));
    } finally {
      if (sourceRequest.current === request) sourceRequest.current = null;
    }
  }

  return (
    <ChatRoom
      chatId={chatId}
      history={history}
      attention={inboxChat?.attention}
      shareTyping={false}
      showMessageReaders={false}
      renderForwardedSender={(sender) => <span dir="auto">Forwarded from {displayName(sender)}</span>}
      onOpenOriginalMessage={openOriginalMessage}
      searchTitle={displayName(history.data?.users[0]?.user)}
      deletionOptions={{ description: "Delete from Saved Messages?" }}
    />
  );
}
