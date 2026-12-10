export const chatAnimations = [
  { id: "sample-sticker", kind: "sticker", label: "Sample sticker", file: "sample-sticker.webm", fallback: "sample-sticker.webp" },
  { id: "sample-gif", kind: "gif", label: "Sample GIF", file: "sample-gif.mp4" },
] as const;

export type ChatAnimation = (typeof chatAnimations)[number];

export function getChatAnimation(id?: string | null) {
  return chatAnimations.find((animation) => animation.id === id);
}
