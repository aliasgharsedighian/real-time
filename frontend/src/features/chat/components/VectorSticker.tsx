import { useEffect, useRef, useState } from "react";
import type { AnimationItem } from "lottie-web";

export function VectorSticker({ url, blob, label, preview, className }: {
  url?: string;
  blob?: Blob;
  label: string;
  preview: boolean;
  className: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const target = container.current;
    if (!target) return;
    const request = new AbortController();
    let player: AnimationItem | undefined;

    async function play() {
      try {
        let file = blob;
        if (!file && url) {
          const response = await fetch(url, { signal: request.signal });
          if (!response.ok) throw new Error("Sticker unavailable");
          file = await response.blob();
        }
        if (!file) return;
        const [animationData, { default: lottie }] = await Promise.all([
          new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).json(),
          import("lottie-web/build/player/lottie_light_canvas.js"),
        ]);
        if (request.signal.aborted) return;
        player = lottie.loadAnimation({
          container: target!,
          renderer: "canvas",
          animationData,
          autoplay: true,
          loop: true,
        });
        player.addEventListener("data_failed", () => setFailed(true));
        player.addEventListener("error", () => setFailed(true));
      } catch {
        if (!request.signal.aborted) setFailed(true);
      }
    }

    void play();
    return () => {
      request.abort();
      player?.destroy();
    };
  }, [blob, url]);

  return (
    <div
      role={preview ? undefined : "img"}
      aria-hidden={preview || undefined}
      aria-label={preview ? undefined : label}
      className={className}
    >
      <div ref={container} className={failed ? "hidden" : "size-full"} />
      {failed && <span className="text-sm text-muted-foreground">{label}</span>}
    </div>
  );
}
