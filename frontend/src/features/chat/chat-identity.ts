import { displayName } from "@/shared/lib/types";
import type { Chat, Message } from "./types";

export const savedMessagesTitle = "Saved Messages";

export function canPublish(chat: Pick<Chat, "channelVisibility">, role: Chat["myRole"]) {
  return !chat.channelVisibility || role === "OWNER" || role === "ADMIN";
}

export function subscriberCount(count: number) {
  return `${count} subscriber${count === 1 ? "" : "s"}`;
}

export function activityContent(message: Pick<Message, "kind" | "content">, channel: boolean) {
  if (channel && (message.kind === "GROUP_PHOTO_CHANGED" || message.kind === "GROUP_PHOTO_REMOVED"))
    return message.content.replace(/ the group photo\.$/, " the channel photo.");
  return message.content;
}

export function conversationKind(chat?: Pick<Chat, "savedOwnerId" | "isGroup">) {
  if (chat?.savedOwnerId) return "saved";
  if (chat?.isGroup) return "group";
  return "direct";
}

export function deletedPeer(chat: Pick<Chat, "isGroup" | "savedOwnerId" | "participants">) {
  return !chat.isGroup && !chat.savedOwnerId && !!chat.participants[0]?.user.deletedAt;
}

export function chatTitle(
  chat: Pick<Chat, "savedOwnerId" | "isGroup" | "name" | "participants">,
) {
  if (chat.savedOwnerId) return savedMessagesTitle;
  if (chat.isGroup) return chat.name || "Group";
  return displayName(chat.participants[0]?.user);
}
