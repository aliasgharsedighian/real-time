import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAnimationContent } from "../animation-api";
import type { ChatAnimation } from "../chat-animations";
import { VectorSticker } from "./VectorSticker";

export function ChatAnimationVideo({ animation, preview = false, overlay }: {
  animation: ChatAnimation;
  preview?: boolean;
  overlay?: ReactNode;
}) {
  const wrapper = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [mediaFailed, setMediaFailed] = useState(false);
  const [resource, setResource] = useState<{ blob: Blob; url: string }>();
  const [dimensions, setDimensions] = useState<{ url: string; width: number; height: number }>();
  const custom = animation.source === "custom";
  const content = useAnimationContent(custom ? animation.id : undefined, visible);
  const blob = content.data;
  const vector = animation.source === "tgs" || blob?.type === "application/x-tgsticker";

  useEffect(() => {
    const element = wrapper.current;
    if (!element || !custom || typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setVisible(true);
      observer.disconnect();
    }, { rootMargin: "160px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [custom]);

  useEffect(() => {
    if (!blob || vector) return;
    const url = URL.createObjectURL(blob);
    setResource({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob, vector]);

  const url = custom
    ? resource?.blob === blob ? resource?.url : undefined
    : `${import.meta.env.BASE_URL}${animation.path}`;
  // Give the overlay and video the same box, including when a portrait clip is height-limited.
  const gifDimensions = !preview && custom && animation.kind === "gif" && !mediaFailed &&
    dimensions?.url === url ? dimensions : undefined;
  const frameWidth = gifDimensions
    ? `min(22rem, 70vw, ${gifDimensions.width}px, ${18 * gifDimensions.width / gifDimensions.height}rem)`
    : undefined;
  const className = preview
    ? "block h-full w-full object-contain"
    : animation.kind === "sticker"
      ? "block aspect-square w-[min(10.5rem,52vw)] object-contain"
      : gifDimensions
        ? "block h-auto w-full rounded-xl"
        : "block aspect-[160/107] max-h-72 w-[min(22rem,70vw)] max-w-full rounded-xl object-contain";
  const label = preview ? undefined : animation.label;
  let media;
  if (mediaFailed || content.isError) {
    media = <div className={`${className} grid place-items-center bg-muted text-sm text-muted-foreground`}>{animation.label}</div>;
  } else if (vector) {
    media = <VectorSticker url={url} blob={blob} label={animation.label} preview={preview} className={className} />;
  } else if (!url) {
    media = <div aria-hidden className={className} />;
  } else if (blob?.type === "image/webp") {
    media = <img src={url} alt={label ?? ""} className={className} onError={() => setMediaFailed(true)} />;
  } else {
    media = (
      <video
        src={url}
        autoPlay
        loop
        muted
        playsInline
        preload="metadata"
        aria-hidden={preview || undefined}
        aria-label={label}
        onError={() => setMediaFailed(true)}
        onLoadedMetadata={(event) => {
          if (!custom || preview || animation.kind !== "gif") return;
          const { videoWidth, videoHeight } = event.currentTarget;
          if (videoWidth && videoHeight) setDimensions({ url, width: videoWidth, height: videoHeight });
        }}
        className={className}
      />
    );
  }

  return (
    <div ref={wrapper} className={preview ? "size-full" : "relative w-fit max-w-full"} style={{ width: frameWidth }}>
      {media}
      {overlay && (
        <div className="absolute right-2 bottom-2 flex items-center gap-1 rounded-full bg-black/70 px-2 py-0.5 text-[10px] leading-4 whitespace-nowrap text-white">
          {overlay}
        </div>
      )}
    </div>
  );
}
