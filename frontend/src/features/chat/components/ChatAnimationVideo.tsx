import { useState, type ReactNode } from "react";
import type { ChatAnimation } from "../chat-animations";

const animationPath = `${import.meta.env.BASE_URL}chat-animations/`;

function usesWebKitVideo() {
  const { userAgent, platform, maxTouchPoints } = navigator;
  return /iPad|iPhone|iPod/.test(userAgent)
    || (platform === "MacIntel" && maxTouchPoints > 1)
    || (/Safari/.test(userAgent) && !/Chrome|Chromium|Android/.test(userAgent));
}

export function ChatAnimationVideo({ animation, preview = false, overlay }: {
  animation: ChatAnimation;
  preview?: boolean;
  overlay?: ReactNode;
}) {
  const [videoFailed, setVideoFailed] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const sticker = animation.kind === "sticker";
  const useImage = sticker && (videoFailed || usesWebKitVideo());
  const className = preview
    ? "h-full w-full object-contain"
    : sticker
      ? "aspect-square w-[min(10.5rem,52vw)] object-contain"
      : "aspect-[160/107] max-h-72 w-[min(22rem,70vw)] max-w-full rounded-xl object-contain";

  if (useImage && !imageFailed) {
    return (
      <img
        src={animationPath + animation.fallback}
        alt={preview ? "" : animation.label}
        className={className}
        onError={() => setImageFailed(true)}
      />
    );
  }
  const media = videoFailed ? (
    overlay ? (
      <div className={`${className} grid place-items-center bg-muted text-sm text-muted-foreground`}>
        {animation.label}
      </div>
    ) : <span className="p-2 text-sm text-muted-foreground">{animation.label}</span>
  ) : (
    <video
      src={animationPath + animation.file}
      autoPlay
      loop
      muted
      playsInline
      preload="metadata"
      aria-hidden={preview || undefined}
      aria-label={preview ? undefined : animation.label}
      onError={() => setVideoFailed(true)}
      className={className}
    />
  );
  if (!overlay) return media;

  return (
    <div className="relative w-fit max-w-full">
      {media}
      <div className="absolute right-2 bottom-2 flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] leading-4 whitespace-nowrap text-white">
        {overlay}
      </div>
    </div>
  );
}
