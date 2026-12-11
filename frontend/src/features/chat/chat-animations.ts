import type { Message } from "./types";

export type AnimationKind = "sticker" | "gif";
export type ChatAnimation = {
  id: string;
  kind: AnimationKind;
  label: string;
} & (
  | { source: "custom" }
  | { source: "tgs" | "video"; path: string }
);

export const chatAnimations: ChatAnimation[] = [
  ...[1, 2, 3, 4, 5].map((number): ChatAnimation => ({
    id: `mac-sticker-${number}`,
    kind: "sticker",
    label: `Animated sticker ${number}`,
    source: "tgs",
    path: `animated-stickers/AnimatedSticker${number === 1 ? "" : number}.tgs`,
  })),
  { id: "sample-gif", kind: "gif", label: "Sample GIF", source: "video", path: "chat-animations/sample-gif.mp4" },
];

export function customChatAnimation(id: string, kind: AnimationKind): ChatAnimation {
  return { id, kind, label: kind === "sticker" ? "Sticker" : "GIF", source: "custom" };
}

export function getMessageAnimation(message: Pick<Message, "animationId" | "customAnimationId" | "content">) {
  if (message.customAnimationId)
    return customChatAnimation(message.customAnimationId, message.content === "Sticker" ? "sticker" : "gif");
  return chatAnimations.find((animation) => animation.id === message.animationId);
}
