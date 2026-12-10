import { useState } from "react";

const emojiPattern = /\p{Emoji_Presentation}|\p{Emoji}\uFE0F|\u20E3/u;
const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const appleImages = "https://cdn.jsdelivr.net/npm/emoji-datasource-apple@16.0.0/img/apple/64/";

export function appleEmojiUrl(unified: string) {
  return `${appleImages}${unified}.png`;
}

export function containsEmoji(text: string) {
  return emojiPattern.test(text);
}

function AppleEmoji({ emoji, matchNativeWidth }: { emoji: string; matchNativeWidth: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const codePoints = Array.from(emoji, (character) => character.codePointAt(0)!.toString(16));
  const exact = codePoints.join("-");
  const alternate = exact.includes("fe0f")
    ? codePoints.filter((code) => code !== "fe0f").join("-")
    : codePoints.length === 1 ? `${exact}-fe0f` : exact;
  if (attempt > 1 || (attempt === 1 && alternate === exact)) return emoji;

  const image = (
    <img
      alt={emoji}
      src={appleEmojiUrl(attempt ? alternate : exact)}
      referrerPolicy="no-referrer"
      draggable={false}
      onError={() => setAttempt((current) => current + 1)}
      className={matchNativeWidth
        ? "absolute inset-x-0 bottom-0 mx-auto h-[1.15em] w-full object-contain"
        : "inline-block size-[1.15em] max-w-none align-[-0.2em]"}
    />
  );
  return matchNativeWidth
    ? <span className="relative inline-block"><span className="invisible">{emoji}</span>{image}</span>
    : image;
}

export function AppleEmojiText({ text, matchNativeWidth = false }: { text: string; matchNativeWidth?: boolean }) {
  if (!containsEmoji(text)) return text;
  const parts = [];
  let start = 0;
  for (const { index, segment } of graphemes.segment(text)) {
    if (!containsEmoji(segment) || segment.includes("\uFE0E")) continue;
    if (start < index) parts.push(text.slice(start, index));
    parts.push(<AppleEmoji key={`${index}-${segment}`} emoji={segment} matchNativeWidth={matchNativeWidth} />);
    start = index + segment.length;
  }
  return <>{parts}{text.slice(start)}</>;
}
